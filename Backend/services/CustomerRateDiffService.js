"use strict";
const CountryCode = require("../models/CountryCode");

const DEFAULTS = { initialIncrement: 1, subsequentIncrement: 1 };
const rowKey = (r) => `${r.areaPrefix}||${r.areaName}`;

class CustomerRateDiffService {
  /** Enrich parsed rows with billingCycle + derived destination (country name). */
  static async enrich(rows) {
  if (!rows?.length) return rows;
  const allCodes = await CountryCode.findAll({
    attributes: ["code", "country_name", "initialIncrement", "subsequentIncrement"],
    raw: true,
  });
  const sorted = allCodes
    .map((c) => ({ ...c, code: String(c.code).trim() }))
    .filter((c) => c.code)
    .sort((a, b) => b.code.length - a.code.length);

  const findMatch = (prefix) => sorted.find((c) => String(prefix).startsWith(c.code)) || null;

  return rows.map((row) => {
    const match = findMatch(row.areaPrefix);

    // Sheet ne increments diye ho toh wahi; warna service existing row se inherit
    // karegi, aur nayi prefix pe country default lagega.
    const sheetInitial = Number(row.initialIncrement);
    const sheetSubsequent = Number(row.subsequentIncrement);
    const incrementsFromSheet = sheetInitial > 0 && sheetSubsequent > 0;

    return {
      ...row,
      destination: row.destination || match?.country_name || row.areaName || "Unknown",
      initialIncrement: incrementsFromSheet
        ? sheetInitial
        : Number(match?.initialIncrement) || DEFAULTS.initialIncrement,
      subsequentIncrement: incrementsFromSheet
        ? sheetSubsequent
        : Number(match?.subsequentIncrement) || DEFAULTS.subsequentIncrement,
      incrementsFromSheet,
    };
  });
}

  /** O(n) diff keyed by areaPrefix+areaName (rows are plain objects — DB or parsed). */
  static compare(previousRows = [], currentRows = []) {
    const prevMap = new Map(previousRows.map((r) => [rowKey(r), r]));
    const currMap = new Map(currentRows.map((r) => [rowKey(r), r]));
    const allKeys = new Set([...prevMap.keys(), ...currMap.keys()]);
    const all = [];

    for (const key of allKeys) {
      const oldRow = prevMap.get(key) || null;
      const newRow = currMap.get(key) || null;
      if (oldRow && !newRow) { all.push(this._entry("removed", oldRow, null)); continue; }
      if (!oldRow && newRow) { all.push(this._entry("added", null, newRow)); continue; }
      const changed =
      oldRow.destination !== newRow.destination ||
      oldRow.areaName !== newRow.areaName ||
      Number(oldRow.rate) !== Number(newRow.rate) ||
      Number(oldRow.initialIncrement) !== Number(newRow.initialIncrement) ||
      Number(oldRow.subsequentIncrement) !== Number(newRow.subsequentIncrement);
      all.push(this._entry(changed ? "changed" : "unchanged", oldRow, newRow));
    }

    const changes = all.filter((e) => e.status !== "unchanged");
    const summary = {
      added: all.filter(e => e.status === "added").length,
      removed: all.filter(e => e.status === "removed").length,
      updated: all.filter(e => e.status === "changed").length,
    };
    return { all, changes, summary };
  }

  static _entry(status, oldRow, newRow) {
    const ref = newRow || oldRow;
    return {
      status,

      destination: ref.destination,
      areaPrefix: ref.areaPrefix,
      areaName: ref.areaName,

      previous: oldRow
          ? {
                destination: oldRow.destination,
                areaName: oldRow.areaName,
                areaPrefix: oldRow.areaPrefix,
                rate: Number(oldRow.rate),
                billingCycle:
                    `${oldRow.initialIncrement}/${oldRow.subsequentIncrement}`,
            }
          : null,

      current: newRow
          ? {
                destination: newRow.destination,
                areaName: newRow.areaName,
                areaPrefix: newRow.areaPrefix,
                rate: Number(newRow.rate),
                billingCycle:
                    `${newRow.initialIncrement}/${newRow.subsequentIncrement}`,
            }
          : null,
  };
  }
}
module.exports = CustomerRateDiffService;