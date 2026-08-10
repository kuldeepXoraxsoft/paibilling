"use strict";
const XLSX = require("xlsx");
const { buildHeaderMap } = require("../utils/rateHeaderAliases");

function excelSerialToDateOnly(serial) {
  // 25569 = days between Excel's day-0 (1899-12-30) and the Unix epoch.
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function parseEffectiveDateCell(rawValue) {
  if (rawValue === null || rawValue === undefined || rawValue === "") return null;

  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? null : rawValue.toISOString().slice(0, 10);
  }

  if (typeof rawValue === "number") {
    return excelSerialToDateOnly(rawValue);
  }

  const str = String(rawValue).trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const m = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (m) {
    const [, dd, mm, yyyy] = m;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }

  return null;
}

class CustomerRateParser {
  static parseFile(filePath) {
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    if (!rows.length) throw new Error("The uploaded file has no rows.");

    const [headerRow, ...dataRows] = rows;
    const { headerMap, missingRequired } = buildHeaderMap(headerRow, {
      required: ["areaPrefix", "rate", "effectiveDate"],
    });

    if (missingRequired.length > 0) {
      throw new Error(
        `Missing required column(s): ${missingRequired.join(", ")}. ` +
        `Found headers: ${headerRow.filter(Boolean).join(", ") || "(none)"}`,
      );
    }

    const indexByHeader = new Map(headerRow.map((h, i) => [h, i]));
    const parsed = [];
    const rowErrors = [];

    dataRows.forEach((row, rowIdx) => {
      if (!Array.isArray(row) || row.every((c) => c === "" || c == null)) return;

      const rowNumber = rowIdx + 2; // +1 for header row, +1 for 0-based index
      const record = { areaName: "", areaPrefix: "", rate: 0, effectiveDate: null };
      let rawRate;
      let rawEffectiveDate;

      for (const [original, field] of Object.entries(headerMap)) {
        const idx = indexByHeader.get(original);
        const raw = idx != null ? row[idx] : undefined;

        if (field === "rate") {
          rawRate = raw;
          record.rate = typeof raw === "number" ? raw : parseFloat(raw) || 0;
        } else if (field === "effectiveDate") {
          rawEffectiveDate = raw;
          record.effectiveDate = parseEffectiveDateCell(raw);
        } else {
          record[field] = String(raw ?? "").trim();
        }
      }

      // Collect every real problem for this row instead of guessing one.
      const issues = [];

      if (!record.areaPrefix) {
        issues.push("areaPrefix is missing");
      }

      const rateIsBlank = rawRate === undefined || rawRate === null || String(rawRate).trim() === "";
      if (rateIsBlank) {
        issues.push("Rate is missing");
      } else if (Number.isNaN(typeof rawRate === "number" ? rawRate : parseFloat(rawRate))) {
        issues.push(`Rate is invalid — got "${rawRate}"`);
      }

      const dateIsBlank = rawEffectiveDate === undefined || rawEffectiveDate === null || String(rawEffectiveDate).trim() === "";
      if (dateIsBlank) {
        issues.push("Effective Date is missing");
      } else if (!record.effectiveDate) {
        issues.push(`Effective Date is unrecognized (expected DD-MM-YYYY, YYYY-MM-DD, or a valid Excel date) — got "${rawEffectiveDate}"`);
      }

      if (issues.length > 0) {
        rowErrors.push({
          rowNumber,
          areaPrefix: record.areaPrefix || "(missing)",
          message: `Row ${rowNumber} (areaPrefix "${record.areaPrefix || "(missing)"}"): ${issues.join("; ")}`,
        });
        return;
      }

      parsed.push(record);
    });

    return { validRows: parsed, rowErrors };
  }
}
module.exports = CustomerRateParser;