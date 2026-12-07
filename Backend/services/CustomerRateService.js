"use strict";

const { Op, QueryTypes } = require("sequelize");
const sequelize = require("../models/db");
const CustomerRate = require("../models/CustomerRate");
const DiffService = require("./CustomerRateDiffService");

const PAST_DEPTH = 3;
const BUSINESS_TZ = process.env.RATES_TIMEZONE || "UTC"; // e.g. "Asia/Kolkata"

// ── Pure helpers ─────────────────────────────────────────────────────────

function toDateOnlyString(value) {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

// Business timezone ke hisaab se "aaj" (en-CA locale => YYYY-MM-DD)
function todayDateOnly() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// ILIKE ke liye %, _ aur \ escape
function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, "\\$&");
}

/**
 * Rows ko classify karta hai. Latest (effectiveDate <= asOf) row hi destination
 * ko govern karti hai:
 *  - latest ka cutoff nikal gaya  => destination dead: activeRow = null, latest expiredRows mein
 *  - warna latest = activeRow
 *  - baaki purani rows = inactiveRows (history)
 *  - effectiveDate > asOf = pendingRows
 * Input order ki zaroorat nahi, andar sort hota hai.
 */
function classifyRows(rows, asOf) {
  const sorted = [...rows].sort((a, b) => {
    const ea = toDateOnlyString(a.effectiveDate);
    const eb = toDateOnlyString(b.effectiveDate);
    if (ea !== eb) return eb.localeCompare(ea);
    return Number(b.id || 0) - Number(a.id || 0);
  });

  let activeRow = null;
  const inactiveRows = [];
  const pendingRows = [];
  const expiredRows = [];
  let latestSeen = false;

  for (const row of sorted) {
    const eff = toDateOnlyString(row.effectiveDate);
    if (eff > asOf) {
      pendingRows.push(row);
      continue;
    }
    if (!latestSeen) {
      latestSeen = true;
      const cutoff = toDateOnlyString(row.cutoffDate);
      if (cutoff && cutoff <= asOf) expiredRows.push(row);
      else activeRow = row;
      continue;
    }
    inactiveRows.push(row);
  }
  return { activeRow, inactiveRows, pendingRows, expiredRows };
}

function ratesEqual(a, b) {
  if (!a || !b) return false;
  return (
    Number(a.rate) === Number(b.rate) &&
    Number(a.initialIncrement) === Number(b.initialIncrement) &&
    Number(a.subsequentIncrement) === Number(b.subsequentIncrement)
  );
}

// Previous row sirf tab "same rate continue" maani jayegi jab usspe cutoff na ho.
function continuesInto(previous, candidate) {
  return !!previous && !previous.cutoffDate && ratesEqual(previous, candidate);
}

// Same-date row identical ho par cutoff laga ho => re-upload ka matlab "wapas active karo".
function isIdenticalLiveRow(row, candidate) {
  return !!row && !row.cutoffDate && ratesEqual(row, candidate);
}

// asOf = todayDateOnly(). Sent rows hamesha "No Change" (customer ko pehle hi bata chuke hain).
function classifyRateChange(previous, current, asOf) {
  if (current.sent) return "No Change";
  if (!previous) return "New";

  const diff = Number(current.rate) - Number(previous.rate);
  if (diff === 0) return "No Change";

  // Aaj (ya pehle) se effective => immediate
  const immediate = !!asOf && toDateOnlyString(current.effectiveDate) <= asOf;

  if (diff > 0) return immediate ? "Immediate Increase" : "Pending Increase";
  return immediate ? "Immediate Decrease" : "Pending Decrease";
}

const hasValue = (v) => v !== undefined && v !== null && v !== "";

// ── Service factory ──────────────────────────────────────────────────────

function createRateService({ Model, tableName }) {
  if (!Model || !tableName) {
    throw new Error("createRateService requires { Model, tableName }");
  }

  // Latest row <= asOf per prefix, phir cutoff filter. (Cutoff filter DISTINCT ON
  // ke BAAD lagta hai, taaki expired row ke peeche purani row resurface na kare.)
  const ACTIVE_CTE = `
    WITH latest AS (
      SELECT DISTINCT ON ("areaPrefix") *
      FROM ${tableName}
      WHERE "accountId" = :accountId
        AND "trunk" = :trunk
        AND "effectiveDate" <= :asOf
      ORDER BY "areaPrefix", "effectiveDate" DESC, "id" DESC
    ),
    active AS (
      SELECT * FROM latest
      WHERE "cutoffDate" IS NULL OR "cutoffDate" > :asOf
    )
  `;

  async function resetForReplace({ accountId, trunk, cutoffDate }, transaction) {
    const cutoff = toDateOnlyString(cutoffDate);
    if (!cutoff) throw new Error("cutoffDate is required for replace mode");

    const asOf = todayDateOnly();

    // Sirf wo rows jo abhi sach mein live hain (expired ko dobara zinda nahi karna)
    const currentRows = await sequelize.query(
      `
      SELECT id FROM (
        SELECT id, "cutoffDate", ROW_NUMBER() OVER (
          PARTITION BY "areaPrefix" ORDER BY "effectiveDate" DESC, "id" DESC
        ) AS rn
        FROM ${tableName}
        WHERE "accountId" = :accountId AND "trunk" = :trunk AND "effectiveDate" <= :asOf
      ) ranked
      WHERE rn = 1 AND ("cutoffDate" IS NULL OR "cutoffDate" > :asOf)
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

    // Live rows ke alawa sab (past history, expired, pending) hata do.
    const deleteWhere = { accountId, trunk };
    if (currentIds.length > 0) deleteWhere.id = { [Op.notIn]: currentIds };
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

    const searchClause = hasSearch
      ? `WHERE "areaPrefix" ILIKE :searchLike OR "areaName" ILIKE :searchLike`
      : "";

    const replacements = { accountId, trunk, asOf };
    if (hasSearch) replacements.searchLike = `${escapeLike(trimmedSearch)}%`;

    const countRows = await sequelize.query(
      `${ACTIVE_CTE} SELECT COUNT(*)::int AS count FROM active ${searchClause}`,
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
      `${ACTIVE_CTE} SELECT * FROM active ${searchClause} ORDER BY "areaPrefix" ASC ${limitClause}`,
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

    // Latest row pehle, cutoff check baad mein (expired => null)
    const rows = await sequelize.query(
      `
      SELECT * FROM (
        SELECT *
        FROM ${tableName}
        WHERE "accountId" = :accountId
          AND "trunk" = :trunk
          AND "areaPrefix" = :areaPrefix
          AND "effectiveDate" <= :asOf
        ORDER BY "effectiveDate" DESC, "id" DESC
        LIMIT 1
      ) latest
      WHERE "cutoffDate" IS NULL OR "cutoffDate" > :asOf
      `,
      {
        replacements: { accountId, trunk, areaPrefix, asOf },
        type: QueryTypes.SELECT,
        model: Model,
        mapToModel: true,
      },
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
      await Model.destroy({ where: { id: toDelete.map((r) => r.id) }, transaction });
    }
  }

  /**
   * Single row create/update. Transaction na mile toh khud ek bana leta hai.
   * @returns {{created: boolean, updated: boolean, row: object}}
   */
  async function applySingleRateChange(params, transaction) {
    if (!transaction) {
      return sequelize.transaction((t) => applySingleRateChange(params, t));
    }

    const {
      accountId, trunk, destination, areaPrefix, areaName,
      rate, initialIncrement, subsequentIncrement,
      effectiveDate, userId, fileReference,
    } = params;

    const effDate = toDateOnlyString(effectiveDate);
    if (!effDate) throw new Error(`effectiveDate is required for areaPrefix ${areaPrefix}`);

    const candidate = { rate, initialIncrement, subsequentIncrement };

    // Same-date check PEHLE (revert case: pending row ko previous jaisi rate pe wapas laana)
    const existingSameDate = await Model.findOne({
      where: { accountId, trunk, areaPrefix, effectiveDate: effDate },
      transaction,
    });

    if (isIdenticalLiveRow(existingSameDate, candidate)) {
      return { created: false, updated: false, row: existingSameDate };
    }

    let row;
    if (existingSameDate) {
      await existingSameDate.update(
        {
          destination, areaName, rate, initialIncrement, subsequentIncrement,
          cutoffDate: null, // re-activate
          sent: false,      // email mein dobara dikhe
          fileReference,
          updatedBy: userId,
        },
        { transaction },
      );
      row = existingSameDate;
    } else {
      const previous = await Model.findOne({
        where: { accountId, trunk, areaPrefix, effectiveDate: { [Op.lt]: effDate } },
        order: [["effectiveDate", "DESC"], ["id", "DESC"]],
        transaction,
      });

      if (continuesInto(previous, candidate)) {
        return { created: false, updated: false, row: previous };
      }

      row = await Model.create(
        {
          accountId, trunk, destination, areaPrefix, areaName,
          rate, initialIncrement, subsequentIncrement,
          effectiveDate: effDate,
          fileReference,
          createdBy: userId,
          updatedBy: null,
        },
        { transaction },
      );
    }

    await pruneInactiveRows({ accountId, trunk, areaPrefix }, transaction);

    return { created: !existingSameDate, updated: !!existingSameDate, row };
  }

  /**
   * Upload. Replace-reset + inserts + updates + prune, sab ek hi transaction mein.
   * Sheet mein increments na ho toh existing row ke increments inherit hote hain
   * (custom billing cycle reset nahi hota); nayi prefix pe country default.
   */
  async function applyUploadedRates({ account, trunk, rateData, userId, fileReference, mode, cutoffDate }) {
    const accountId = account.id;

    const enriched = await DiffService.enrich(rateData); // read-only, transaction se bahar theek hai
    const asOf = todayDateOnly();

    const dedupedByKey = new Map();
    for (const row of enriched) {
      const effDate = toDateOnlyString(row.effectiveDate);
      if (!effDate) throw new Error(`effectiveDate is required for areaPrefix ${row.areaPrefix}`);
      dedupedByKey.set(`${row.areaPrefix}|${effDate}`, { ...row, effectiveDate: effDate });
    }
    const rows = [...dedupedByKey.values()];

    return sequelize.transaction(async (transaction) => {
      if (mode === "replace") {
        await resetForReplace({ accountId, trunk, cutoffDate }, transaction);
      }

      const existingRows = await Model.findAll({ where: { accountId, trunk }, transaction });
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
        const existingSameDate = findSameDate(list, row.effectiveDate);
        const previous = findPrevious(list, row.effectiveDate);

        const baseline = existingSameDate || previous;
        const inherit = !row.incrementsFromSheet && baseline;
        const initialIncrement = inherit ? Number(baseline.initialIncrement) : row.initialIncrement;
        const subsequentIncrement = inherit ? Number(baseline.subsequentIncrement) : row.subsequentIncrement;

        const candidate = { rate: row.rate, initialIncrement, subsequentIncrement };

        // 1) same-date pehle
        if (isIdenticalLiveRow(existingSameDate, candidate)) {
          results.unchanged.push(existingSameDate);
          continue;
        }
        // 2) phir previous (sirf jab same-date row hai hi nahi)
        if (!existingSameDate && continuesInto(previous, candidate)) {
          results.unchanged.push(previous);
          continue;
        }

        let representative;

        if (existingSameDate) {
          const fields = {
            destination: row.destination,
            areaName: row.areaName,
            rate: row.rate,
            initialIncrement,
            subsequentIncrement,
            cutoffDate: null,
            sent: false,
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
            initialIncrement,
            subsequentIncrement,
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

      if (rowsToInsert.length) {
        const inserted = await Model.bulkCreate(rowsToInsert, { transaction, returning: true });
        inserted.forEach((dbRow, i) => {
          Object.assign(rowsToInsert[i], dbRow.get({ plain: true }));
        });
      }

      if (rowsToUpdate.length) {
        await Promise.all(
          rowsToUpdate.map(({ id, fields }) => Model.update(fields, { where: { id }, transaction })),
        );
      }

      if (affectedPrefixes.size) {
        const idsToDelete = [];
        for (const prefix of affectedPrefixes) {
          const { inactiveRows } = classifyRows(byPrefix.get(prefix) || [], asOf);
          for (const r of inactiveRows.slice(PAST_DEPTH)) {
            if (r.id) idsToDelete.push(r.id);
          }
        }
        if (idsToDelete.length) {
          await Model.destroy({ where: { id: { [Op.in]: idsToDelete } }, transaction });
        }
      }

      return results;
    });
  }

  async function updateAreaName({ accountId, trunk, areaPrefix, areaName, userId }) {
    const [count] = await Model.update(
      { areaName, updatedBy: userId },
      { where: { accountId, trunk, areaPrefix } },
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
        "Cannot delete the only rate for this destination — add a replacement rate before deleting this one.",
      );
      err.status = 400;
      throw err;
    }

    await target.destroy();
    return target;
  }

  async function deleteAllForRow({ rateRowId }) {
    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    const { accountId, trunk, areaPrefix } = target;

    return sequelize.transaction(async (transaction) => {
      const rows = await getRowsForPrefix({ accountId, trunk, areaPrefix }, { transaction });
      await Model.destroy({ where: { id: rows.map((r) => r.id) }, transaction });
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
      const { activeRow, inactiveRows, pendingRows } = classifyRows(rowsAsc, asOf);

      const pendingAsc = [...pendingRows].sort((a, b) =>
        toDateOnlyString(a.effectiveDate).localeCompare(toDateOnlyString(b.effectiveDate)),
      );

      if (!activeRow && pendingAsc.length === 0) continue;

      const activeCutoff = activeRow ? toDateOnlyString(activeRow.cutoffDate) : null;

      const chain = [];
      let previous = activeRow;
      for (const pendingRow of pendingAsc) {
        chain.push({
          row: pendingRow,
          status: classifyRateChange(previous, pendingRow, asOf),
          comparedAgainstEffectiveDate: previous ? toDateOnlyString(previous.effectiveDate) : null,
        });
        previous = pendingRow;
      }

      if (activeRow && activeCutoff && activeCutoff > asOf) {
        chain.unshift({
          row: activeRow,
          status: "Pending Delete",
          comparedAgainstEffectiveDate: null,
          cutoffDate: activeCutoff,
        });
      }

      const previousBeforeActive = inactiveRows[0] || null;
      const currentRowStatus = activeRow
        ? classifyRateChange(previousBeforeActive, activeRow, asOf)
        : null;

      const anchor = activeRow || pendingAsc[0];
      result.push({
        areaPrefix,
        areaName: anchor?.areaName,
        destination: anchor?.areaName,
        current: activeRow || null,
        currentStatus: currentRowStatus,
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

  function assertValidCutoff(cutoffDate) {
    const cutoff = toDateOnlyString(cutoffDate);
    if (!cutoff) {
      const err = new Error("A valid cutoffDate is required to schedule a delete");
      err.status = 400;
      throw err;
    }
    if (cutoff < todayDateOnly()) {
      const err = new Error("cutoffDate cannot be in the past");
      err.status = 400;
      throw err;
    }
    return cutoff;
  }

  async function scheduleRateCutoff({ rateRowId, cutoffDate }) {
    const cutoff = assertValidCutoff(cutoffDate);
    const target = await Model.findByPk(rateRowId);
    if (!target) return null;
    await target.update({ cutoffDate: cutoff });
    return target;
  }

  async function scheduleCutoffAllForRow({ rateRowId, cutoffDate }) {
    const cutoff = assertValidCutoff(cutoffDate);

    const target = await Model.findByPk(rateRowId);
    if (!target) return null;

    const { accountId, trunk, areaPrefix } = target;

    return sequelize.transaction(async (transaction) => {
      const rows = await getRowsForPrefix({ accountId, trunk, areaPrefix }, { transaction });
      const { activeRow } = classifyRows(rows, todayDateOnly());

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

  async function resolveSelectorIds({ accountId, trunk, search, view, excludeIds = [] }) {
    const asOf = todayDateOnly();
    const trimmedSearch = search ? String(search).trim() : "";
    const hasSearch = trimmedSearch.length > 0;
    const normalizedView = ["current", "past", "future", "all"].includes(view) ? view : "current";
    const wantsPast = normalizedView === "past" || normalizedView === "all";
    const wantsFuture = normalizedView === "future" || normalizedView === "all";

    const searchClause = hasSearch
      ? `WHERE "areaPrefix" ILIKE :searchLike OR "areaName" ILIKE :searchLike`
      : "";

    const replacements = { accountId, trunk, asOf };
    if (hasSearch) replacements.searchLike = `${escapeLike(trimmedSearch)}%`;

    const activeRows = await sequelize.query(
      `${ACTIVE_CTE} SELECT id, "areaPrefix" FROM active ${searchClause}`,
      { replacements, type: QueryTypes.SELECT },
    );

    const prefixes = activeRows.map((r) => r.areaPrefix);
    const activeIds = activeRows.map((r) => r.id);
    const ids = [...activeIds];

    if (prefixes.length > 0 && wantsPast) {
      const pastRows = await sequelize.query(
        `
        SELECT id FROM ${tableName}
        WHERE "accountId" = :accountId AND "trunk" = :trunk
          AND "areaPrefix" IN (:prefixes) AND "effectiveDate" <= :asOf
          AND id NOT IN (:activeIds)
        `,
        {
          replacements: { accountId, trunk, prefixes, asOf, activeIds: activeIds.length ? activeIds : [0] },
          type: QueryTypes.SELECT,
        },
      );
      ids.push(...pastRows.map((r) => r.id));
    }

    if (prefixes.length > 0 && wantsFuture) {
      const futureRows = await sequelize.query(
        `
        SELECT id FROM ${tableName}
        WHERE "accountId" = :accountId AND "trunk" = :trunk
          AND "areaPrefix" IN (:prefixes) AND "effectiveDate" > :asOf
        `,
        { replacements: { accountId, trunk, prefixes, asOf }, type: QueryTypes.SELECT },
      );
      ids.push(...futureRows.map((r) => r.id));
    }

    const excludeSet = new Set((excludeIds || []).map(String));
    const finalIds = [...new Set(ids)].filter((id) => !excludeSet.has(String(id)));

    return { ids: finalIds, activeIds, prefixCount: prefixes.length, view: normalizedView };
  }

  async function applyCommonRateChangeCore({ accountId, trunk, targets, fields, effectiveDate, userId, fileReference = null }) {
    const effDate = toDateOnlyString(effectiveDate);
    if (!effDate) throw new Error("effectiveDate is required");
    if (!targets.length) return { updated: [], unchanged: [], targetedPrefixCount: 0 };

    const hasRate = hasValue(fields.rate);
    const hasInitial = hasValue(fields.initialIncrement);
    const hasSubsequent = hasValue(fields.subsequentIncrement);

    if (!hasRate && !hasInitial && !hasSubsequent) {
      throw new Error("At least one of rate, initialIncrement or subsequentIncrement must be provided");
    }

    const asOf = todayDateOnly();
    const prefixes = targets.map((t) => t.areaPrefix);

    return sequelize.transaction(async (transaction) => {
      const existingRows = await Model.findAll({
        where: { accountId, trunk, areaPrefix: { [Op.in]: prefixes } },
        transaction,
      });

      const byPrefix = new Map();
      for (const r of existingRows) {
        const plain = r.get ? r.get({ plain: true }) : r;
        if (!byPrefix.has(plain.areaPrefix)) byPrefix.set(plain.areaPrefix, []);
        byPrefix.get(plain.areaPrefix).push(plain);
      }
      for (const list of byPrefix.values()) {
        list.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
      }

      const rowsToInsert = [];
      const rowsToUpdate = [];
      const unchanged = [];
      const affectedPrefixes = new Set();

      for (const target of targets) {
        const list = byPrefix.get(target.areaPrefix) || [];

        const previous = [...list].reverse().find((r) => r.effectiveDate < effDate) || null;
        const sameDate = list.find((r) => r.effectiveDate === effDate) || null;

        // Jo fields user ne nahi diye, unki value usi date ki row se, warna previous se, warna target se
        const baseline = sameDate || previous || target;

        const candidate = {
          rate: hasRate ? fields.rate : Number(baseline.rate),
          initialIncrement: hasInitial ? fields.initialIncrement : Number(baseline.initialIncrement),
          subsequentIncrement: hasSubsequent ? fields.subsequentIncrement : Number(baseline.subsequentIncrement),
        };

        if (isIdenticalLiveRow(sameDate, candidate)) {
          unchanged.push(sameDate);
          continue;
        }
        if (!sameDate && continuesInto(previous, candidate)) {
          unchanged.push(previous);
          continue;
        }

        if (sameDate) {
          const updateFields = { ...candidate, cutoffDate: null, sent: false, fileReference, updatedBy: userId };
          rowsToUpdate.push({ id: sameDate.id, fields: updateFields });
          Object.assign(sameDate, updateFields);
        } else {
          const newRow = {
            accountId,
            trunk,
            destination: target.destination,
            areaPrefix: target.areaPrefix,
            areaName: target.areaName,
            ...candidate,
            effectiveDate: effDate,
            fileReference,
            createdBy: userId,
            updatedBy: null,
          };
          rowsToInsert.push(newRow);
          list.push(newRow);
          list.sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
          byPrefix.set(target.areaPrefix, list);
        }
        affectedPrefixes.add(target.areaPrefix);
      }

      const updatedRows = [];

      if (rowsToInsert.length) {
        const inserted = await Model.bulkCreate(rowsToInsert, { transaction, returning: true });
        inserted.forEach((dbRow, i) => {
          const plain = dbRow.get({ plain: true });
          Object.assign(rowsToInsert[i], plain);
          updatedRows.push(plain);
        });
      }

      if (rowsToUpdate.length) {
        await Promise.all(
          rowsToUpdate.map(({ id, fields: f }) => Model.update(f, { where: { id }, transaction })),
        );
        updatedRows.push(...rowsToUpdate.map((r) => ({ id: r.id, ...r.fields })));
      }

      if (affectedPrefixes.size) {
        const idsToDelete = [];
        for (const prefix of affectedPrefixes) {
          const { inactiveRows } = classifyRows(byPrefix.get(prefix) || [], asOf);
          for (const r of inactiveRows.slice(PAST_DEPTH)) {
            if (r.id) idsToDelete.push(r.id);
          }
        }
        if (idsToDelete.length) {
          await Model.destroy({ where: { id: { [Op.in]: idsToDelete } }, transaction });
        }
      }

      return { updated: updatedRows, unchanged, targetedPrefixCount: targets.length };
    });
  }

  async function applyCommonRateChangeBySelector({ accountId, trunk, search, view, excludeIds, fields, effectiveDate, userId }) {
    const { ids } = await resolveSelectorIds({ accountId, trunk, search, view, excludeIds });
    if (!ids.length) return { updated: [], unchanged: [], targetedPrefixCount: 0 };

    const rows = await Model.findAll({ where: { id: { [Op.in]: ids } } });

    const byPrefix = new Map();
    for (const r of rows) {
      if (!byPrefix.has(r.areaPrefix)) byPrefix.set(r.areaPrefix, r);
    }
    return applyCommonRateChangeCore({
      accountId, trunk, targets: [...byPrefix.values()], fields, effectiveDate, userId,
    });
  }

  async function applyCommonRateChangeByIds({ accountId, trunk, ids, fields, effectiveDate, userId }) {
    if (!ids?.length) return { updated: [], unchanged: [], targetedPrefixCount: 0 };
    const rows = await Model.findAll({ where: { id: { [Op.in]: ids }, accountId, trunk } });

    const byPrefix = new Map();
    for (const r of rows) {
      if (!byPrefix.has(r.areaPrefix)) byPrefix.set(r.areaPrefix, r);
    }
    return applyCommonRateChangeCore({
      accountId, trunk, targets: [...byPrefix.values()], fields, effectiveDate, userId,
    });
  }

  async function bulkDeleteRows({ ids }) {
    if (!ids?.length) return { deletedCount: 0, blockedIds: [] };

    const targets = await Model.findAll({ where: { id: { [Op.in]: ids } } });
    if (!targets.length) return { deletedCount: 0, blockedIds: [] };

    const asOf = todayDateOnly();

    const keySet = new Map();
    for (const t of targets) {
      const key = `${t.accountId}|${t.trunk}|${t.areaPrefix}`;
      if (!keySet.has(key)) keySet.set(key, { accountId: t.accountId, trunk: t.trunk, areaPrefix: t.areaPrefix });
    }
    const allSiblings = await Model.findAll({ where: { [Op.or]: [...keySet.values()] } });

    const siblingsByKey = new Map();
    for (const s of allSiblings) {
      const key = `${s.accountId}|${s.trunk}|${s.areaPrefix}`;
      if (!siblingsByKey.has(key)) siblingsByKey.set(key, []);
      siblingsByKey.get(key).push(s);
    }

    const deletableIds = [];
    const blockedIds = [];
    for (const t of targets) {
      const key = `${t.accountId}|${t.trunk}|${t.areaPrefix}`;
      const { activeRow, inactiveRows } = classifyRows(siblingsByKey.get(key) || [], asOf);
      const isActive = activeRow && activeRow.id === t.id;
      if (isActive && inactiveRows.length === 0) blockedIds.push(t.id);
      else deletableIds.push(t.id);
    }

    const deletedCount = deletableIds.length
      ? await Model.destroy({ where: { id: { [Op.in]: deletableIds } } })
      : 0;

    return { deletedCount, blockedIds };
  }

  async function bulkDeleteAllForPrefixes({ accountId, trunk, ids }) {
    if (!ids?.length) return { deletedCount: 0 };
    const targets = await Model.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["areaPrefix"] });
    const prefixes = [...new Set(targets.map((t) => t.areaPrefix))];
    if (!prefixes.length) return { deletedCount: 0 };

    const deletedCount = await Model.destroy({
      where: { accountId, trunk, areaPrefix: { [Op.in]: prefixes } },
    });
    return { deletedCount, prefixCount: prefixes.length };
  }

  async function bulkScheduleCutoffForPrefixes({ accountId, trunk, ids, cutoffDate }) {
    const cutoff = assertValidCutoff(cutoffDate);
    if (!ids?.length) return { scheduledCount: 0, blockedPrefixes: [] };

    const targets = await Model.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["areaPrefix"] });
    const prefixes = [...new Set(targets.map((t) => t.areaPrefix))];
    if (!prefixes.length) return { scheduledCount: 0, blockedPrefixes: [] };

    const asOf = todayDateOnly();
    const allRows = await Model.findAll({ where: { accountId, trunk, areaPrefix: { [Op.in]: prefixes } } });

    const byPrefix = new Map();
    for (const r of allRows) {
      if (!byPrefix.has(r.areaPrefix)) byPrefix.set(r.areaPrefix, []);
      byPrefix.get(r.areaPrefix).push(r);
    }

    const activeIdByPrefix = new Map();
    const blockedPrefixes = [];
    for (const [prefix, rows] of byPrefix) {
      const { activeRow } = classifyRows(rows, asOf);
      if (!activeRow) {
        blockedPrefixes.push(prefix);
        continue;
      }
      activeIdByPrefix.set(prefix, activeRow.id);
    }

    const activeIds = [...activeIdByPrefix.values()];
    const idsToDelete = allRows
      .filter((r) => activeIdByPrefix.has(r.areaPrefix) && r.id !== activeIdByPrefix.get(r.areaPrefix))
      .map((r) => r.id);

    let scheduledCount = 0;
    await sequelize.transaction(async (transaction) => {
      if (activeIds.length) {
        const [count] = await Model.update(
          { cutoffDate: cutoff },
          { where: { id: { [Op.in]: activeIds } }, transaction },
        );
        scheduledCount = count;
      }
      if (idsToDelete.length) {
        await Model.destroy({ where: { id: { [Op.in]: idsToDelete } }, transaction });
      }
    });

    return { scheduledCount, blockedPrefixes };
  }

  /**
   * Retention cleanup. Jis destination ki LATEST row ka cutoff `retentionDays`
   * pehle nikal chuka hai, uski saari non-pending rows hatata hai (sirf expired
   * row hatane se purani row resurface ho jaati). Pending (future) rows safe.
   * BullMQ repeatable job se roz ek baar chalao.
   * @returns {number} deleted rows
   */
  async function purgeExpiredRows({ retentionDays = 90 } = {}) {
    const today = todayDateOnly();
    const limit = new Date();
    limit.setUTCDate(limit.getUTCDate() - retentionDays);
    const limitStr = toDateOnlyString(limit);

    const deleted = await sequelize.query(
      `
      DELETE FROM ${tableName} t
      USING (
        SELECT DISTINCT ON ("accountId", "trunk", "areaPrefix")
               "accountId", "trunk", "areaPrefix", "cutoffDate"
        FROM ${tableName}
        WHERE "effectiveDate" <= :today
        ORDER BY "accountId", "trunk", "areaPrefix", "effectiveDate" DESC, id DESC
      ) l
      WHERE l."cutoffDate" IS NOT NULL
        AND l."cutoffDate" < :limitStr
        AND t."accountId" = l."accountId"
        AND t."trunk" = l."trunk"
        AND t."areaPrefix" = l."areaPrefix"
        AND t."effectiveDate" <= :today
      RETURNING t.id
      `,
      { replacements: { today, limitStr }, type: QueryTypes.SELECT },
    );
    return deleted.length;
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
    resolveSelectorIds,
    applyCommonRateChangeCore,
    applyCommonRateChangeBySelector,
    applyCommonRateChangeByIds,
    bulkDeleteRows,
    bulkDeleteAllForPrefixes,
    bulkScheduleCutoffForPrefixes,
    purgeExpiredRows,
  };
}

const customerRateService = createRateService({ Model: CustomerRate, tableName: "customer_rates" });

module.exports = {
  ...customerRateService,
  createRateService,
};