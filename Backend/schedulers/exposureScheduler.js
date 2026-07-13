"use strict";

const { cdrAggregationQueue, nightlySnapshotQueue } = require("../queues/exposureQueues");
const logger = require("../utils/logger");

/**
 * scheduleExposureJobs()
 *
 * Call this ONCE on app startup — same place you start your other workers.
 * Uses stable jobIds so restarting the app never creates duplicate schedules.
 */
async function scheduleExposureJobs() {
  // CDR aggregation every 5 minutes
  await cdrAggregationQueue.add(
    "aggregate-cdrs",
    {},
    {
      repeat: { pattern: "*/5 * * * *", tz: "UTC" },
      jobId:  "cdr-aggregation-recurring", // stable ID prevents duplicates on restart
    }
  );

  // Nightly snapshot at 00:05 UTC (5 min after midnight lets late CDR runs finish)
  await nightlySnapshotQueue.add(
    "nightly-snapshot",
    {},
    {
      repeat: { pattern: "30 0 * * *", tz: "UTC" },
      jobId:  "nightly-snapshot-recurring",
    }
  );

  logger.info("[ExposureScheduler] CDR aggregation scheduled: every 5 min");
  logger.info("[ExposureScheduler] Nightly snapshot scheduled: 00:30 UTC daily");
}

module.exports = { scheduleExposureJobs };