"use strict";

const { Queue }  = require("bullmq");
const connection = require("../redis/connection"); // same connection your invoiceQueue uses

/**
 * CDR Aggregation Queue
 * Triggered on a repeating schedule every 5 minutes.
 * Sums unaggregated CDR charges into unbilled exposure.
 */
const cdrAggregationQueue = new Queue("cdr-aggregation", {
  connection,
  defaultJobOptions: {
    attempts:         3,
    backoff:          { type: "exponential", delay: 10000 },
    removeOnComplete: 50,
    removeOnFail:     100,
  },
});

/**
 * Nightly Snapshot Queue
 * Triggered at 00:05 UTC daily.
 * Copies current exposure into snapshot table for historical reporting.
 */
const nightlySnapshotQueue = new Queue("exposure-nightly-snapshot", {
  connection,
  defaultJobOptions: {
    attempts:         3,
    backoff:          { type: "fixed", delay: 60000 },
    removeOnComplete: 30,
    removeOnFail:     30,
  },
});

module.exports = { cdrAggregationQueue, nightlySnapshotQueue };