"use strict";
const { Op } = require("sequelize");
const CustomerRateVersion = require("../models/CustomerRateVersion");
const CustomerRate = require("../models/CustomerRate");
const User = require("../models/User");
const sequelize = require("../models/db");
const DiffService = require("./CustomerRateDiffService");

const MAX_KEPT_VERSIONS = 3;

class CustomerRateVersionService {
  static async deactivateActive({ accountId, trunk, transaction }) {
    return CustomerRateVersion.update(
      { isActive: false },
      { where: { accountId, trunk, isActive: true }, transaction },
    );
  }

  static async prune({ accountId, trunk, transaction }) {
    const versions = await CustomerRateVersion.findAll({
      where: { accountId, trunk }, order: [["uploadedAt", "DESC"]], transaction,
    });
    const toRemove = versions.slice(MAX_KEPT_VERSIONS);
    if (toRemove.length) {
      await CustomerRateVersion.destroy({ where: { id: { [Op.in]: toRemove.map((v) => v.id) } }, transaction });
    }
  }

  static async getKeptVersions(accountId, trunk) {
    const versions = await CustomerRateVersion.findAll({
      where: { accountId, trunk }, order: [["updatedAt", "DESC"]], limit: MAX_KEPT_VERSIONS,
      include: [
        { model: CustomerRate, as: "rates" },
        { model: User, as: "uploader", attributes: ["id", "email", "first_name", "last_name"] },
      ],
    });
    const [currentRate = null, previousRate = null] = versions;
    return { currentRate, previousRate };
  }

  // in CustomerRateVersionService
  static async revertVersion(versionId) {
    return sequelize.transaction(async (transaction) => {
      const version = await CustomerRateVersion.findByPk(versionId, { transaction });
      if (!version) return null;
      if (version.isActive) return version; // already active, kuch karne ki zarurat nahi

      await this.deactivateActive({
        accountId: version.accountId,
        trunk: version.trunk,
        transaction,
      });
      await version.update({ isActive: true }, { transaction });
      return version;
    });
  }

  /** Excel upload — only path that creates a new version. */
  static async createVersionFromUpload({ account, trunk, rateData, userId, fileReference, effectiveDate }) {
      console.log("ACCOUNT =>", account);
      console.log("ACCOUNT ID =>", account?.id);
      console.log("TRUNK =>", trunk);
    const enriched = await DiffService.enrich(rateData);

    return sequelize.transaction(async (transaction) => {
      const previousActive = await CustomerRateVersion.findOne({
        where: { accountId: account.id, trunk, isActive: true },
        include: [{ model: CustomerRate, as: "rates" }],
        transaction,
      });

      const diff = DiffService.compare(previousActive ? previousActive.rates : [], enriched);

      await this.deactivateActive({ accountId: account.id, trunk, transaction });
      
     console.log({
    accountId: account.id,
    trunk,
    uploadedBy: userId,
    fileReference,
});

      const version = await CustomerRateVersion.create({
        accountId: account.id, trunk, uploadedBy: userId, fileReference,
        isActive: true, effectiveDate: this._resolveEffectiveDate(effectiveDate),
      }, { transaction });

      await CustomerRate.bulkCreate(
        enriched.map((r) => ({ ...r, versionId: version.id })),
        { transaction },
      );

      await this.prune({ accountId: account.id, trunk, transaction });

      const createdWithRates = await CustomerRateVersion.findByPk(version.id, {
        include: [{ model: CustomerRate, as: "rates" }], transaction,
      });
      return { customerRate: createdWithRates, changeTracking: diff, previousRate: previousActive };
    });
  }

  /** Bulk apply from preview modal — Excel-origin, creates a new version. */
  static async applyBulkChanges({ existingVersionId, incomingRateData, action, userId }) {
    const enriched = await DiffService.enrich(incomingRateData);

    return sequelize.transaction(async (transaction) => {
      const existingVersion = await CustomerRateVersion.findByPk(existingVersionId, {
        include: [{ model: CustomerRate, as: "rates" }], transaction,
      });
      if (!existingVersion) return null;

      const oldRows = existingVersion.rates.map((r) => r.get({ plain: true }));
      const key = (r) => `${r.areaPrefix}||${r.areaName}`;
      let newRows;

      if (action === "update-changed") {
        const incomingByKey = new Map(enriched.map((r) => [key(r), r]));
        newRows = oldRows.map((old) => incomingByKey.get(key(old)) || old);
        const existingKeys = new Set(oldRows.map(key));
        for (const r of enriched) if (!existingKeys.has(key(r))) newRows.push(r);
      } else {
        newRows = enriched;
      }

      await this.deactivateActive({ accountId: existingVersion.accountId, trunk: existingVersion.trunk, transaction });

      const newVersion = await CustomerRateVersion.create({
        accountId: existingVersion.accountId, trunk: existingVersion.trunk,
        uploadedBy: userId, fileReference: existingVersion.fileReference,
        isActive: true, effectiveDate: existingVersion.effectiveDate,
      }, { transaction });

      // ── FIX: strip stale identity fields so every row gets a FRESH id
      // under the new version — otherwise "unchanged" old rows carry their
      // old primary key into bulkCreate and collide with the existing DB row.
      const sanitizedRows = newRows.map(({ id, versionId, createdAt, updatedAt, ...rest }) => ({
        ...rest,
        versionId: newVersion.id,
      }));

      await CustomerRate.bulkCreate(sanitizedRows, { transaction });

      await this.prune({ accountId: existingVersion.accountId, trunk: existingVersion.trunk, transaction });

      return CustomerRateVersion.findByPk(newVersion.id, {
        include: [{ model: CustomerRate, as: "rates" }], transaction,
      });
    });
  }

  /** Manual single-row edit — direct UPDATE on the CustomerRate row, NO new version. */
  static async patchSingleRate({ rateRowId, updatedFields }) {
    const row = await CustomerRate.findByPk(rateRowId);
    if (!row) return null;

    const allowedFields = ["areaName", "areaPrefix", "rate", "initialIncrement", "subsequentIncrement"];
    const updates = {};
    for (const key of allowedFields) {
      if (updatedFields[key] !== undefined) updates[key] = updatedFields[key];
    }

    await row.update(updates);
    return row;
  }

  static async deleteSingleRate({ rateRowId }) {
    const row = await CustomerRate.findByPk(rateRowId);
    if (!row) return null;
    await row.destroy();
    return true;
  }

  static _resolveEffectiveDate(effectiveDate) {
    if (!effectiveDate) return new Date();
    const numeric = Number(effectiveDate);
    const parsed = !Number.isNaN(numeric) ? new Date(numeric) : new Date(effectiveDate);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }
}
module.exports = CustomerRateVersionService;