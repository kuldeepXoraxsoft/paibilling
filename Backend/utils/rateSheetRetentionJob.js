"use strict";

const { Op } = require("sequelize");
const RateUploadHistory = require("../models/RateUploadHistory");
const { deleteIfOrphaned } = require("../utils/rateSheetStorage");
const logger = require("../utils/logger");

const RETENTION_DAYS = parseInt(process.env.RATE_SHEET_RETENTION_DAYS || "180", 10);

/**
 * Deletes on-disk rate sheet files older than the retention window.
 * The RateUploadHistory row itself is NEVER deleted — only the file bytes.
 * This preserves the audit trail (who uploaded what, when, outcome)
 * indefinitely while bounding disk usage.
 *
 * Wire this into your existing BullMQ repeatable-job setup, e.g.:
 *   rateSheetCleanupQueue.add('cleanup', {}, { repeat: { cron: '0 3 * * 0' } }); // weekly, 3am Sunday
 */
async function cleanupOldRateSheets() {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const candidates = await RateUploadHistory.findAll({
    where: {
      createdAt: { [Op.lt]: cutoff },
      fileDeleted: false,
      storedFilePath: { [Op.ne]: null },
    },
  });

  let deletedCount = 0;
  let skippedCount = 0;

  for (const record of candidates) {
    try {
      const wasDeleted = await deleteIfOrphaned(
        RateUploadHistory,
        record.fileHash,
        record.storedFilePath,
      );
      if (wasDeleted) {
        await record.update({ fileDeleted: true });
        deletedCount += 1;
      } else {
        // Same fileHash still referenced by a newer (not-yet-eligible) row —
        // leave the file in place, just don't mark this row as deleted yet.
        skippedCount += 1;
      }
    } catch (error) {
      logger.error(`Rate sheet cleanup failed for history row ${record.id}:`, error.message);
    }
  }

  logger.info(
    `Rate sheet retention cleanup: ${deletedCount} file(s) deleted, ${skippedCount} skipped (still referenced), cutoff=${cutoff.toISOString()}`,
  );

  return { deletedCount, skippedCount };
}

module.exports = { cleanupOldRateSheets, RETENTION_DAYS };