'use strict';

const { Queue, Worker } = require('bullmq'); // BUG FIX: QueueScheduler removed in BullMQ v3+
const redis             = require('../config/redis');
const ExposureService   = require('../services/ExposureService');
const CdrAggregationJob = require('./CdrAggregationJob');
const NightlySnapshotJob = require('./NightlySnapshotJob');

// ─────────────────────────────────────────────────────────────────────────────
// Instantiate services (dependency injection — no singleton anti-pattern)
// ─────────────────────────────────────────────────────────────────────────────
const exposureService   = new ExposureService(redis);
const cdrAggregationJob = new CdrAggregationJob(exposureService);
const nightlySnapshotJob = new NightlySnapshotJob();

// ─────────────────────────────────────────────────────────────────────────────
// Queues
// ─────────────────────────────────────────────────────────────────────────────
const CDR_QUEUE      = 'cdr-aggregation';
const SNAPSHOT_QUEUE = 'nightly-snapshot';

const cdrQueue = new Queue(CDR_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts:         3,
    backoff:          { type: 'exponential', delay: 10000 },
    removeOnComplete: 100,
    removeOnFail:     200,
  },
});

const snapshotQueue = new Queue(SNAPSHOT_QUEUE, {
  connection: redis,
  defaultJobOptions: {
    attempts:         3,
    backoff:          { type: 'fixed', delay: 60000 },
    removeOnComplete: 30,
    removeOnFail:     30,
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Workers — concurrency: 1 is the key safety guarantee.
// BullMQ's Redis-based job locking ensures only ONE worker processes a job
// at a time across all Node.js instances (PM2 cluster, K8s pods, etc.).
// ─────────────────────────────────────────────────────────────────────────────
const cdrWorker = new Worker(
  CDR_QUEUE,
  async () => cdrAggregationJob.run(),
  { connection: redis, concurrency: 1 }
);

const snapshotWorker = new Worker(
  SNAPSHOT_QUEUE,
  async () => nightlySnapshotJob.run(),
  { connection: redis, concurrency: 1 }
);

// ─────────────────────────────────────────────────────────────────────────────
// Schedule repeating jobs
// Must be called once on startup. Stable jobId prevents duplicates on restart.
// ─────────────────────────────────────────────────────────────────────────────
async function scheduleJobs() {
  await cdrQueue.add(
    'aggregate-cdrs',
    {},
    {
      repeat:  { pattern: '*/5 * * * *' }, // every 5 minutes
      jobId:   'cdr-aggregation-recurring',
    }
  );

  await snapshotQueue.add(
    'nightly-snapshot',
    {},
    {
      repeat:  { pattern: '5 0 * * *' },   // 00:05 UTC daily
      jobId:   'nightly-snapshot-recurring',
    }
  );

  console.log('[Scheduler] CDR aggregation: every 5 min');
  console.log('[Scheduler] Nightly snapshot: 00:05 UTC daily');
}

// ─────────────────────────────────────────────────────────────────────────────
// Worker events
// ─────────────────────────────────────────────────────────────────────────────
cdrWorker.on('completed', (job, result) => {
  const { processed = 0, accounts = 0, failed = 0, durationMs = 0 } = result ?? {};
  console.log(
    `[CdrWorker] Job ${job.id} — ${processed} CDRs, ${accounts} accounts OK, ` +
    `${failed} failed, ${durationMs}ms`
  );
});
cdrWorker.on('failed', (job, err) => {
  console.error(`[CdrWorker] Job ${job?.id} failed: ${err.message}`);
});

snapshotWorker.on('completed', (job, result) => {
  console.log(`[SnapshotWorker] Snapshot for ${result?.snapshotDate} in ${result?.durationMs}ms`);
});
snapshotWorker.on('failed', (job, err) => {
  console.error(`[SnapshotWorker] Job ${job?.id} failed: ${err.message}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// Graceful shutdown
// ─────────────────────────────────────────────────────────────────────────────
async function shutdown() {
  console.log('[Scheduler] Shutting down...');
  await Promise.all([
    cdrWorker.close(),
    snapshotWorker.close(),
    cdrQueue.close(),
    snapshotQueue.close(),
  ]);
  await redis.quit();
  console.log('[Scheduler] Done.');
}

process.on('SIGTERM', shutdown);
process.on('SIGINT',  shutdown);

module.exports = { scheduleJobs, cdrQueue, snapshotQueue, exposureService, shutdown };