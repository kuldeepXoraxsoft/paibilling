"use strict";

const connection      = require("../redis/connection");
const ExposureService = require("../services/ExposureService");
const logger          = require("../utils/logger");
const ExcelJS          = require("exceljs");
const { Parser }       = require("json2csv");

const exposureService = new ExposureService(connection);

const isValidAccountId = (accountId) =>
  typeof accountId === "string" && accountId.trim().length > 0;

const clampInt = (value, fallback, min, max) => {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

const isValidationError = (err) =>
  typeof err.message === "string" && err.message.startsWith("[ExposureService] Invalid");

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/exposure
// Query params: accountOwner, page, limit
// Owner-scoped, paginated account list + live exposure, merged server-side.
// ─────────────────────────────────────────────────────────────────────────────
const getAllAccountsExposure = async (req, res) => {
  try {
    const { accountOwner, page = 1, limit = 10 } = req.query;

    const result = await exposureService.getAllAccountsExposure({
      accountOwner: accountOwner || null,
      page:  clampInt(page, 1, 1, 100000),
      limit: clampInt(limit, 10, 1, 100),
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

const exportExposure = async (req, res) => {
  try {
    const { data, format, filename } = req.body;

    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ error: "Data is required and must be an array" });
    }

    const safeName = filename || "Account_Exposure";
    const total = data.reduce((sum, row) => sum + Number(row.exposure || 0), 0);
    const now = new Date();
    const generatedAt = `${now.toLocaleDateString("en-GB").replace(/\//g, "-")} ${now.toLocaleTimeString("en-GB")}`;

    if (format === "csv") {
      const fields = ["accountName", "exposure"];
      const parser = new Parser({ fields });
      const csvBody = parser.parse(data);

      const header = [
        "Account Exposure (Live)",
        `Generated: ${generatedAt}`,
        "",
      ].join("\n");

      const footer = `\n"TOTAL","","${total.toFixed(4)}"`;

      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename=${safeName}.csv`);
      return res.status(200).send(header + csvBody + footer);
    }

    const workbook  = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Account Exposure");

    // ── Title & meta header ────────────────────────────────────────────────
    worksheet.mergeCells("A1:C1");
    const titleCell = worksheet.getCell("A1");
    titleCell.value = "Account Exposure (Live)";
    titleCell.font = { bold: true, size: 14 };
    titleCell.alignment = { horizontal: "center" };

    worksheet.mergeCells("A2:C2");
    const metaCell = worksheet.getCell("A2");
    metaCell.value = `Generated: ${generatedAt}`;
    metaCell.font = { size: 10, italic: true };
    metaCell.alignment = { horizontal: "center" };

    // ── Column headers ──────────────────────────────────────────────────────
    const headerRow = worksheet.getRow(4);
    const headers = [
      { label: "#", key: null, width: 6 },
      { label: "Account Name", key: "accountName", width: 40 },
      { label: "Account Exposure", key: "exposure", width: 20 },
    ];

    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h.label;
      cell.font = { bold: true };
      cell.alignment = { horizontal: i === 2 ? "right" : "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };
      cell.border = {
        top: { style: "thin" }, bottom: { style: "thin" },
        left: { style: "thin" }, right: { style: "thin" },
      };
      worksheet.getColumn(i + 1).width = h.width;
    });

    // ── Data rows ───────────────────────────────────────────────────────────
    data.forEach((row, idx) => {
      const excelRow = worksheet.getRow(5 + idx);
      const exposure = Number(row.exposure || 0);
      const isNeg = exposure < 0;

      excelRow.getCell(1).value = idx + 1;
      excelRow.getCell(2).value = row.accountName || "";

      const expCell = excelRow.getCell(3);
      expCell.numFmt = "#,##0.0000";
      expCell.value = parseFloat(exposure.toFixed(4));
      expCell.font = { color: { argb: isNeg ? "FFCC0000" : "FF006600" } };
      expCell.alignment = { horizontal: "right" };

      if (idx % 2 === 0) {
        [1, 2, 3].forEach((c) => {
          excelRow.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFAFAFA" } };
        });
      }

      [1, 2, 3].forEach((c) => {
        excelRow.getCell(c).border = { left: { style: "thin" }, right: { style: "thin" } };
      });
    });

    // ── Total row ───────────────────────────────────────────────────────────
    const totalRowIdx = 5 + data.length;
    const totalRow = worksheet.getRow(totalRowIdx);

    totalRow.getCell(2).value = "TOTAL";
    totalRow.getCell(2).font = { bold: true };

    const totalCell = totalRow.getCell(3);
    totalCell.numFmt = "#,##0.0000";
    totalCell.value = parseFloat(total.toFixed(4));
    totalCell.font = { bold: true, color: { argb: total < 0 ? "FFCC0000" : "FF006600" } };
    totalCell.alignment = { horizontal: "right" };
    totalCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };

    [1, 2, 3].forEach((c) => {
      totalRow.getCell(c).border = {
        top: { style: "thin" }, bottom: { style: "double" },
        left: { style: "thin" }, right: { style: "thin" },
      };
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
    res.status(500).json({ error: e.message });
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
  exposureService,
};