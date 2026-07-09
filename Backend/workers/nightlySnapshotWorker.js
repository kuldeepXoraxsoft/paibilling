"use strict";

const { Worker }     = require("bullmq");
const connection     = require("../redis/connection");
const sequelize      = require("../config/db");
const { QueryTypes } = require("sequelize");
const logger         = require("../utils/logger");

// ─────────────────────────────────────────────────────────────────────────────
// Snapshot Logic
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {string|null} forcedDate - optional 'YYYY-MM-DD' override, passed by
 *   the scheduler when it knows exactly which day this run is for. If not
 *   provided, falls back to "yesterday in UTC" relative to actual run time —
 *   NOTE: if the job is delayed past midnight UTC, this fallback can skip or
 *   duplicate a day. Prefer passing forcedDate from the scheduler/cron config.
 */
async function runSnapshot(forcedDate = null) {
  let snapshotDate = forcedDate;

  if (!snapshotDate) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    snapshotDate = d.toISOString().split("T")[0];
  }

  // Single INSERT ... SELECT — copies all accounts in one statement.
  // ON CONFLICT DO UPDATE makes this fully idempotent (safe to re-run).
  //
  // type: RAW (not INSERT) — this is a bulk insert-select with
  // ON CONFLICT DO UPDATE, not a single-row insert. Sequelize's INSERT
  // query type assumes a single-row RETURNING-id shape and can mis-parse
  // or throw on multi-row upserts.
  const [, metadata] = await sequelize.query(
    `INSERT INTO account_exposure_snapshot
       ("accountId", "snapshotDate",
        "arExposure", "apExposure",
        "unbilledCustomerUsage", "unbilledVendorUsage",
        "createdAt", "updatedAt")
     SELECT
       "accountId",
       :snapshotDate::DATE,
       "arExposure",
       "apExposure",
       "unbilledCustomerUsage",
       "unbilledVendorUsage",
       NOW(),
       NOW()
     FROM account_exposure
     ON CONFLICT ("accountId", "snapshotDate") DO UPDATE SET
       "arExposure"            = EXCLUDED."arExposure",
       "apExposure"            = EXCLUDED."apExposure",
       "unbilledCustomerUsage" = EXCLUDED."unbilledCustomerUsage",
       "unbilledVendorUsage"   = EXCLUDED."unbilledVendorUsage",
       "updatedAt"             = NOW()`,
    { replacements: { snapshotDate }, type: QueryTypes.RAW },
  );

  // metadata.rowCount is populated for pg driver on non-SELECT statements.
  const rowCount = metadata?.rowCount ?? null;

  return { snapshotDate, rowCount };
}

// ─────────────────────────────────────────────────────────────────────────────
// BullMQ Worker
// ─────────────────────────────────────────────────────────────────────────────

const worker = new Worker(
  "exposure-nightly-snapshot",
  async (job) => {
    logger.debug("[NightlySnapshotWorker] Job started", { jobId: job.id });

    // Scheduler can pass an explicit date (job.data.snapshotDate) for the
    // day this run represents — guards against BullMQ retry/delay drift.
    const forcedDate = job.data?.snapshotDate || null;

    const result = await runSnapshot(forcedDate);

    logger.debug("[NightlySnapshotWorker] Snapshot complete", {
      jobId:        job.id,
      snapshotDate: result.snapshotDate,
      rowCount:     result.rowCount,
    });

    return result;
  },
  {
    connection,
    concurrency: 1,
  },
);

worker.on("completed", (job, result) => {
  logger.info("[NightlySnapshotWorker] Completed", {
    jobId:        job.id,
    snapshotDate: result?.snapshotDate,
    rowCount:     result?.rowCount,
  });
});

worker.on("failed", (job, err) => {
  logger.error("[NightlySnapshotWorker] Job failed", {
    jobId: job?.id,
    error: err.message,
    stack: err.stack,
  });
});

worker.on("error", (err) => {
  logger.error("[NightlySnapshotWorker] Worker error", {
    error: err.message,
    stack: err.stack,
  });
});

logger.info("[NightlySnapshotWorker] Running — concurrency 1");

module.exports = worker;