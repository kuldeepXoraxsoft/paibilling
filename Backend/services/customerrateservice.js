"use strict";

const { Op, QueryTypes } = require("sequelize");
const sequelize = require("../models/db");
const CustomerRate = require("../models/CustomerRate");
const DiffService = require("./CustomerRateDiffService"); // generic, no model coupling — reused as-is

const PAST_DEPTH = 3;

// ── Pure helpers — no Model/tableName dependency, safe to use directly ────

function toDateOnlyString(value) {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function todayDateOnly() {
  return toDateOnlyString(new Date());
}

function classifyRows(rows, asOf) {
  let activeRow = null;
  const inactiveRows = [];
  const pendingRows = [];

  for (const row of rows) {
    const eff = toDateOnlyString(row.effectiveDate);
    if (eff > asOf) {
      pendingRows.push(row);
    } else if (!activeRow) {
      activeRow = row;
    } else {
      inactiveRows.push(row);
    }
  }
  return { activeRow, inactiveRows, pendingRows };
}

function ratesEqual(a, b) {
  if (!a || !b) return false;
  return (
    Number(a.rate) === Number(b.rate) &&
    Number(a.initialIncrement) === Number(b.initialIncrement) &&
    Number(a.subsequentIncrement) === Number(b.subsequentIncrement)
  );
}

function classifyRateChange(previousRow, nextRow) {
  if (!previousRow) return "New";
  const prevRate = Number(previousRow.rate);
  const nextRate = Number(nextRow.rate);
  if (nextRate > prevRate) return "Pending Increase";
  if (nextRate < prevRate) return "Pending Decrease";
  return "No Change";
}

function createRateService({ Model, tableName }) {
  if (!Model || !tableName) {
    throw new Error("createRateService requires { Model, tableName }");
  }

  async function resetForReplace({ accountId, trunk, cutoffDate }, transaction) {
    const cutoff = toDateOnlyString(cutoffDate);
    if (!cutoff) throw new Error("cutoffDate is required for replace mode");

    const asOf = todayDateOnly();

    const currentRows = await sequelize.query(
      `
      SELECT id FROM (
        SELECT id, ROW_NUMBER() OVER (
          PARTITION BY "areaPrefix" ORDER BY "effectiveDate" DESC, "id" DESC
        ) AS rn
        FROM ${tableName}
        WHERE "accountId" = :accountId AND "trunk" = :trunk AND "effectiveDate" <= :asOf
      ) ranked
      WHERE rn = 1
      `,
      { replacements: { accountId, trunk, asOf }, type: QueryTypes.SELECT, transaction },
    );

    const currentIds = currentRows.map((r) => r.id);

    if (currentIds.length > 0) {
      await Model.update(
        { cutoffDate: cutoff },
        { where: { id: { [Op.in]: currentIds } }, transaction },
      );
    }

    const deleteWhere = { accountId, trunk };
    if (currentIds.length > 0) {
      deleteWhere.id = { [Op.notIn]: currentIds };
    }
    const deletedCount = await Model.destroy({ where: deleteWhere, transaction });

    return { preservedCount: currentIds.length, deletedCount };
  }

  async function getActiveRates({ accountId, trunk, asOfDate, search, page, limit, view = "current" }) {
    const asOf = toDateOnlyString(asOfDate) || todayDateOnly();
    const trimmedSearch = search ? String(search).trim() : "";
    const hasSearch = trimmedSearch.length > 0;

    const normalizedView = ["current", "past", "future", "all"].includes(view) ? view : "current";
    const wantsPast = normalizedView === "past" || normalizedView === "all";
    const wantsFuture = normalizedView === "future" || normalizedView === "all";

    const baseCTE = `
      WITH active AS (
        SELECT DISTINCT ON ("areaPrefix") *
        FROM ${tableName}
        WHERE "accountId" = :accountId
          AND "trunk" = :trunk
          AND "effectiveDate" <= :asOf
          AND ("cutoffDate" IS NULL OR "cutoffDate" > :asOf)
        ORDER BY "areaPrefix", "effectiveDate" DESC, "id" DESC
      )
    `;

    // "starts with" — leading anchor only, no leading %.
    const searchClause = hasSearch
      ? `WHERE "areaPrefix" ILIKE :searchLike OR "areaName" ILIKE :searchLike`
      : "";

    const replacements = { accountId, trunk, asOf };
    if (hasSearch) replacements.searchLike = `${trimmedSearch}%`;

    const countRows = await sequelize.query(
      `${baseCTE} SELECT COUNT(*)::int AS count FROM active ${searchClause}`,
      { replacements, type: QueryTypes.SELECT },
    );
    const total = countRows[0]?.count || 0;

    const pageNum = Number.parseInt(page, 10);
    const limitNum = Number.parseInt(limit, 10);
    const usePagination = Number.isInteger(pageNum) && Number.isInteger(limitNum) && limitNum > 0;

    let limitClause = "";
    if (usePagination) {
      replacements.limit = limitNum;
      replacements.offset = (Math.max(pageNum, 1) - 1) * limitNum;
      limitClause = `LIMIT :limit OFFSET :offset`;
    }

    const rawRows = await sequelize.query(
      `${baseCTE} SELECT * FROM active ${searchClause} ORDER BY "areaPrefix" ASC ${limitClause}`,
      { replacements, type: QueryTypes.SELECT, model: Model, mapToModel: true },
    );

    const rows = rawRows.map((r) => r.get({ plain: true }));

    let hasPastBillingCycleChanges = false;
    let hasFutureBillingCycleChanges = false;

    if ((wantsPast || wantsFuture) && rows.length > 0) {
      const prefixes = rows.map((r) => r.areaPrefix);
      const rowsByPrefix = new Map(rows.map((r) => [r.areaPrefix, r]));

      if (wantsPast) {
        const pastRowsRaw = await sequelize.query(
          `
          SELECT * FROM (
            SELECT *,
              ROW_NUMBER() OVER (PARTITION BY "areaPrefix" ORDER BY "effectiveDate" DESC, "id" DESC) AS rn
            FROM ${tableName}
            WHERE "accountId" = :accountId
              AND "trunk" = :trunk
              AND "areaPrefix" IN (:prefixes)
              AND "effectiveDate" <= :asOf
          ) ranked
          WHERE rn BETWEEN 2 AND :maxDepth
          ORDER BY "areaPrefix" ASC, "effectiveDate" DESC, id DESC
          `,
          {
            replacements: { accountId, trunk, prefixes, asOf, maxDepth: PAST_DEPTH + 1 },
            type: QueryTypes.SELECT,
            model: Model,
            mapToModel: true,
          },
        );
        const pastRows = pastRowsRaw.map((r) => r.get({ plain: true }));

        for (const p of pastRows) {
          const anchor = rowsByPrefix.get(p.areaPrefix);
          if (!anchor) continue;
          if (!anchor.pastRates) anchor.pastRates = [];
          anchor.pastRates.push(p);
        }

        for (const row of rows) {
          if (!row.pastRates) row.pastRates = [];
          const lastHistorical = row.pastRates[0];
          if (
            lastHistorical &&
            (Number(lastHistorical.initialIncrement) !== Number(row.initialIncrement) ||
              Number(lastHistorical.subsequentIncrement) !== Number(row.subsequentIncrement))
          ) {
            hasPastBillingCycleChanges = true;
          }
        }
      }

      if (wantsFuture) {
        const futureRowsRaw = await sequelize.query(
          `
          SELECT *
          FROM ${tableName}
          WHERE "accountId" = :accountId
            AND "trunk" = :trunk
            AND "areaPrefix" IN (:prefixes)
            AND "effectiveDate" > :asOf
          ORDER BY "areaPrefix" ASC, "effectiveDate" ASC, id ASC
          `,
          {
            replacements: { accountId, trunk, prefixes, asOf },
            type: QueryTypes.SELECT,
            model: Model,
            mapToModel: true,
          },
        );
        const futureRows = futureRowsRaw.map((r) => r.get({ plain: true }));

        for (const f of futureRows) {
          const anchor = rowsByPrefix.get(f.areaPrefix);
          if (!anchor) continue;
          if (!anchor.futureRates) anchor.futureRates = [];
          anchor.futureRates.push(f);
        }

        for (const row of rows) {
          if (!row.futureRates) row.futureRates = [];
          let compareAgainst = row;
          for (const step of row.futureRates) {
            if (
              Number(step.initialIncrement) !== Number(compareAgainst.initialIncrement) ||
              Number(step.subsequentIncrement) !== Number(compareAgainst.subsequentIncrement)
            ) {
              hasFutureBillingCycleChanges = true;
            }
            compareAgainst = step;
          }
        }
      }
    }

    return {
      rows,
      total,
      view: normalizedView,
      hasPastBillingCycleChanges,
      hasFutureBillingCycleChanges,
    };
  }

  async function getRateAsOf({ accountId, trunk, areaPrefix, date }) {
    const asOf = toDateOnlyString(date);
    if (!asOf) throw new Error("getRateAsOf requires a date");

    const rows = await sequelize.query(
      `
      SELECT *
      FROM ${tableName}
      WHERE "accountId" = :accountId
        AND "trunk" = :trunk
        AND "areaPrefix" = :areaPrefix
        AND "effectiveDate" <= :asOf
        AND ("cutoffDate" IS NULL OR "cutoffDate" > :asOf)
      ORDER BY "effectiveDate" DESC, "id" DESC
      LIMIT 1
      `,
      {
        replacements: { accountId, trunk, areaPrefix, asOf },
        type: QueryTypes.SELECT,
        model: Model,
        mapToModel: true,
      }
    );

    return rows[0] || null;
  }

  async function getRowsForPrefix({ accountId, trunk, areaPrefix }, options = {}) {
    return Model.findAll({
      where: { accountId, trunk, areaPrefix },
      order: [
        ["effectiveDate", "DESC"],
        ["id", "DESC"],
      ],
      transaction: options.transaction,
    });
  }

  async function pruneInactiveRows({ accountId, trunk, areaPrefix }, transaction) {
    const asOf = todayDateOnly();
    const rows = await getRowsForPrefix({ accountId, trunk, areaPrefix }, { transaction });
    const { inactiveRows } = classifyRows(rows, asOf);

    const toDelete = inactiveRows.slice(PAST_DEPTH);
    if (toDelete.length > 0) {
      await Model.destroy({
        where: { id: toDelete.map((r) => r.id) },
        transaction,
      });
    }
  }

 
  /**
   * @param {object} fields — accountId, trunk, destination, areaPrefix,
   *   areaName, rate, initialIncrement, subsequentIncrement, effectiveDate,
   *   userId, fileReference
   * @param {import('sequelize').Transaction} transaction
   * @returns {{created: boolean, row: object}}
   */
  async function applySingleRateChange(
    {
      accountId,
      trunk,
      destination,
      areaPrefix,
      areaName,
      rate,
      initialIncrement,
      subsequentIncrement,
      effectiveDate,
      userId,
      fileReference,
    },
    transaction
  ) {
    const effDate = toDateOnlyString(effectiveDate);
    if (!effDate) throw new Error(`effectiveDate is required for areaPrefix ${areaPrefix}`);

    const candidate = { rate, initialIncrement, subsequentIncrement };

    const existingSameDate = await Model.findOne({
      where: { accountId, trunk, areaPrefix, effectiveDate: effDate },
      transaction,
    });

    if (existingSameDate && ratesEqual(existingSameDate, candidate)) {
      return { created: false, row: existingSameDate };
    }

    let row;
    if (existingSameDate) {
      await existingSameDate.update(
        { destination, areaName, rate, initialIncrement, subsequentIncrement, fileReference, updatedBy: userId },
        { transaction }
      );
      row = existingSameDate;
    } else {
      const previous = await Model.findOne({
        where: { accountId, trunk, areaPrefix, effectiveDate: { [Op.lt]: effDate } },
        order: [
          ["effectiveDate", "DESC"],
          ["id", "DESC"],
        ],
        transaction,
      });

      if (previous && ratesEqual(previous, candidate)) {
        return { created: false, row: previous };
      }

      row = await Model.create(
        {
          accountId,
          trunk,
          destination,
          areaPrefix,
          areaName,
          rate,
          initialIncrement,
          subsequentIncrement,
          effectiveDate: effDate,
          fileReference,
          createdBy: userId,
          updatedBy: null,
        },
        { transaction }
      );
    }

    await pruneInactiveRows({ accountId, trunk, areaPrefix }, transaction);

    return { created: !existingSameDate, row };
  }

  async function applyUploadedRates({ account, trunk, rateData, userId, fileReference, mode, cutoffDate }) {
    const accountId = account.id;

    if (mode === "replace") {
      await sequelize.transaction(async (t) => {
        await resetForReplace({ accountId, trunk, cutoffDate }, t);
      });
    }
    const enriched = await DiffService.enrich(rateData);
    const asOf = todayDateOnly();
    const dedupedByKey = new Map();
    for (const row of enriched) {
      const effDate = toDateOnlyString(row.effectiveDate);
      if (!effDate) throw new Error(`effectiveDate is required for areaPrefix ${row.areaPrefix}`);
      dedupedByKey.set(`${row.areaPrefix}|${effDate}`, { ...row, effectiveDate: effDate });
    }
    const rows = [...dedupedByKey.values()];

    const existingRows = await Model.findAll({ where: { accountId, trunk } });
    const byPrefix = new Map();
    for (const dbRow of existingRows) {
      const plain = dbRow.get({ plain: true });
      if (!byPrefix.has(plain.areaPrefix)) byPrefix.set(plain.areaPrefix, []);
      byPrefix.get(plain.areaPrefix).push(plain);
    }
    for (const list of byPrefix.values()) {
      list.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
    }

    const findPrevious = (list, effDate) => {
      let candidate = null;
      for (const r of list) {
        if (r.effectiveDate < effDate) candidate = r;
        else break;
      }
      return candidate;
    };
    const findSameDate = (list, effDate) => list.find((r) => r.effectiveDate === effDate) || null;

    const rowsToInsert = [];
    const rowsToUpdate = [];
    const affectedPrefixes = new Set();
    const results = { created: [], unchanged: [] };

    for (const row of rows) {
      const list = byPrefix.get(row.areaPrefix) || [];
      const previous = findPrevious(list, row.effectiveDate);
      const candidate = {
        rate: row.rate,
        initialIncrement: row.initialIncrement,
        subsequentIncrement: row.subsequentIncrement,
      };

      if (previous && ratesEqual(previous, candidate)) {
        results.unchanged.push(previous);
        continue;
      }

      const existingSameDate = findSameDate(list, row.effectiveDate);

      if (existingSameDate && ratesEqual(existingSameDate, candidate)) {
        results.unchanged.push(existingSameDate);
        continue;
      }
      let representative;

      if (existingSameDate) {
        const fields = {
          destination: row.destination,
          areaName: row.areaName,
          rate: row.rate,
          initialIncrement: row.initialIncrement,
          subsequentIncrement: row.subsequentIncrement,
          fileReference,
          updatedBy: userId,
        };
        rowsToUpdate.push({ id: existingSameDate.id, fields });
        representative = Object.assign(existingSameDate, fields);
      } else {
        representative = {
          accountId,
          trunk,
          destination: row.destination,
          areaPrefix: row.areaPrefix,
          areaName: row.areaName,
          rate: row.rate,
          initialIncrement: row.initialIncrement,
          subsequentIncrement: row.subsequentIncrement,
          effectiveDate: row.effectiveDate,
          fileReference,
          createdBy: userId,
          updatedBy: null,
        };
        rowsToInsert.push(representative);
        list.push(representative);
        list.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
        byPrefix.set(row.areaPrefix, list);
      }

      results.created.push(representative);
      affectedPrefixes.add(row.areaPrefix);
    }

    await sequelize.transaction(async (transaction) => {
      if (rowsToInsert.length) {
        const inserted = await Model.bulkCreate(rowsToInsert, { transaction, returning: true });
        inserted.forEach((dbRow, i) => {
          Object.assign(rowsToInsert[i], dbRow.get({ plain: true }));
        });
      }

      if (rowsToUpdate.length) {
        await Promise.all(
          rowsToUpdate.map(({ id, fields }) => Model.update(fields, { where: { id }, transaction }))
        );
      }

      if (affectedPrefixes.size) {
        const idsToDelete = [];
        for (const prefix of affectedPrefixes) {
          const list = byPrefix.get(prefix) || [];
          const newestFirst = [...list].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
          const { inactiveRows } = classifyRows(newestFirst, asOf);
          for (const r of inactiveRows.slice(PAST_DEPTH)) {
            if (r.id) idsToDelete.push(r.id);
          }
        }
        if (idsToDelete.length) {
          await Model.destroy({ where: { id: { [Op.in]: idsToDelete } }, transaction });
        }
      }
    });

    return results;
  }

  async function updateAreaName({ accountId, trunk, areaPrefix, areaName, userId }) {
    const [count] = await Model.update(
      { areaName, updatedBy: userId },
      { where: { accountId, trunk, areaPrefix } }
    );
    return count;
  }

  async function deleteRate({ rateRowId }) {
    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    const asOf = todayDateOnly();
    const siblings = await getRowsForPrefix({
      accountId: target.accountId,
      trunk: target.trunk,
      areaPrefix: target.areaPrefix,
    });
    const { activeRow, inactiveRows } = classifyRows(siblings, asOf);

    const isActive = activeRow && activeRow.id === target.id;
    if (isActive && inactiveRows.length === 0) {
      const err = new Error(
        "Cannot delete the only rate for this destination — add a replacement rate before deleting this one."
      );
      err.status = 400;
      throw err;
    }

    await target.destroy();
    return target;
  }

  // ★ FIX: original file had this function declared TWICE in the same
  // scope (once with mode==="later"/cutoffDate handling, once without).
  // In JS, a later function declaration silently overwrites an earlier
  // one with the same name — so the mode/cutoffDate branch was dead code
  // and never actually ran; only this simpler "delete everything for this
  // prefix" version was ever live. Keeping just that live version.
  async function deleteAllForRow({ rateRowId }) {
    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    const { accountId, trunk, areaPrefix } = target;

    return sequelize.transaction(async (transaction) => {
      const rows = await getRowsForPrefix({ accountId, trunk, areaPrefix }, { transaction });
      const ids = rows.map((r) => r.id);
      await Model.destroy({ where: { id: ids }, transaction });
      return target;
    });
  }

 async function getRateComparisonView({ accountId, trunk }) {
  const asOf = todayDateOnly();

  const allRows = await Model.findAll({
    where: { accountId, trunk },
    order: [
      ["areaPrefix", "ASC"],
      ["effectiveDate", "ASC"],
      ["id", "ASC"],
    ],
  });

  const byPrefix = new Map();
  for (const row of allRows) {
    if (!byPrefix.has(row.areaPrefix)) byPrefix.set(row.areaPrefix, []);
    byPrefix.get(row.areaPrefix).push(row);
  }

  const result = [];
  for (const [areaPrefix, rowsAsc] of byPrefix) {
    const { activeRow, pendingRows } = classifyRows([...rowsAsc].reverse(), asOf);

    const pendingAsc = [...pendingRows].sort((a, b) =>
      toDateOnlyString(a.effectiveDate).localeCompare(toDateOnlyString(b.effectiveDate))
    );

    const chain = [];
    let previous = activeRow;
    for (const pendingRow of pendingAsc) {
      chain.push({
        row: pendingRow,
        status: classifyRateChange(previous, pendingRow),
        comparedAgainstEffectiveDate: previous ? toDateOnlyString(previous.effectiveDate) : null,
      });
      previous = pendingRow;
    }

    // 👇 FIX 1: active row has a future cutoffDate — surface it as its own step,
    // since it never shows up in pendingRows (its effectiveDate is already past/current).
    const activeCutoff = activeRow ? toDateOnlyString(activeRow.cutoffDate) : null;
    if (activeRow && activeCutoff && activeCutoff > asOf) {
      chain.unshift({
        row: activeRow,
        status: "Pending Delete",
        comparedAgainstEffectiveDate: null,
        cutoffDate: activeCutoff, // the date it actually takes effect (deletion date)
      });
    }

    const anchor = activeRow || pendingAsc[0];
    result.push({
      areaPrefix,
      areaName: anchor?.areaName,
      destination: anchor?.destination,
      current: activeRow || null,
      pending: chain,
    });
  }

  return result;
}

  async function getHistory({ accountId, trunk, areaPrefix }) {
    return Model.findAll({
      where: { accountId, trunk, areaPrefix },
      order: [["effectiveDate", "DESC"]],
    });
  }

  async function scheduleRateCutoff({ rateRowId, cutoffDate }) {
    const cutoff = toDateOnlyString(cutoffDate);
    if (!cutoff) {
      const err = new Error("A valid cutoffDate is required to schedule a delete");
      err.status = 400;
      throw err;
    }

    const today = todayDateOnly();
    if (cutoff < today) {
      const err = new Error("cutoffDate cannot be in the past");
      err.status = 400;
      throw err;
    }

    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    await target.update({ cutoffDate: cutoff });
    return target;
  }

  async function scheduleCutoffAllForRow({ rateRowId, cutoffDate }) {
    const cutoff = toDateOnlyString(cutoffDate);
    if (!cutoff) {
      const err = new Error("A valid cutoffDate is required to schedule a delete");
      err.status = 400;
      throw err;
    }
    const today = todayDateOnly();
    if (cutoff < today) {
      const err = new Error("cutoffDate cannot be in the past");
      err.status = 400;
      throw err;
    }

    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    const { accountId, trunk, areaPrefix } = target;

    return sequelize.transaction(async (transaction) => {
      const rows = await getRowsForPrefix({ accountId, trunk, areaPrefix }, { transaction });
      const asOf = todayDateOnly();
      const { activeRow } = classifyRows(rows, asOf);

      if (!activeRow) {
        const err = new Error("No active rate found for this destination — nothing to schedule");
        err.status = 400;
        throw err;
      }

      await activeRow.update({ cutoffDate: cutoff }, { transaction });

      const idsToDelete = rows.filter((r) => r.id !== activeRow.id).map((r) => r.id);
      if (idsToDelete.length) {
        await Model.destroy({ where: { id: idsToDelete }, transaction });
      }

      return activeRow;
    });
  }

  return {
    Model,
    tableName,
    toDateOnlyString,
    todayDateOnly,
    getActiveRates,
    getRateAsOf,
    getRowsForPrefix,
    classifyRows,
    pruneInactiveRows,
    ratesEqual,
    applySingleRateChange,
    applyUploadedRates,
    updateAreaName,
    deleteRate,
    deleteAllForRow,
    classifyRateChange,
    getRateComparisonView,
    getHistory,
    resetForReplace,
    scheduleRateCutoff,
    scheduleCutoffAllForRow,
  };
}

const customerRateService = createRateService({ Model: CustomerRate, tableName: "customer_rates" });

module.exports = {
  ...customerRateService,
  createRateService,
};