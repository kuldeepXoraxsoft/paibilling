"use strict";

const { Op } = require("sequelize");
const fs = require("fs");
const path = require("path");
const Account = require("../models/Account");
const CustomerRate = require("../models/CustomerRate");
const VendorRate = require("../models/VendorRate");
const RateUploadHistory = require("../models/RateUploadHistory");
const CustomerRateParser = require("../services/CustomerRateParser"); // generic — reused as-is
const { createRateService } = require("../services/CustomerRateService");
const CustomerRateEmailService = require("../services/CustomerRateEmailService");
const { persistRateSheet } = require("../utils/rateSheetStorage");
const logger = require("../utils/logger");
const User = require("../models/User");

// ── rateType → service/model resolution ─────────────────────────────────

const customerRateService = require("../services/CustomerRateService"); // pre-built customer instance
const vendorRateService = createRateService({ Model: VendorRate, tableName: "vendor_rates" });

const RATE_TYPES = ["customer", "vendor"];

function resolveRateType(raw) {
  const rateType = raw || "customer";
  if (!RATE_TYPES.includes(rateType)) return null;
  return rateType;
}

function getServiceAndModel(rateType) {
  return rateType === "vendor"
    ? { service: vendorRateService, Model: VendorRate }
    : { service: customerRateService, Model: CustomerRate };
}

function scopeFromView(view) {
  const normalizedView = ["current", "past", "future", "all"].includes(view) ? view : "current";
  return normalizedView === "current" ? "row" : "all";
}

// ── Helpers ──────────────────────────────────────────────────────────────

const cleanupUpload = (file) => {
  if (file) fs.unlink(file.path, () => {});
};

const resolveAccount = async (accountIdParam) => {
  if (accountIdParam == null) return null;
  let account = null;
  if (!Number.isNaN(Number(accountIdParam))) {
    account = await Account.findByPk(Number(accountIdParam));
  }
  if (!account) {
    account = await Account.findOne({ where: { accountId: accountIdParam } });
  }
  return account;
};

const resolveAccountTrunk = (account, trunkPrefix, rateType) => {
  const trunkListField = rateType === "vendor" ? "vendorTrunks" : "customerTrunks";
  const trunks = Array.isArray(account?.[trunkListField]) ? account[trunkListField] : [];
  return trunks.find((t) => t && t.prefix === trunkPrefix) || null;
};

const resolveTargetRateIds = (req) => {
  const { rateIds } = req.body || {};
  if (Array.isArray(rateIds) && rateIds.length > 0) {
    return [...new Set(rateIds.filter((id) => id !== null && id !== undefined && id !== ""))];
  }
  if (req.params.id) return [req.params.id];
  return [];
};

const resolveBatchItems = (req) => {
  const { rates, rateIds, updatedFields, effectiveDate, rateType, ...directFields } = req.body || {};

  if (Array.isArray(rates) && rates.length > 0) {
    return rates
      .filter((r) => r && r.id !== null && r.id !== undefined && r.id !== "")
      .map((r) => {
        const { id, effectiveDate: rowEffectiveDate, ...rowFields } = r;
        return { id, fields: rowFields, effectiveDate: rowEffectiveDate };
      });
  }

  const ids = resolveTargetRateIds(req);
  const fields = updatedFields && typeof updatedFields === "object" ? updatedFields : directFields;
  return ids.map((id) => ({ id, fields, effectiveDate }));
};

const BILLING_FIELDS = ["rate", "initialIncrement", "subsequentIncrement"];

// ── Upload ───────────────────────────────────────────────────────────────

exports.uploadRates = async (req, res) => {
  let historyRow = null;
  try {
    const { accountId, trunk, mode = "update", cutoffDate } = req.body;
    const rateType = resolveRateType(req.body.rateType);
    const userId = req.user?.id;

    if (!accountId || !trunk || !rateType) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: "accountId, rateType and trunk are required" });
    }
    if (!rateType) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    if (!["update", "replace"].includes(mode)) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: "mode must be 'update' or 'replace'" });
    }
    if (mode === "replace") {
      if (!cutoffDate) {
        cleanupUpload(req.file);
        return res.status(400).json({ error: "cutoffDate is required when mode is 'replace'" });
      }
      if (Number.isNaN(new Date(cutoffDate).getTime())) {
        cleanupUpload(req.file);
        return res.status(400).json({ error: "cutoffDate is not a valid date" });
      }
    }

    const account = await resolveAccount(accountId);
    if (!account) {
      cleanupUpload(req.file);
      return res.status(404).json({ error: "Account not found" });
    }

    const trunkInfo = resolveAccountTrunk(account, trunk, rateType);
    if (!trunkInfo) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const { service: RateService } = getServiceAndModel(rateType);

    let validRows, parseRowErrors;
    try {
      ({ validRows, rowErrors: parseRowErrors } = CustomerRateParser.parseFile(req.file.path));
    } catch (parseError) {
      cleanupUpload(req.file);
      await RateUploadHistory.create({
        accountId: account.id,
        rateType,
        trunk,
        originalFileName: req.file.originalname,
        storedFilePath: null,
        fileHash: null,
        status: "failed",
        rowErrors: [{ message: parseError.message }],
        uploadedBy: userId,
      });
      const body = { error: parseError.message };
      if (parseError.rowErrors) body.rowErrors = parseError.rowErrors;
      return res.status(parseError.status || 400).json(body);
    }
    if (!validRows || validRows.length === 0) {
      cleanupUpload(req.file);
      await RateUploadHistory.create({
        accountId: account.id,
        rateType,
        trunk,
        originalFileName: req.file.originalname,
        storedFilePath: null,
        fileHash: null,
        status: "failed",
        failedCount: parseRowErrors?.length || 0,
        rowErrors: parseRowErrors || [],
        uploadedBy: userId,
      });
      return res.status(400).json({
        error: "No valid rows found in the uploaded file",
        rowErrors: parseRowErrors || [],
      });
    }

    const results = await RateService.applyUploadedRates({
      account,
      trunk,
      rateData: validRows,
      userId,
      fileReference: req.file.originalname,
      mode,
      cutoffDate: mode === "replace" ? cutoffDate : undefined,
    });

    const { storedFilePath, fileHash, fileSizeBytes } = await persistRateSheet(
      req.file.path,
      path.extname(req.file.originalname),
    );

    const failedCount = parseRowErrors?.length || 0;
    const status = failedCount > 0 ? "partial" : "success";

    await RateUploadHistory.create({
      accountId: account.id,
      rateType,
      trunk,
      originalFileName: req.file.originalname,
      storedFilePath,
      fileHash,
      fileSizeBytes,
      status,
      createdCount: results.created.length,
      unchangedCount: results.unchanged.length,
      failedCount,
      rowErrors: parseRowErrors || [],
      uploadedBy: userId,
    });

    res.json({
      success: true,
      mode,
      rateType,
      createdCount: results.created.length,
      unchangedCount: results.unchanged.length,
      failedCount,
      rowErrors: parseRowErrors || [],
    });
  } catch (error) {
    cleanupUpload(req.file);
    logger.error("Rates upload error:", error);
    res.status(500).json({ error: error.message || "Failed to upload rates" });
  }
};


// ── Create single row ───────────────────────────────────────────────────

exports.createRate = async (req, res) => {
  try {
    const {
      accountId, trunk, destination, areaPrefix, areaName,
      rate, initialIncrement, subsequentIncrement, effectiveDate,
      confirmOverride = false,
    } = req.body;
    const rateType = resolveRateType(req.body.rateType);
    const userId = req.user?.id;

    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    if (!accountId || !trunk || !areaPrefix || !effectiveDate) {
      return res.status(400).json({ error: "accountId, trunk, areaPrefix and effectiveDate are required" });
    }
    if (rate === undefined || rate === null || Number.isNaN(Number(rate))) {
      return res.status(400).json({ error: "A valid rate is required" });
    }

    const account = await resolveAccount(accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const trunkInfo = resolveAccountTrunk(account, trunk, rateType);
    if (!trunkInfo) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const { service: RateService } = getServiceAndModel(rateType);

    const existingRows = await RateService.getRowsForPrefix({
      accountId: account.id,
      trunk,
      areaPrefix,
    });

    if (existingRows.length > 0 && !confirmOverride) {
      const asOf = RateService.todayDateOnly();
      const { activeRow, pendingRows } = RateService.classifyRows(existingRows, asOf);

      return res.status(409).json({
        error: "A rate already exists for this destination.",
        conflict: true,
        current: activeRow || null,
        pendingCount: pendingRows.length,
        message: activeRow
          ? `This destination already has an active rate (${activeRow.rate}, effective ${activeRow.effectiveDate}). Add anyway?`
          : `This destination already has ${pendingRows.length} scheduled rate(s). Add anyway?`,
      });
    }

    const { created, row } = await RateService.applySingleRateChange({
      accountId: account.id,
      trunk,
      destination,
      areaPrefix,
      areaName,
      rate,
      initialIncrement: initialIncrement ?? 1,
      subsequentIncrement: subsequentIncrement ?? 1,
      effectiveDate,
      userId,
      fileReference: null,
    });

    res.json({
      success: true,
      created,
      data: row,
      message: created ? "Rate created" : "Rate matches an existing entry — no changes made",
    });
  } catch (error) {
    logger.error("Create rate error:", error);
    res.status(400).json({ error: error.message || "Failed to create rate" });
  }
};

// ── Fetch — active rates for an account+trunk (one row per areaPrefix) ───

exports.listActiveRates = async (req, res) => {
  try {
    const { accountId, trunk, search, page = 1, limit = 50, view } = req.query;
    const rateType = resolveRateType(req.query.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    if (!accountId || !trunk) {
      return res.status(400).json({ error: "accountId and trunk are required" });
    }
    const account = await resolveAccount(accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const { service: RateService } = getServiceAndModel(rateType);

    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 50;

    const {
      rows,
      total,
      view: resolvedView,
      hasPastBillingCycleChanges,
      hasFutureBillingCycleChanges,
    } = await RateService.getActiveRates({
      accountId: account.id,
      trunk,
      search,
      page: pageNum,
      limit: limitNum,
      view,
    });

    res.json({
      success: true,
      rateType,
      data: rows,
      view: resolvedView,
      hasPastBillingCycleChanges,
      hasFutureBillingCycleChanges,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(Math.ceil(total / limitNum), 1),
      },
    });
  } catch (error) {
    logger.error("List active rates error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve rates" });
  }
};

// ── Export ───────────────────────────────────────────────────────────────

exports.exportRates = async (req, res) => {
  try {
    const XLSX = require("xlsx");
    const { accountId, trunk, search } = req.query;
    const rateType = resolveRateType(req.query.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    if (!accountId || !trunk) {
      return res.status(400).json({ error: "accountId and trunk are required" });
    }
    const account = await resolveAccount(accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const { service: RateService } = getServiceAndModel(rateType);

    const { rows } = await RateService.getActiveRates({
      accountId: account.id,
      trunk,
      search,
    });

    const exportRows = rows.map((r) => ({
      Destination: r.destination,
      "Area Prefix": r.areaPrefix,
      "Area Name": r.areaName,
      Rate: r.rate,
      InitialIncrement: r.initialIncrement,
      SubsequentIncrement: r.subsequentIncrement,
      "Effective Date": r.effectiveDate,
    }));

    const ws = XLSX.utils.json_to_sheet(exportRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Rates");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    const safeName = String(account.accountName || rateType).replace(/[^a-z0-9_-]/gi, "_");
    const dateStr = RateService.todayDateOnly();
    const filename = `${safeName}_${trunk}_${rateType}_rates_${dateStr}.xlsx`;

    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.send(buffer);
  } catch (error) {
    logger.error("Export rates error:", error);
    res.status(500).json({ error: error.message || "Failed to export rates" });
  }
};

// ── Full history ─────────────────────────────────────────────────────────

exports.getHistory = async (req, res) => {
  try {
    const { trunk } = req.query;
    const rateType = resolveRateType(req.query.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    const account = await resolveAccount(req.params.accountId);
    const areaPrefix = req.params.areaPrefix;
    if (!account) return res.status(404).json({ error: "Account not found" });
    if (trunk && !resolveAccountTrunk(account, trunk, rateType)) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const { service: RateService } = getServiceAndModel(rateType);

    const data = await RateService.getHistory({ accountId: account.id, trunk, areaPrefix });
    res.json({ success: true, rateType, data });
  } catch (error) {
    logger.error("Get rate history error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve history" });
  }
};

// ── Pending changes comparison ──────────────────────────────────────────

exports.getChanges = async (req, res) => {
  try {
    const rateType = resolveRateType(req.query.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    const account = await resolveAccount(req.params.accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const trunk = req.params.trunk;
    if (!resolveAccountTrunk(account, trunk, rateType)) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const { service: RateService } = getServiceAndModel(rateType);

    const comparison = await RateService.getRateComparisonView({ accountId: account.id, trunk });

    let increases = 0;
    let decreases = 0;
    let noChange = 0;
    let newDestinations = 0;
    for (const entry of comparison) {
      for (const step of entry.pending) {
        if (step.status === "Pending Increase") increases++;
        else if (step.status === "Pending Decrease") decreases++;
        else if (step.status === "No Change") noChange++;
        else if (step.status === "New") newDestinations++;
      }
    }

    res.json({
      success: true,
      rateType,
      current: {
        accountId: account.id,
        accountName: account.accountName,
        trunk,
        totalRates: comparison.filter((e) => e.current).length,
      },
      comparison,
      summary: {
        increases,
        decreases,
        noChange,
        newDestinations,
        totalPendingChanges: increases + decreases + noChange + newDestinations,
      },
    });
  } catch (error) {
    logger.error("Get rate changes error:", error);
    res.status(500).json({ error: error.message || "Failed to compute rate changes" });
  }
};

// ── Patch (single or batch, explicit row ids — used by individual edit) ──

exports.patchRates = async (req, res) => {
  try {
    const rateType = resolveRateType(req.body.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    const items = resolveBatchItems(req);
    if (items.length === 0) {
      return res.status(400).json({ error: "rates (array), rateIds (array), or :id is required" });
    }
    const { service: RateService, Model: RateModel } = getServiceAndModel(rateType);

    const userId = req.user?.id;
    const updated = [];
    const failedIds = [];
    const failures = [];

    for (const item of items) {
      const { id, fields, effectiveDate } = item;
      try {
        if (!fields || Object.keys(fields).length === 0) {
          throw new Error("No fields provided to update");
        }
        const target = await RateModel.findByPk(id);
        if (!target) {
          failedIds.push(id);
          continue;
        }
        const touchesBilling = BILLING_FIELDS.some((k) => k in fields);
        if (touchesBilling && !effectiveDate) {
          throw new Error("effectiveDate is required when changing rate/increments");
        }

        if (touchesBilling) {
          const { row } = await RateService.applySingleRateChange({
            accountId: target.accountId,
            trunk: target.trunk,
            destination: fields.destination ?? target.destination,
            areaPrefix: target.areaPrefix,
            areaName: fields.areaName ?? target.areaName,
            rate: fields.rate ?? target.rate,
            initialIncrement: fields.initialIncrement ?? target.initialIncrement,
            subsequentIncrement: fields.subsequentIncrement ?? target.subsequentIncrement,
            effectiveDate,
            userId,
            fileReference: null,
          });
          updated.push(row);
        } else if ("areaName" in fields) {
          await RateService.updateAreaName({
            accountId: target.accountId,
            trunk: target.trunk,
            areaPrefix: target.areaPrefix,
            areaName: fields.areaName,
            userId,
          });
          await target.reload();
          updated.push(target);
        } else {
          throw new Error("No recognizable fields to update");
        }
      } catch (innerError) {
        logger.error(`Patch rate row ${id} failed:`, innerError.message);
        failedIds.push(id);
        failures.push({ id, message: innerError.message });
      }
    }

    if (updated.length === 0) {
      return res.status(400).json({ error: "Failed to update rate row(s)", failedIds, failures });
    }

    res.json({
      success: true,
      rateType,
      data: items.length === 1 ? updated[0] : updated,
      updatedCount: updated.length,
      requestedCount: items.length,
      failedIds,
      failures,
      message:
        items.length === 1
          ? "Rate row updated"
          : `${updated.length} of ${items.length} rate row(s) updated`,
    });
  } catch (error) {
    logger.error("Patch rate(s) error:", error);
    res.status(400).json({ error: error.message || "Failed to update rate row(s)" });
  }
};


exports.bulkCommonUpdateRates = async (req, res) => {
  try {
    const rateType = resolveRateType(req.body.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }
    const { fields, effectiveDate, rateIds, selector } = req.body || {};
    if (!fields || typeof fields !== "object" || Object.keys(fields).length === 0) {
      return res.status(400).json({ error: "fields object is required" });
    }
    if (!effectiveDate) {
      return res.status(400).json({ error: "effectiveDate is required" });
    }
    if (!selector && (!Array.isArray(rateIds) || rateIds.length === 0)) {
      return res.status(400).json({ error: "Either rateIds (array) or selector is required" });
    }

    const { service: RateService } = getServiceAndModel(rateType);
    const userId = req.user?.id;

    let accountId, trunk, result;

    if (selector) {
      const account = await resolveAccount(selector.accountId);
      if (!account) return res.status(404).json({ error: "Account not found" });
      const trunkInfo = resolveAccountTrunk(account, selector.trunk, rateType);
      if (!trunkInfo) {
        return res.status(400).json({ error: `Trunk "${selector.trunk}" is not configured for this account` });
      }
      accountId = account.id;
      trunk = selector.trunk;

      result = await RateService.applyCommonRateChangeBySelector({
        accountId,
        trunk,
        search: selector.search,
        view: selector.view,
        excludeIds: selector.excludeIds || [],
        fields,
        effectiveDate,
        userId,
      });
    } else {
      const ids = [...new Set(rateIds)];
      const firstRow = await RateService.Model.findByPk(ids[0]);
      if (!firstRow) return res.status(404).json({ error: "No matching rate rows found" });
      accountId = firstRow.accountId;
      trunk = firstRow.trunk;

      result = await RateService.applyCommonRateChangeByIds({
        accountId,
        trunk,
        ids,
        fields,
        effectiveDate,
        userId,
      });
    }

    if (result.targetedPrefixCount === 0) {
      return res.status(400).json({ error: "No matching destinations to update" });
    }

    res.json({
      success: true,
      rateType,
      updatedCount: result.updated.length,
      unchangedCount: result.unchanged.length,
      targetedPrefixCount: result.targetedPrefixCount,
      message: `${result.updated.length} of ${result.targetedPrefixCount} destination(s) updated`,
    });
  } catch (error) {
    logger.error("Bulk common update error:", error);
    res.status(400).json({ error: error.message || "Failed to bulk update rates" });
  }
};


exports.deleteRates = async (req, res) => {
  try {
    const rateType = resolveRateType(req.body?.rateType || req.query.rateType);
    if (!rateType) {
      return res.status(400).json({ error: "rateType must be 'customer' or 'vendor'" });
    }

    const { service: RateService } = getServiceAndModel(rateType);
    const { mode = "now", cutoffDate, selector } = req.body || {};

    // ══════════════════ ★ NEW: selector-based path (bulk "all matching") ══
    if (selector) {
      const account = await resolveAccount(selector.accountId);
      if (!account) return res.status(404).json({ error: "Account not found" });
      const trunkInfo = resolveAccountTrunk(account, selector.trunk, rateType);
      if (!trunkInfo) {
        return res.status(400).json({ error: `Trunk "${selector.trunk}" is not configured for this account` });
      }

      const { ids } = await RateService.resolveSelectorIds({
        accountId: account.id,
        trunk: selector.trunk,
        search: selector.search,
        view: selector.view,
        excludeIds: selector.excludeIds || [],
      });

      if (ids.length === 0) {
        return res.status(400).json({ error: "No matching rate rows to delete" });
      }

      const scope = scopeFromView(selector.view);

      if (mode === "later") {
        if (!cutoffDate) {
          return res.status(400).json({ error: "cutoffDate is required when mode is 'later'" });
        }
        const result = await RateService.bulkScheduleCutoffForPrefixes({
          accountId: account.id,
          trunk: selector.trunk,
          ids,
          cutoffDate,
        });
        if (result.scheduledCount === 0) {
          return res.status(400).json({ error: "Failed to schedule rate row(s) for deletion" });
        }
        return res.json({
          success: true,
          rateType,
          scope,
          scheduledCount: result.scheduledCount,
          blockedPrefixes: result.blockedPrefixes,
          cutoffDate,
          message: `${result.scheduledCount} destination(s) scheduled for removal on ${cutoffDate}`,
        });
      }

      const result =
        scope === "row"
          ? await RateService.bulkDeleteRows({ ids })
          : await RateService.bulkDeleteAllForPrefixes({ accountId: account.id, trunk: selector.trunk, ids });

      if (!result.deletedCount) {
        return res.status(400).json({
          error:
            result.blockedIds?.length
              ? "Cannot delete the only rate for one or more destinations — add a replacement rate before deleting."
              : "Failed to remove rate row(s)",
          blockedIds: result.blockedIds || [],
        });
      }

      return res.json({
        success: true,
        rateType,
        scope,
        deletedCount: result.deletedCount,
        blockedIds: result.blockedIds || [],
        message:
          scope === "all"
            ? `${result.deletedCount} row(s) removed across matching destination(s) (past & upcoming included)`
            : `${result.deletedCount} rate row(s) removed`,
      });
    }

    // ══════════════════ existing explicit-id path (single row / page-selected) ══
    const ids = resolveTargetRateIds(req);
    if (ids.length === 0) {
      return res.status(400).json({ error: "rateIds (array), selector, or :id is required" });
    }

    const { scope = "row" } = req.body || {};
    if (!["row", "all"].includes(scope)) {
      return res.status(400).json({ error: "scope must be 'row' or 'all'" });
    }

    if (mode === "later") {
      if (!cutoffDate) {
        return res.status(400).json({ error: "cutoffDate is required when mode is 'later'" });
      }

      const scheduled = [];
      const failedIds = [];
      const failures = [];

      for (const id of ids) {
        try {
          const row = await RateService.scheduleCutoffAllForRow({ rateRowId: id, cutoffDate });
          if (row) scheduled.push(row);
          else failedIds.push(id);
        } catch (error) {
          failedIds.push(id);
          failures.push({ id, message: error.message });
        }
      }

      if (scheduled.length === 0) {
        return res.status(400).json({
          error: "Failed to schedule rate row(s) for deletion",
          failedIds,
          failures,
        });
      }

      return res.json({
        success: true,
        rateType,
        data: ids.length === 1 ? scheduled[0] : scheduled,
        scheduledCount: scheduled.length,
        requestedCount: ids.length,
        cutoffDate,
        failedIds,
        failures,
        message:
          ids.length === 1
            ? `Rate scheduled for removal on ${cutoffDate} (past & upcoming rates cleared)`
            : `${scheduled.length} of ${ids.length} rate(s) scheduled for removal on ${cutoffDate}`,
      });
    }

    const deleted = [];
    const failedIds = [];
    const failures = [];

    const deleteFn =
      scope === "all"
        ? (id) => RateService.deleteAllForRow({ rateRowId: id })
        : (id) => RateService.deleteRate({ rateRowId: id });

    for (const id of ids) {
      try {
        const row = await deleteFn(id);
        if (row) deleted.push(row);
        else failedIds.push(id);
      } catch (error) {
        failedIds.push(id);
        failures.push({ id, message: error.message });
      }
    }

    if (deleted.length === 0) {
      return res.status(400).json({ error: "Failed to remove rate row(s)", failedIds, failures });
    }

    res.json({
      success: true,
      rateType,
      data: ids.length === 1 ? deleted[0] : deleted,
      deletedCount: deleted.length,
      requestedCount: ids.length,
      scope,
      failedIds,
      failures,
      message:
        scope === "all"
          ? `${deleted.length} of ${ids.length} destination(s) fully removed (past & upcoming included)`
          : ids.length === 1
            ? "Rate row removed"
            : `${deleted.length} of ${ids.length} rate row(s) removed`,
    });
  } catch (error) {
    logger.error("Delete rate(s) error:", error);
    res.status(400).json({ error: error.message || "Failed to remove rate row(s)" });
  }
};

// ── Email — customer-only. Vendor rates come FROM the vendor, so there's
// nothing to email them back. ────────────────────────────────────────────

exports.sendRatesEmail = async (req, res) => {
  try {
    const rateType = resolveRateType(req.query.rateType || req.body?.rateType);
    if (rateType === "vendor") {
      return res.status(400).json({
        error: "Emailing rate changes to a vendor isn't supported — the vendor is the source of these rates.",
      });
    }

    const account = await resolveAccount(req.params.accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const trunk = req.params.trunk;
    const trunkInfo = resolveAccountTrunk(account, trunk, "customer");
    if (!trunkInfo) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }
    const { recipients, cc, billingExceptions } = req.body || {};
    const extraRecipients = Array.isArray(recipients) ? recipients : [];
    const ccList = Array.isArray(cc) ? cc : [];

    let ownerEmail = null;
    if (account.accountOwner) {
      const owner = await User.findByPk(account.accountOwner);
      ownerEmail = owner?.email || null;
    }

    const comparison = await customerRateService.getRateComparisonView({ accountId: account.id, trunk });
    const info = await CustomerRateEmailService.sendRatesChangeEmail({
      account, trunk, trunkInfo, comparison, extraRecipients, cc: ccList, ownerEmail,
      billingExceptions,   // ★ modal se aaya hua edited array (ya undefined)
    });

    res.json({
      success: true,
      message: "Rates update email sent",
      info: { messageId: Array.isArray(info) ? info.map((i) => i.messageId) : info?.messageId },
    });
  } catch (error) {
    logger.error("Send rates email error:", error);
    res.status(500).json({ error: error.message || "Failed to send rates email" });
  }
};

// ★ NEW — modal ke default-fill ke liye default list ka endpoint
exports.getDefaultBillingExceptions = async (_req, res) => {
  try {
    res.json({ success: true, data: CustomerRateEmailService.getDefaultBillingExceptions() });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// ── Upload history / file download — already rateType-aware via the
// RateUploadHistory table (single table, filtered by rateType column) ────

exports.getUploadHistory = async (req, res) => {
  try {
    const {
      accountId, rateType, trunk, uploadedBy, status,
      startDate, endDate, page = 1, limit = 25,
    } = req.query;

    const where = {};
    if (accountId) where.accountId = accountId;
    if (rateType) where.rateType = rateType;
    if (trunk) where.trunk = trunk;
    if (uploadedBy) where.uploadedBy = uploadedBy;
    if (status) where.status = status;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt[Op.gte] = new Date(`${startDate}T00:00:00`);
      if (endDate) where.createdAt[Op.lte] = new Date(`${endDate}T23:59:59.999`);
    }

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const { count, rows } = await RateUploadHistory.findAndCountAll({
      where,
      order: [["createdAt", "DESC"]],
      limit: parseInt(limit, 10),
      offset,
    });

    const accountIds = [...new Set(rows.map((r) => r.accountId))];
    const userIds = [...new Set(rows.map((r) => r.uploadedBy).filter(Boolean))];
    const [accountsList, usersList] = await Promise.all([
      Account.findAll({ where: { id: accountIds }, attributes: ["id", "accountName"] }),
      User.findAll({ where: { id: userIds }, attributes: ["id", "first_name", "last_name"] }),
    ]);
    const accountMap = new Map(accountsList.map((a) => [a.id, a.accountName]));
    const userMap = new Map(usersList.map((u) => [u.id, `${u.first_name} ${u.last_name}`.trim()]));

    const data = rows.map((r) => ({
      ...r.get({ plain: true }),
      accountName: accountMap.get(r.accountId) || null,
      uploadedByName: userMap.get(r.uploadedBy) || null,
    }));

    res.json({
      success: true,
      data,
      pagination: {
        total: count,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        totalPages: Math.ceil(count / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    logger.error("Get rate upload history error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve upload history" });
  }
};

exports.downloadUploadedRateSheet = async (req, res) => {
  try {
    const record = await RateUploadHistory.findByPk(req.params.id);
    if (!record) return res.status(404).json({ error: "Upload record not found" });

    if (record.fileDeleted || !record.storedFilePath || !fs.existsSync(record.storedFilePath)) {
      return res.status(404).json({
        error: "File is no longer available — it may have been cleared by the retention policy",
      });
    }

    res.download(record.storedFilePath, record.originalFileName);
  } catch (error) {
    logger.error("Download rate upload file error:", error);
    res.status(500).json({ error: error.message || "Failed to download file" });
  }
};

exports.downloadSampleSheet = async (req, res) => {
  try {
    const XLSX = require("xlsx");

    const sampleRows = [
      {
        "Area Prefix": "1",
        "Area Name": "USA/Canada",
        "Rate": 0.009,
        "Effective Date": "2026-01-01",
      },
      {
        "Area Prefix": "44",
        "Area Name": "United Kingdom",
        "Rate": 0.012,
        "Effective Date": "2026-01-01",
      },
      {
        "Area Prefix": "91",
        "Area Name": "India",
        "Rate": 0.018,
        "Effective Date": "2026-01-01",
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleRows);
    ws["!cols"] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 12 },
      { wch: 16 },
    ];

    const notesRows = [
      { Column: "Area Prefix", Required: "Yes", Notes: "Numeric dialing prefix, e.g. 1, 44, 91" },
      { Column: "Area Name", Required: "No", Notes: "Free text label — falls back to the matched country name if left blank" },
      { Column: "Rate", Required: "Yes", Notes: "Per-minute rate, numeric (e.g. 0.0090)" },
      { Column: "Effective Date", Required: "Yes", Notes: "YYYY-MM-DD, DD-MM-YYYY, or an Excel date cell" },
    ];
    const notesWs = XLSX.utils.json_to_sheet(notesRows);
    notesWs["!cols"] = [{ wch: 16 }, { wch: 10 }, { wch: 60 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sample Rates");
    XLSX.utils.book_append_sheet(wb, notesWs, "Column Notes");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    res.setHeader("Content-Disposition", 'attachment; filename="rate_upload_sample.xlsx"');
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.send(buffer);
  } catch (error) {
    logger.error("Download sample sheet error:", error);
    res.status(500).json({ error: error.message || "Failed to generate sample sheet" });
  }
};