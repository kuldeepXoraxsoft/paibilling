"use strict";

const fs = require("fs");
const Account = require("../models/Account");
const User = require("../models/User");
const CustomerRate = require("../models/CustomerRate");
const CustomerRateVersion = require("../models/CustomerRateVersion");
const logger = require("../utils/logger");

const CustomerRateParser = require("../services/CustomerRateParser");
const CustomerRateDiffService = require("../services/CustomerRateDiffService");
const CustomerRateVersionService = require("../services/CustomerRateVersionService");
const CustomerRateEmailService = require("../services/CustomerRateEmailService");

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

const resolveAccountTrunk = (account, trunkPrefix) => {
  const trunks = Array.isArray(account?.customerTrunks) ? account.customerTrunks : [];
  return trunks.find((t) => t && t.prefix === trunkPrefix) || null;
};

// ── Upload (creates a new version — the only path that does) ────────────

exports.uploadRates = async (req, res) => {
  try {

    // request body params read
    const { accountId, trunk, effectiveDate } = req.body;
    const userId = req.user?.id;
    const shouldNotify = ["true", true, "1", 1].includes(req.body.sendEmail);

    // data validations
    if (!accountId || !trunk) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: "accountId and trunk are required" });
    }

    const account = await resolveAccount(accountId);
    if (!account) {
      cleanupUpload(req.file);
      return res.status(404).json({ error: "Account not found" });
    }

    const trunkInfo = resolveAccountTrunk(account, trunk);
    if (!trunkInfo) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    let rateData;
    try {
      rateData = CustomerRateParser.parseFile(req.file.path);
    } catch (parseError) {
      cleanupUpload(req.file);
      return res.status(400).json({ error: parseError.message });
    }

    const { customerRate, changeTracking, previousRate } =
      await CustomerRateVersionService.createVersionFromUpload({
        account,
        trunk,
        rateData,
        userId,
        fileReference: req.file.originalname,
        effectiveDate,
      });

    cleanupUpload(req.file);

    let emailSent = false;
    if (shouldNotify) {
      try {
        await CustomerRateEmailService.sendRatesChangeEmail({
          account, trunk, trunkInfo, currentRate: customerRate, previousRate,
        });
        emailSent = true;
      } catch (emailError) {
        logger.error("Customer rates email notification error:", emailError);
      }
    }

    res.json({
      success: true,
      data: customerRate,
      changeTracking: changeTracking.summary,
      emailSent,
    });
  } catch (error) {
    cleanupUpload(req.file);
    logger.error("Customer rates upload error:", error);
    res.status(500).json({ error: error.message || "Failed to upload customer rates" });
  }
};

// ── List / read ───────────────────────────────────────────────────────────

exports.listRates = async (req, res) => {
  try {
    const { accountId, trunk, isActive = true } = req.query;
    const where = {};

    if (accountId) {
      const account = await resolveAccount(accountId);
      where.accountId = account ? account.id : accountId;
    }
    if (trunk) where.trunk = trunk;
    if (isActive !== undefined) where.isActive = isActive === "true" || isActive === true;

   const rates = await CustomerRateVersion.findAll({
      where,
      include:[
          {
              model:CustomerRate,
              as:"rates"
          }
      ],
      order:[["uploadedAt","DESC"]]
  });

    res.json({ success: true, data: rates });
  } catch (error) {
    logger.error("Get customer rates error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve customer rates" });
  }
};

exports.getRateById = async (req, res) => {
  try {
    const rate = await CustomerRateVersion.findByPk(req.params.id,{
        include:[
            {
                model:CustomerRate,
                as:"rates"
            }
        ]
    });
    if (!rate) return res.status(404).json({ error: "Customer rate not found" });
    res.json({ success: true, data: rate });
  } catch (error) {
    logger.error("Get customer rate error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve customer rate" });
  }
};

// ── PUT /:id — smart-dispatch: bulk-apply-from-upload (backward
// compatible with the frontend's "review changes then apply" modal, which
// still creates a version since it's Excel-origin) vs metadata-only update
// (no version) when no rateData array is present in the body. ──────────

exports.updateRates = async (req, res) => {
  try {
    const { rateData, action, ...metadataFields } = req.body;

    if (Array.isArray(rateData)) {
      const updated = await CustomerRateVersionService.applyBulkChanges({
        existingVersionId:req.params.id,
        incomingRateData: rateData,
        action,
        userId: req.user?.id,
      });
      if (!updated) return res.status(404).json({ error: "Customer rate not found" });
      return res.json({
        success: true,
        data: updated,
        message: `Rates updated with action: ${action || "replace-all"}`,
      });
    }

    // Metadata-only path — no version created.
    const allowedMetadataKeys = ["fileReference", "effectiveDate"];
    const updates = Object.fromEntries(
      Object.entries(metadataFields).filter(([k]) => allowedMetadataKeys.includes(k)),
    );
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No valid fields to update" });
    }

    const version=await CustomerRateVersion.findByPk(req.params.id);
    if (!version) return res.status(404).json({ error: "Customer rate not found" });

    await version.update(updates);
    res.json({ success: true, data: version, message: "Metadata updated" });
  } catch (error) {
    logger.error("Update customer rate error:", error);
    res.status(500).json({ error: error.message || "Failed to update customer rate" });
  }
};

// ── PATCH /:id/rate — single-destination manual edit, NEVER creates a
// new version (targeted jsonb_set inside CustomerRateVersionService). ───

exports.patchSingleRate = async (req, res) => {
  try {
    const updatedFields=req.body;
    const updated = await CustomerRateVersionService.patchSingleRate({
        rateRowId:req.params.id,
        updatedFields
    })

    if (!updated) return res.status(404).json({ error: "Customer rate not found" });
    res.json({ success: true, data: updated, message: "Rate row updated" });
  } catch (error) {
    logger.error("Patch single rate error:", error);
    res.status(400).json({ error: error.message || "Failed to update rate row" });
  }
};

exports.deleteSingleRate = async (req, res) => {
  try {
    
    const updated = await CustomerRateVersionService.deleteSingleRate({
        rateRowId:req.params.id
    })

    if (!updated) return res.status(404).json({ error: "Customer rate not found" });
    res.json({ success: true, data: updated, message: "Rate row removed" });
  } catch (error) {
    logger.error("Delete single rate error:", error);
    res.status(400).json({ error: error.message || "Failed to remove rate row" });
  }
};

exports.revertRate = async (req, res) => {
  try {
    const version=await CustomerRateVersion.findByPk(req.params.id);

    if(!version)
        return res.status(404).json({error:"Version not found"});

    await CustomerRateVersionService.revertVersion(version.id);

    res.json({
        success:true,
        message:"Version reverted"
    });
  } catch (error) {
    logger.error("Revert customer rate error:", error);
    res.status(500).json({ error: error.message || "Failed to revert customer rate" });
  }
};

exports.deleteRate = async (req, res) => {
  try {
    const rate = await CustomerRateVersion.findByPk(req.params.id);
    if (!rate) return res.status(404).json({ error: "Customer rate not found" });
    await rate.destroy();
    res.json({ success: true, message: "Customer rate deleted" });
  } catch (error) {
    logger.error("Delete customer rate error:", error);
    res.status(500).json({ error: error.message || "Failed to delete customer rate" });
  }
};

exports.getHistory = async (req, res) => {
  try {
    const { trunk } = req.query;
    const account = await resolveAccount(req.params.accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });
    if (trunk && !resolveAccountTrunk(account, trunk)) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const where = { accountId: account.id };
    if (trunk) where.trunk = trunk;

    const versions = await CustomerRateVersion.findAll({
      where,
      include: [
        { model: User, as: "uploader", attributes: ["id", "email", "first_name", "last_name"] },
      ],
      order: [["uploadedAt", "DESC"]],
    });

    const versionsWithCount = await Promise.all(
      versions.map(async (v) => {
        const rateCount = await CustomerRate.count({ where: { versionId: v.id } });
        return { ...v.get({ plain: true }), rateCount };
      })
    );

    res.json({ success: true, data: versionsWithCount });
  } catch (error) {
    logger.error("Get customer rate history error:", error);
    res.status(500).json({ error: error.message || "Failed to retrieve history" });
  }
};

// ── getChanges — returns ONLY the diff (summary + changes[]), no full
// previous/current datasets, per spec Part 4. ────────────────────────────

exports.getChanges = async (req, res) => {
  try {
    const account = await resolveAccount(req.params.accountId);

    if (!account) {
      return res.status(404).json({
        error: "Account not found",
      });
    }

    const trunk = req.params.trunk;

    if (!resolveAccountTrunk(account, trunk)) {
      return res.status(400).json({
        error: `Trunk "${trunk}" is not configured for this account`,
      });
    }

    const { currentRate, previousRate } =
      await CustomerRateVersionService.getKeptVersions(
        account.id,
        trunk
      );

    if (!currentRate) {
      return res.status(404).json({
        error: "No rates found for this account/trunk",
      });
    }

    const previousRows = previousRate
      ? previousRate.rates.map((r) => r.get({ plain: true }))
      : [];

    const currentRows = currentRate.rates.map((r) =>
      r.get({ plain: true })
    );

    const diff = CustomerRateDiffService.compare(previousRows, currentRows);
    const added = diff.changes.filter(e => e.status === "added");
    const updated = diff.changes.filter(e => e.status === "changed");
    const removed = diff.changes.filter(e => e.status === "removed");

    return res.json({
      success: true,

      current: {
        id: currentRate.id,
        accountName: account.accountName,
        uploadedAt: currentRate.uploadedAt,
        uploadedBy: currentRate.uploader,
        effectiveDate: currentRate.effectiveDate,
        fileReference: currentRate.fileReference,
        trunk: currentRate.trunk,
        accountId: currentRate.accountId,
        totalRates: currentRows.length,
      },

      previous: previousRate
        ? {
            id: previousRate.id,
            accountName: account.accountName,
            uploadedAt: previousRate.uploadedAt,
            uploadedBy: previousRate.uploader,
            effectiveDate: previousRate.effectiveDate,
            fileReference: previousRate.fileReference,
            trunk: previousRate.trunk,
            accountId: previousRate.accountId,
            totalRates: previousRows.length,
          }
        : null,

      changeTracking: { added, updated, removed },

      summary: { added: added.length, updated: updated.length, removed: removed.length,
             totalChanges: diff.changes.length },
    });
  } catch (error) {
    logger.error("Get customer rate changes error:", error);

    return res.status(500).json({
      error: error.message || "Failed to compute rate changes",
    });
  }
};

exports.sendRatesEmail = async (req, res) => {
  try {
    const account = await resolveAccount(req.params.accountId);
    if (!account) return res.status(404).json({ error: "Account not found" });

    const trunk = req.params.trunk;
    const trunkInfo = resolveAccountTrunk(account, trunk);
    if (!trunkInfo) {
      return res.status(400).json({ error: `Trunk "${trunk}" is not configured for this account` });
    }

    const { currentRate, previousRate } = await CustomerRateVersionService.getKeptVersions(account.id, trunk);
    if (!currentRate) return res.status(404).json({ error: "No rates found for this account/trunk" });

    const info = await CustomerRateEmailService.sendRatesChangeEmail({
      account, trunk, trunkInfo, currentRate, previousRate,
    });

    res.json({
      success: true,
      message: "Rates update email sent",
      info: { messageId: Array.isArray(info) ? info.map((i) => i.messageId) : info?.messageId },
    });
  } catch (error) {
    logger.error("Send customer rates email error:", error);
    res.status(500).json({ error: error.message || "Failed to send rates email" });
  }
};