"use strict";

const { Worker }      = require("bullmq");
const connection      = require("../redis/connection");
const sequelize       = require("../config/db");
const { QueryTypes }  = require("sequelize");
const ExposureService = require("../services/ExposureService");
const logger          = require("../utils/logger");
const Account         = require("../models/Account");
const { matchCDRToAccount } = require("../utils/reportHelper");

const exposureService = new ExposureService(connection);

const BATCH_LIMIT = 50_000;
const CHUNK       = 5_000;

// ─────────────────────────────────────────────────────────────────────────────
// JS-side revenue/cost calculation — mirrors H.revenue / H.cost SQL literals
// in reportHelper.js, but operates on plain JS row objects instead of SQL.
// ─────────────────────────────────────────────────────────────────────────────
const numOrZero = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

const revenueFromCDR = (cdr) =>
  numOrZero(cdr.fee) +
  numOrZero(cdr.tax) +
  numOrZero(cdr.suitefee) +
  numOrZero(cdr.incomefee) +
  numOrZero(cdr.incometax);

const costFromCDR = (cdr) =>
  numOrZero(cdr.agentfee) +
  numOrZero(cdr.agenttax) +
  numOrZero(cdr.agentsuitefee);

// ─────────────────────────────────────────────────────────────────────────────
// Core aggregation — runs inside a single Sequelize transaction
// ─────────────────────────────────────────────────────────────────────────────

async function runAggregation() {
  // Load account list OUTSIDE the transaction — read-only, no locking needed.
  const accounts = await Account.findAll({
    where: { active: true },
    attributes: [
      "id",
      "accountId",
      "accountRole",
      "customerCode",
      "vendorCode",
      "gatewayId",
      "customerauthenticationType",
      "customerauthenticationValue",
      "vendorauthenticationType",
      "vendorauthenticationValue",
    ],
    raw: true,
  });

  // Split by role once — mirrors buildAccountConditions()'s role filtering,
  // so a vendor-only account can never be matched on the customer side and
  // vice versa.
  const customerAccounts = accounts.filter((a) =>
    ["customer", "both"].includes(a.accountRole),
  );
  const vendorAccounts = accounts.filter((a) =>
    ["vendor", "both"].includes(a.accountRole),
  );

  return sequelize.transaction(async (t) => {
    // ── Step 1: Claim a batch with row-level locking ───────────────────────
    const claimedIds = await sequelize.query(
      `SELECT id
       FROM cdrs
       WHERE
         "isAggregated" = false
         AND (
           "customerExposureProcessed" = false
           OR
           "vendorExposureProcessed" = false
         )
       ORDER BY "createdAt"
       LIMIT :limit
       FOR UPDATE SKIP LOCKED`,
      { replacements: { limit: BATCH_LIMIT }, type: QueryTypes.SELECT, transaction: t },
    );

    const ids = claimedIds.map((r) => r.id);
    if (ids.length === 0) return { processed: 0, accounts: 0, unmatched: 0 };

    // ── Step 2: Fetch only the fields needed for auth resolution + billing ──
    const cdrRows = await sequelize.query(
      `SELECT
         id,
         "customerExposureProcessed",
         "vendorExposureProcessed",
         callerip, calleeip,
         customeraccount, customername,
         agentaccount, agentname,
         fee, tax, suitefee, incomefee, incometax,
         agentfee, agenttax, agentsuitefee
       FROM cdrs
       WHERE id IN (:ids)`,
      { replacements: { ids }, type: QueryTypes.SELECT, transaction: t },
    );

    // ── Step 3: Map each CDR to platform accountId(s) and accumulate ─────
    //
    // accountDeltaMap: platformAccountId → { customerRevenue, vendorCost, cdrIds }
    //
    // Both sides are resolved independently so a 'both'-role account correctly
    // accumulates customer revenue AND vendor cost from the same CDR.
    const accountDeltaMap = new Map();
    const customerProcessedIds = new Set();
    const vendorProcessedIds   = new Set();
    let unmatched = 0;

    const getOrCreate = (accountId) => {
      if (!accountDeltaMap.has(accountId)) {
        accountDeltaMap.set(accountId, { customerRevenue: 0, vendorCost: 0, cdrIds: new Set() });
      }
      return accountDeltaMap.get(accountId);
    };

    for (const cdr of cdrRows) {
      let customerMatched = false;
      let vendorMatched = false;

      if (!cdr.customerExposureProcessed) {
        const customerAccount = matchCDRToAccount(cdr, customerAccounts, false);
        if (customerAccount?.accountId) {
          const entry = getOrCreate(customerAccount.accountId);
          entry.customerRevenue += revenueFromCDR(cdr);
          entry.cdrIds.add(cdr.id);
          customerMatched = true;
        }
        // Mark processed regardless of match — unmatched CDRs must not be
        // retried forever (this was the "stranded row" bug).
        customerProcessedIds.add(cdr.id);
      }

      if (!cdr.vendorExposureProcessed) {
        const vendorAccount = matchCDRToAccount(cdr, vendorAccounts, true);
        if (vendorAccount?.accountId) {
          const entry = getOrCreate(vendorAccount.accountId);
          entry.vendorCost += costFromCDR(cdr);
          entry.cdrIds.add(cdr.id);
          vendorMatched = true;
        }
        vendorProcessedIds.add(cdr.id);
      }

      if (!customerMatched && !vendorMatched) unmatched++;
    }

    if (unmatched > 0) {
      logger.warn(
        `[CdrAggregationWorker] ${unmatched} CDR(s) not matched to any account — ` +
        `they will be marked processed but not credited to any exposure row`,
      );
    }

    // ── Step 4: Update exposure for every resolved account ────────────────
    const batches = Array.from(accountDeltaMap.entries());

    for (const [platformAccountId, delta] of batches) {
      await exposureService.onCdrAggregation(
        platformAccountId,
        {
          customerRevenue: delta.customerRevenue,
          vendorCost: delta.vendorCost,
          cdrCount: delta.cdrIds.size,
        },
        t,
      );
    }

    // ── Step 5: Mark processed flags + isAggregated, chunked ───────────────
    for (let i = 0; i < ids.length; i += CHUNK) {
      const chunk = ids.slice(i, i + CHUNK);

      const custChunk = chunk.filter((id) => customerProcessedIds.has(id));
      if (custChunk.length) {
        await sequelize.query(
          `UPDATE cdrs SET "customerExposureProcessed" = true WHERE id IN (:ids)`,
          { replacements: { ids: custChunk }, type: QueryTypes.UPDATE, transaction: t },
        );
      }

      const vendChunk = chunk.filter((id) => vendorProcessedIds.has(id));
      if (vendChunk.length) {
        await sequelize.query(
          `UPDATE cdrs SET "vendorExposureProcessed" = true WHERE id IN (:ids)`,
          { replacements: { ids: vendChunk }, type: QueryTypes.UPDATE, transaction: t },
        );
      }

      await sequelize.query(
        `UPDATE cdrs
         SET "isAggregated" = true, "aggregatedAt" = NOW()
         WHERE
           "isAggregated" = false
           AND "customerExposureProcessed" = true
           AND "vendorExposureProcessed" = true
           AND id IN (:ids)`,
        { replacements: { ids: chunk }, type: QueryTypes.UPDATE, transaction: t },
      );
    }

    return { processed: ids.length, accounts: batches.length, unmatched };
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// BullMQ Worker
// ─────────────────────────────────────────────────────────────────────────────

const worker = new Worker(
  "cdr-aggregation",
  async (job) => {
    const start = Date.now();
    logger.debug("[CdrAggregationWorker] Job started", { jobId: job.id });

    const result = await runAggregation();

    logger.debug("[CdrAggregationWorker] Job done", {
      jobId: job.id,
      ...result,
      durationMs: Date.now() - start,
    });

    return result;
  },
  { connection, concurrency: 1 },
);

worker.on("completed", (job, result) => {
  logger.info("[CdrAggregationWorker] Completed", {
    jobId:     job.id,
    processed: result?.processed,
    accounts:  result?.accounts,
    unmatched: result?.unmatched,
  });
});

worker.on("failed", (job, err) => {
  logger.error("[CdrAggregationWorker] Job failed", {
    jobId: job?.id,
    error: err.message,
    stack: err.stack,
  });
});

worker.on("error", (err) => {
  logger.error("[CdrAggregationWorker] Worker error", {
    error: err.message,
    stack: err.stack,
  });
});

logger.info("[CdrAggregationWorker] Running — concurrency 1");

module.exports = worker;
module.exports.runAggregation = runAggregation;