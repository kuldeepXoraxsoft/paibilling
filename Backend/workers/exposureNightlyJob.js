'use strict';

const { QueryTypes } = require('sequelize');
const sequelize = require('../config/db');

/**
 * NightlySnapshotJob
 *
 * Runs at 00:05 UTC daily via BullMQ scheduler.
 * Copies every account's current exposure into account_exposure_snapshot.
 *
 * Uses INSERT ... ON CONFLICT DO UPDATE so re-running for the same date
 * is fully idempotent (safe to retry or run manually).
 *
 * The 5-minute delay after midnight lets any late CDR aggregation runs
 * (which run every 5 min) finish before the snapshot is taken.
 */
class NightlySnapshotJob {
  async run() {
    const start        = Date.now();
    const snapshotDate = this._yesterday();

    console.log(`[NightlySnapshotJob] Taking snapshot for ${snapshotDate}`);

    await sequelize.query(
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
      { replacements: { snapshotDate }, type: QueryTypes.INSERT }
    );

    const durationMs = Date.now() - start;
    console.log(`[NightlySnapshotJob] Snapshot for ${snapshotDate} done in ${durationMs}ms`);
    return { snapshotDate, durationMs };
  }

  /** Returns yesterday's date as YYYY-MM-DD (UTC). */
  _yesterday() {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().split('T')[0];
  }
}

module.exports = NightlySnapshotJob;