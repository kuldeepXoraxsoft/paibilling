"use strict";

const connection      = require("../redis/connection");
const ExposureService = require("../services/ExposureService");
const logger          = require("../utils/logger");
const ExcelJS         = require("exceljs");
const { Parser }      = require("json2csv");
const {
  MAX_ROWS,
  MAX_UPDATES,
  buildTemplate,
  parseWorkbook,
  validateRows,
} = require("../services/exposureUploadTemplate");

const exposureService = new ExposureService(connection);

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE     = 100;

const ROLE_LABEL = { customer: "Customer", vendor: "Vendor", both: "Bilateral" };

const isValidAccountId = (accountId) =>
  typeof accountId === "string" && accountId.trim().length > 0;

const clampInt = (value, fallback, min, max) => {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

const isValidationError = (err) =>
  typeof err.message === "string" && err.message.startsWith("[ExposureService] Invalid");

/**
 * Non-admin users can only ever see their own accounts, regardless of what
 * the client sends. Admins may pass any owner (or none = all owners).
 * Assumes auth middleware populates req.user = { id, role, ... }.
 */
const resolveOwnerScope = (req, requestedOwner) => {
  const u = req.user;
  if (u && u.role && u.role !== "admin") return String(u.id);
  return requestedOwner || null;
};

const getAllAccountsExposure = async (req, res) => {
  try {
    const { accountOwner, page = 1, limit = DEFAULT_PAGE_SIZE } = req.query;

    const result = await exposureService.getAllAccountsExposure({
      accountOwner: resolveOwnerScope(req, accountOwner),
      page:  clampInt(page, 1, 1, 100000),
      limit: clampInt(limit, DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE),
    });

    return res.json({ success: true, data: result.data, pagination: result.pagination });
  } catch (err) {
    logger.error("[ExposureController] getAllAccountsExposure failed", { error: err.message });
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/exposure/:accountId
// ─────────────────────────────────────────────────────────────────────────────
const getLiveExposure = async (req, res) => {
  try {
    const { accountId } = req.params;
    if (!isValidAccountId(accountId)) {
      return res.status(400).json({ success: false, message: "accountId is required" });
    }

    const data = await exposureService.getLiveExposure(accountId);
    if (!data) {
      return res.status(404).json({ success: false, message: "Account exposure not found" });
    }

    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] getLiveExposure failed", { error: err.message });
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/exposure/bulk
// Still available for direct accountId-list lookups (e.g. other pages that
// already have a known set of accountIds); the main exposure list page no
// longer uses this — it goes through getAllAccountsExposure instead.
// ─────────────────────────────────────────────────────────────────────────────
const getBulkLiveExposure = async (req, res) => {
  try {
    const { accountIds } = req.body;

    if (!Array.isArray(accountIds) || accountIds.length === 0) {
      return res.status(400).json({ success: false, message: "accountIds must be a non-empty array" });
    }
    if (accountIds.length > 500) {
      return res.status(400).json({ success: false, message: "Maximum 500 accountIds per request" });
    }
    if (!accountIds.every(isValidAccountId)) {
      return res.status(400).json({ success: false, message: "accountIds must all be non-empty strings" });
    }

    const data = await exposureService.getBulkLiveExposure(accountIds);
    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] getBulkLiveExposure failed", { error: err.message });
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/exposure/:accountId/audit
// ─────────────────────────────────────────────────────────────────────────────
const getAuditTrail = async (req, res) => {
  try {
    const { accountId } = req.params;
    if (!isValidAccountId(accountId)) {
      return res.status(400).json({ success: false, message: "accountId is required" });
    }

    const { limit, offset, eventType = null } = req.query;

    const data = await exposureService.getAuditTrail(accountId, {
      limit:     clampInt(limit, 50, 1, 500),
      offset:    clampInt(offset, 0, 0, Number.MAX_SAFE_INTEGER),
      eventType: eventType || null,
    });

    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] getAuditTrail failed", { error: err.message });
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/exposure/:accountId/history
// Daily trend from account_exposure_snapshot (nightly worker).
// ─────────────────────────────────────────────────────────────────────────────
const getExposureHistory = async (req, res) => {
  try {
    const { accountId } = req.params;
    if (!isValidAccountId(accountId)) {
      return res.status(400).json({ success: false, message: "accountId is required" });
    }

    const { days } = req.query;

    const data = await exposureService.getSnapshotTrend(accountId, {
      days: clampInt(days, 30, 1, 365),
    });

    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] getExposureHistory failed", { error: err.message });
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Admin / testing endpoints — not called from production billing flow
// ─────────────────────────────────────────────────────────────────────────────

const recordInvoice = async (req, res) => {
  try {
    const { accountId } = req.params;
    const { amount, type = "customer", referenceId } = req.body;

    if (!isValidAccountId(accountId)) {
      return res.status(400).json({ success: false, message: "accountId is required" });
    }
    if (amount === undefined || amount === null || amount === "") {
      return res.status(400).json({ success: false, message: "amount is required" });
    }
    if (!["customer", "vendor"].includes(type)) {
      return res.status(400).json({ success: false, message: "type must be customer or vendor" });
    }

    if (type === "customer") {
      await exposureService.onCustomerInvoiceCreated(accountId, amount, { referenceId });
    } else {
      await exposureService.onVendorInvoiceCreated(accountId, amount, { referenceId });
    }

    const data = await exposureService.getLiveExposure(accountId);
    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] recordInvoice failed", { error: err.message });
    const status = isValidationError(err) ? 400 : 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};

const recordPayment = async (req, res) => {
  try {
    const { accountId } = req.params;
    const { amount, type = "customer", referenceId } = req.body;

    if (!isValidAccountId(accountId)) {
      return res.status(400).json({ success: false, message: "accountId is required" });
    }
    if (amount === undefined || amount === null || amount === "") {
      return res.status(400).json({ success: false, message: "amount is required" });
    }
    if (!["customer", "vendor"].includes(type)) {
      return res.status(400).json({ success: false, message: "type must be customer or vendor" });
    }

    if (type === "customer") {
      await exposureService.onCustomerPaymentReceived(accountId, amount, { referenceId });
    } else {
      await exposureService.onVendorPaymentSent(accountId, amount, { referenceId });
    }

    const data = await exposureService.getLiveExposure(accountId);
    return res.json({ success: true, data });
  } catch (err) {
    logger.error("[ExposureController] recordPayment failed", { error: err.message });
    const status = isValidationError(err) ? 400 : 500;
    return res.status(status).json({ success: false, message: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/exposure/export
// Body: { accountOwner?, format: "csv" | "excel", filename? }
//
// Exports exposure for ALL active accounts in the caller's scope — the
// client no longer sends row data, so the export is independent of whatever
// page/page-size is currently displayed.
// ─────────────────────────────────────────────────────────────────────────────

const EXPORT_COLUMNS = [
  { key: "accountName",           label: "Account Name",        width: 40 },
  { key: "roleLabel",             label: "Role",                width: 14 },
  { key: "ownerName",             label: "Account Owner",       width: 24 },
  { key: "arExposure",            label: "Acc. Receivable",     width: 20, numeric: true },
  { key: "apExposure",            label: "Acc. Payable",        width: 20, numeric: true },
  { key: "unbilledCustomerUsage", label: "Unbilled (Cust)",     width: 20, numeric: true },
  { key: "unbilledVendorUsage",   label: "Unbilled (Vend)",     width: 20, numeric: true },
  { key: "netExposure",           label: "Net Exposure",        width: 20, numeric: true, signed: true },
];

const THIN_BORDER = {
  top: { style: "thin" }, bottom: { style: "thin" },
  left: { style: "thin" }, right: { style: "thin" },
};

const exportExposure = async (req, res) => {
  try {
    const { accountOwner, format = "excel", filename } = req.body || {};

    if (!["csv", "excel"].includes(format)) {
      return res.status(400).json({ error: "format must be csv or excel" });
    }

    const safeName = String(filename || "Account_Exposure").replace(/[^\w.-]/g, "_");

    const accounts = await exposureService.getAllAccountsExposureForExport({
      accountOwner: resolveOwnerScope(req, accountOwner),
    });

    const rows = accounts.map((a) => ({
      ...a,
      roleLabel: ROLE_LABEL[a.accountRole] || "-",
    }));

    const totals = {};
    EXPORT_COLUMNS.filter((c) => c.numeric).forEach((c) => {
      totals[c.key] = +rows.reduce((sum, r) => sum + Number(r[c.key] || 0), 0).toFixed(4);
    });

    const now = new Date();
    const generatedAt = `${now.toLocaleDateString("en-GB").replace(/\//g, "-")} ${now.toLocaleTimeString("en-GB")}`;

    // ── CSV ─────────────────────────────────────────────────────────────────
    if (format === "csv") {
      const parser = new Parser({
        fields: EXPORT_COLUMNS.map((c) => ({ label: c.label, value: c.key })),
      });
      const csv = parser.parse([...rows, { accountName: "TOTAL", ...totals }]);

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename=${safeName}.csv`);
      return res.status(200).send(csv);
    }

    // ── Excel ───────────────────────────────────────────────────────────────
    const colCount  = EXPORT_COLUMNS.length;
    const workbook  = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Account Exposure");

    worksheet.mergeCells(1, 1, 1, colCount);
    const titleCell = worksheet.getCell(1, 1);
    titleCell.value = "Account Exposure (Live)";
    titleCell.font = { bold: true, size: 14 };
    titleCell.alignment = { horizontal: "center" };

    worksheet.mergeCells(2, 1, 2, colCount);
    const metaCell = worksheet.getCell(2, 1);
    metaCell.value = `Generated: ${generatedAt} · ${rows.length} accounts`;
    metaCell.font = { size: 10, italic: true };
    metaCell.alignment = { horizontal: "center" };

    const HEADER_ROW = 4;
    const headerRow  = worksheet.getRow(HEADER_ROW);
    EXPORT_COLUMNS.forEach((col, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = col.label;
      cell.font = { bold: true };
      cell.alignment = { horizontal: col.numeric ? "right" : "left", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };
      cell.border = THIN_BORDER;
      worksheet.getColumn(i + 1).width = col.width;
    });
    worksheet.views = [{ state: "frozen", ySplit: HEADER_ROW }];

    rows.forEach((row, idx) => {
      const excelRow = worksheet.getRow(HEADER_ROW + 1 + idx);

      EXPORT_COLUMNS.forEach((col, i) => {
        const cell = excelRow.getCell(i + 1);

        if (col.numeric) {
          const val = Number(row[col.key] || 0);
          cell.value = +val.toFixed(4);
          cell.numFmt = "#,##0.0000";
          cell.alignment = { horizontal: "right" };
          if (col.signed) {
            cell.font = { color: { argb: val < 0 ? "FFCC0000" : "FF006600" } };
          }
        } else {
          cell.value = row[col.key] || "";
        }

        if (idx % 2 === 0) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFAFA" } };
        }
        cell.border = { left: { style: "thin" }, right: { style: "thin" } };
      });
    });

    const totalRow = worksheet.getRow(HEADER_ROW + 1 + rows.length);
    EXPORT_COLUMNS.forEach((col, i) => {
      const cell = totalRow.getCell(i + 1);
      if (i === 0) cell.value = "TOTAL";
      if (col.numeric) {
        cell.value = totals[col.key];
        cell.numFmt = "#,##0.0000";
        cell.alignment = { horizontal: "right" };
      }
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };
      cell.border = { ...THIN_BORDER, bottom: { style: "double" } };
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename=${safeName}.xlsx`);
    await workbook.xlsx.write(res);
    res.end();
  } catch (e) {
    logger.error("[ExposureController] exportExposure failed", { error: e.message });
    if (!res.headersSent) {
      res.status(500).json({ error: "Export failed" });
    } else {
      res.end();
    }
  }
};
// ─────────────────────────────────────────────────────────────────────────────
// Exposure upload (admin only)
//   GET  /api/exposure/upload-template
//   POST /api/exposure/upload   (multipart, field "file")
// ─────────────────────────────────────────────────────────────────────────────

// Same text under `error` and `message`: this controller mixes both shapes.
const fail = (res, status, text) =>
  res.status(status).json({ success: false, error: text, message: text });

const requireAdmin = (req, res) => {
  if (req.user?.role === "admin") return true;
  fail(res, 403, "Only admins can upload exposure");
  return false;
};

const downloadUploadTemplate = async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;

    const accounts = await exposureService.getAllAccountsExposureForExport({ accountOwner: null });
    const buffer   = await buildTemplate(accounts);

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", 'attachment; filename="account_exposure_upload_template.xlsx"');
    res.setHeader("Cache-Control", "no-store");
    return res.send(Buffer.from(buffer));
  } catch (err) {
    logger.error("[ExposureController] downloadUploadTemplate failed", { error: err.message });
    return fail(res, 500, "Could not generate template");
  }
};

const uploadExposure = async (req, res) => {
  try {
    if (!requireAdmin(req, res)) return;
    if (!req.file?.buffer) return fail(res, 400, "Excel file is required");

    // dryRun=true (query ya form field) -> sirf preview, DB me kuch write nahi hoga.
    const dryRun =
      String(req.query?.dryRun ?? req.body?.dryRun ?? "").toLowerCase() === "true";

    let rows;
    try {
      rows = await parseWorkbook(req.file.buffer);
    } catch (err) {
      return fail(res, 400, err.message);
    }

    if (rows.length === 0) return fail(res, 400, "Sheet has no data rows");
    if (rows.length > MAX_ROWS) return fail(res, 400, `Too many rows (max ${MAX_ROWS})`);

    const { updates, errors, ignoredCount } = validateRows(rows);

    if (updates.length === 0 && errors.length === 0) {
      return fail(res, 400, "Nothing to upload. Fill New Net for at least one account.");
    }
    if (updates.length > MAX_UPDATES) {
      return fail(res, 400, `Maximum ${MAX_UPDATES} accounts can be updated per upload. Split the file.`);
    }

    // One query: which uploaded Account IDs actually exist
    const Account = require("../models/Account");
    const found = updates.length
      ? await Account.findAll({
          where: { accountId: updates.map((u) => u.accountId) },
          attributes: ["accountId", "accountName"],
          raw: true,
        })
      : [];
    const nameById = new Map(found.map((a) => [String(a.accountId), a.accountName]));

    const referenceId = `UPLOAD-${Date.now()}`;
    let processedCount = 0;
    let unchangedCount = 0;
    const preview = [];

    // Sequential on purpose: each row is its own row-locked transaction
    for (const u of updates) {
      if (!nameById.has(u.accountId)) {
        errors.push({ row: u.row, accountId: u.accountId, accountName: null, error: "Account ID not found" });
        continue;
      }

      try {
        const result = await exposureService.setNetExposure(u.accountId, u.net, {
          referenceId,
          dryRun,
          metadata: { source: "excel_upload", row: u.row, uploadedBy: req.user?.id ?? null },
        });

        if (result.changed) processedCount += 1;
        else unchangedCount += 1;

        preview.push({
          row: u.row,
          accountId: u.accountId,
          accountName: nameById.get(u.accountId) ?? null,
          changed: !!result.changed,
          previousNet: result.previousNet ?? null,
          newNet: result.newNet ?? null,
          delta: result.delta ?? 0,
        });
      } catch (err) {
        errors.push({
          row: u.row,
          accountId: u.accountId,
          accountName: nameById.get(u.accountId) ?? null,
          error: err.message.replace("[ExposureService] ", ""),
        });
      }
    }

    errors.sort((a, b) => a.row - b.row);
    preview.sort((a, b) => a.row - b.row);

    logger.info("[ExposureController] exposure upload done", {
      referenceId,
      dryRun,
      by: req.user?.id,
      processedCount,
      unchangedCount,
      ignoredCount,
      failed: errors.length,
    });

    return res.json({
      success: true,
      dryRun,
      referenceId: dryRun ? null : referenceId,
      processedCount,
      unchangedCount,
      ignoredCount,
      failedCount: errors.length,
      errors,
      // Preview/result per row (previousNet -> newNet). Frontend chahe to dikhaye, nahi to ignore kare.
      results: preview,
    });
  } catch (err) {
    logger.error("[ExposureController] uploadExposure failed", { error: err.message, stack: err.stack });
    return fail(res, 500, "Exposure upload failed");
  }
};

module.exports = {
  getAllAccountsExposure,
  getLiveExposure,
  getBulkLiveExposure,
  getAuditTrail,
  getExposureHistory,
  recordInvoice,
  recordPayment,
  exportExposure,
  downloadUploadTemplate,
  uploadExposure,
  exposureService,
};