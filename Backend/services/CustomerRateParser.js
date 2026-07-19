"use strict";
const XLSX = require("xlsx");
const { buildHeaderMap } = require("../utils/rateHeaderAliases");

class CustomerRateParser {
  static parseFile(filePath) {
    const workbook = XLSX.readFile(filePath);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    if (!rows.length) throw new Error("The uploaded file has no rows.");

    const [headerRow, ...dataRows] = rows;
    // destination isn't parsed from the file anymore — it's derived from
    // areaPrefix via CountryCode lookup. Only areaPrefix/areaName/rate required.
    const { headerMap, missingRequired } = buildHeaderMap(headerRow, {
      required: ["areaPrefix", "rate"],
    });

    if (missingRequired.length > 0) {
      throw new Error(
        `Missing required column(s): ${missingRequired.join(", ")}. ` +
        `Found headers: ${headerRow.filter(Boolean).join(", ") || "(none)"}`,
      );
    }

    const indexByHeader = new Map(headerRow.map((h, i) => [h, i]));
    const parsed = [];

    for (const row of dataRows) {
      if (!Array.isArray(row) || row.every((c) => c === "" || c == null)) continue;

      const record = { areaName: "", areaPrefix: "", rate: 0 };
      for (const [original, field] of Object.entries(headerMap)) {
        const idx = indexByHeader.get(original);
        const raw = idx != null ? row[idx] : undefined;
        if (field === "rate") record.rate = typeof raw === "number" ? raw : parseFloat(raw) || 0;
        else record[field] = String(raw ?? "").trim();
      }

      if (!record.areaPrefix) continue;
      parsed.push(record);
    }

    if (parsed.length === 0) throw new Error("No valid data rows found in uploaded file.");
    return parsed;
  }
}
module.exports = CustomerRateParser;