"use strict";

const { Worker } = require("bullmq");
const connection = require("../redis/connection");
const { cleanupOldRateSheets } = require("../utils/rateSheetRetentionJob");
const logger = require("../utils/logger");

const worker = new Worker(
  "rate-sheet-cleanup",
  async (job) => {
    logger.debug("Processing rate sheet cleanup job", { jobId: job.id });
    return cleanupOldRateSheets();
  },
  {
    connection,
    concurrency: 1,
  },
);

worker.on("completed", (job, result) => {
  logger.info("Rate sheet cleanup job completed", {
    jobId: job.id,
    deletedCount: result.deletedCount,
    skippedCount: result.skippedCount,
  });
});

worker.on("failed", (job, err) => {
  logger.error("Rate sheet cleanup job failed", {
    jobId: job?.id,
    error: err.message,
    stack: err.stack,
  });
});

worker.on("error", (err) => {
  logger.error("Worker error", {
    error: err.message,
    stack: err.stack,
  });
});

logger.info("[rateSheetCleanupWorker] Running — concurrency 1");

module.exports = worker;