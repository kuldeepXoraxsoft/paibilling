"use strict";

const ExcelJS = require("exceljs");

const SHEET_NAME  = "Exposure";
const MAX_ROWS    = 20000; // sanity cap on rows read from the sheet
const MAX_UPDATES = 2000;  // max rows actually changed per upload
const MAX_ABS_NET = 1e13;  // DECIMAL(18,4) overflow guard

// Header text is normalised (lowercase, alphanumerics only) before matching,
// so "New Net", "new_net" and "NEW NET *" are all the same column.
const COLUMNS = [
  { key: "accountId",   header: "Account ID",    width: 18, reference: true },
  { key: "accountName", header: "Account Name",  width: 36, reference: true },
  { key: "role",        header: "Role",          width: 14, reference: true },
  { key: "owner",       header: "Account Owner", width: 24, reference: true },
  { key: "currentNet",  header: "Current Net",   width: 22, reference: true, numeric: true },
  { key: "newNet",      header: "New Net",       width: 22, input: true },
];

const COLUMN_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));
const REQUIRED_KEYS = ["accountId", "newNet"];
const ROLE_LABEL = { customer: "Customer", vendor: "Vendor", both: "Bilateral" };

const normKey = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER_LOOKUP = {};
COLUMNS.forEach((c) => {
  HEADER_LOOKUP[normKey(c.key)] = c.key;
  HEADER_LOOKUP[normKey(c.header)] = c.key;
});

/* ───────────────────────────── Template ───────────────────────────── */

/**
 * @param {Array} accounts rows from ExposureService.getAllAccountsExposureForExport()
 * @returns {Promise<Buffer>}
 */
const buildTemplate = async (accounts) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Cyvora Billing";
  const ws = wb.addWorksheet(SHEET_NAME, { views: [{ state: "frozen", ySplit: 1 }] });
  const info = wb.addWorksheet("Instructions");

  COLUMNS.forEach((c, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: c.input ? "FF2B6CB0" : "FF718096" }, // blue = fill this, grey = reference
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    ws.getColumn(i + 1).width = c.width;
  });
  ws.getRow(1).height = 28;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

  accounts.forEach((a, idx) => {
    const r = idx + 2;
    ws.getCell(r, 1).value = String(a.accountId);
    ws.getCell(r, 2).value = a.accountName || "";
    ws.getCell(r, 3).value = ROLE_LABEL[a.accountRole] || "";
    ws.getCell(r, 4).value = a.ownerName || "";

    const currentCell = ws.getCell(r, 5);
    currentCell.value = Number(a.netExposure || 0);
    currentCell.numFmt = "#,##0.0000;-#,##0.0000";

    const inputCell = ws.getCell(r, 6);
    inputCell.numFmt = "#,##0.0000;-#,##0.0000";
    inputCell.dataValidation = {
      type: "decimal",
      operator: "between",
      allowBlank: true,
      formulae: [-MAX_ABS_NET, MAX_ABS_NET],
      showErrorMessage: true,
      errorStyle: "stop",
      errorTitle: "Invalid amount",
      error: "Enter a number (negative = payable). Leave blank to keep the current value.",
    };
  });

  info.columns = [{ width: 18 }, { width: 100 }];
  info.addRow(["Upload Exposure - Instructions"]).font = { bold: true, size: 14 };
  info.addRow([]);
  [
    'Fill "New Net" on the "Exposure" sheet. Blue header = input, grey headers = reference only.',
    "Net Exposure = (AR + Unbilled Customer Usage) - (AP + Unbilled Vendor Usage).",
    "Positive value = receivable (we will receive). Negative value = payable (we owe).",
    "The net exposure is SET to the value you enter (it does not add to the current value).",
    "Leave the cell blank to keep the current value. Enter 0 to set the net to zero.",
    "The difference is booked as an adjustment and recorded in the exposure audit trail (event: EXPOSURE_UPLOAD_ADJUSTMENT).",
    "Unbilled usage is calculated from CDRs and is never changed by an upload.",
    "Account ID is the key. Do not edit it. Account Name, Role, Owner and Current Net are ignored on upload.",
    "Uploading the same file twice is safe: the second time nothing changes.",
    "Always use a freshly downloaded template. Old templates (New AR / New AP) are rejected.",
  ].forEach((t) => info.addRow([t]));

  return wb.xlsx.writeBuffer();
};

/* ───────────────────────────── Parsing ───────────────────────────── */

const unwrap = (value) => {
  if (value == null) return null;
  if (value instanceof Date) return value;
  if (typeof value === "object") {
    if (Array.isArray(value.richText)) return value.richText.map((t) => t.text).join("");
    if (value.result !== undefined) return unwrap(value.result); // formula
    if (value.text !== undefined) return unwrap(value.text);     // hyperlink
    return null;
  }
  return value;
};

const cellText = (value) => {
  const v = unwrap(value);
  if (v == null || v instanceof Date) return "";
  return String(v).trim();
};

const NUMBER_PATTERN = /^[+-]?\d+(\.\d+)?$/;

const cellAmount = (value) => {
  const v = unwrap(value);
  if (v == null || v === "") return { state: "blank" };
  if (v instanceof Date) return { state: "invalid", raw: v.toISOString() };

  if (typeof v === "number") {
    return Number.isFinite(v) ? { state: "value", value: v } : { state: "invalid", raw: v };
  }

  const text = String(v).trim();
  if (!text) return { state: "blank" };

  const cleaned = text.replace(/[,\s$]/g, "");
  if (!NUMBER_PATTERN.test(cleaned)) return { state: "invalid", raw: text };

  const n = Number(cleaned);
  return Number.isFinite(n) ? { state: "value", value: n } : { state: "invalid", raw: text };
};

const parseWorkbook = async (buffer) => {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch (_err) {
    throw new Error("Could not read the file. Upload the .xlsx template downloaded from the system.");
  }

  const ws = wb.getWorksheet(SHEET_NAME) || wb.worksheets[0];
  if (!ws) throw new Error(`Sheet "${SHEET_NAME}" not found`);

  const indexToKey = {};
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = HEADER_LOOKUP[normKey(cellText(cell.value))];
    if (key) indexToKey[colNumber] = key;
  });

  const present = new Set(Object.values(indexToKey));
  const missing = REQUIRED_KEYS.filter((k) => !present.has(k));
  if (missing.length > 0) {
    const names = missing.map((k) => COLUMN_BY_KEY[k].header).join(", ");
    throw new Error(`Missing columns: ${names}. Please download a fresh template.`);
  }

  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;

    const rec = { rowNumber, accountId: "", net: { state: "blank" } };
    Object.entries(indexToKey).forEach(([idx, key]) => {
      const raw = row.getCell(Number(idx)).value;
      if (key === "accountId") rec.accountId = cellText(raw);
      else if (key === "newNet") rec.net = cellAmount(raw);
    });

    if (rec.accountId || rec.net.state !== "blank") rows.push(rec);
  });

  return rows;
};

/* ───────────────────────────── Validation ───────────────────────────── */

/**
 * Splits parsed rows into: updates to apply, per-row errors, and the number
 * of untouched rows (New Net blank).
 */
const validateRows = (rows) => {
  const updates = [];
  const errors = [];
  const seen = new Set();
  let ignoredCount = 0;

  for (const r of rows) {
    if (r.net.state === "blank") {
      ignoredCount += 1;
      continue;
    }

    const problems = [];
    if (!r.accountId) problems.push("Account ID is required");

    if (r.net.state === "invalid") {
      problems.push(`New Net "${r.net.raw}" is not a valid number`);
    } else if (r.net.state === "value" && Math.abs(r.net.value) > MAX_ABS_NET) {
      problems.push("New Net is out of the allowed range");
    }

    if (r.accountId && seen.has(r.accountId)) problems.push("Duplicate Account ID in file");

    if (problems.length > 0) {
      errors.push({ row: r.rowNumber, accountId: r.accountId || null, accountName: null, error: problems.join("; ") });
      continue;
    }

    seen.add(r.accountId);
    updates.push({
      row: r.rowNumber,
      accountId: r.accountId,
      net: r.net.value,
    });
  }

  return { updates, errors, ignoredCount };
};

module.exports = { MAX_ROWS, MAX_UPDATES, buildTemplate, parseWorkbook, validateRows };