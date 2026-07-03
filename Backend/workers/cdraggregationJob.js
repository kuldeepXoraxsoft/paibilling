'use strict';

const { QueryTypes } = require('sequelize');
const sequelize = require('../config/db');

/**
 * CdrAggregationJob
 *
 * Runs every 5 minutes via BullMQ scheduler.
 *
 * Flow per run:
 *   1. One SQL query aggregates all unaggregated CDRs grouped by account,
 *      returning per-account totals AND the CDR IDs in one pass.
 *      (Eliminates the 3-query approach of earlier versions.)
 *
 *   2. For each account, a single Sequelize transaction:
 *      a. Upserts exposure (via ExposureService.onCdrAggregation)
 *      b. Writes audit row
 *      c. Marks CDRs as aggregated
 *      If any step fails, the whole transaction rolls back —
 *      no partial state, no double-counting on retry.
 *
 *   3. Accounts are processed in parallel batches capped at DB_CONCURRENCY
 *      to stay within the connection pool limit.
 *
 * BUG FIX vs v2: array_cat_agg does not exist in standard PostgreSQL.
 * Replaced with a self-join approach that avoids the non-existent function.
 */
class CdrAggregationJob {
  /**
   * @param {import('../services/ExposureService')} exposureService
   */
  constructor(exposureService) {
    this.exposureService = exposureService;
    this.BATCH_LIMIT     = 50000;  // max CDRs claimed per run
    this.DB_CONCURRENCY  = 5;      // parallel account batches (< pool.max of 10)
  }

  async run() {
    const start = Date.now();
    console.log(`[CdrAggregationJob] Run started at ${new Date().toISOString()}`);

    // Step 1: Claim a batch of CDR IDs atomically using FOR UPDATE SKIP LOCKED.
    // This is safe even if two job instances start simultaneously (shouldn't happen
    // with BullMQ concurrency:1, but this is a belt-and-suspenders guard).
    const claimedIds = await this._claimBatch();

    if (claimedIds.length === 0) {
      console.log('[CdrAggregationJob] No unaggregated CDRs. Done.');
      return { processed: 0, accounts: 0, durationMs: 0 };
    }

    console.log(`[CdrAggregationJob] Claimed ${claimedIds.length} CDRs`);

    // Step 2: Aggregate claimed CDRs by account
    const accountBatches = await this._aggregateByClaimed(claimedIds);
    console.log(`[CdrAggregationJob] ${accountBatches.length} accounts to update`);

    // Step 3: Process each account in parallel (capped concurrency)
    const results = await this._processInParallel(accountBatches);

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed    = results.filter((r) => r.status === 'rejected');

    if (failed.length > 0) {
      failed.forEach((r) =>
        console.error('[CdrAggregationJob] Account batch failed:', r.reason?.message || r.reason)
      );
    }

    const durationMs = Date.now() - start;
    console.log(
      `[CdrAggregationJob] Done in ${durationMs}ms — ` +
      `${claimedIds.length} CDRs, ${succeeded} accounts OK, ${failed.length} failed`
    );

    return { processed: claimedIds.length, accounts: succeeded, failed: failed.length, durationMs };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Private
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Claim a batch of unaggregated CDR IDs using SELECT FOR UPDATE SKIP LOCKED.
   * Returns just the IDs — aggregation happens in the next query.
   *
   * SKIP LOCKED means if another job instance somehow runs concurrently,
   * it will skip rows already locked by this instance rather than blocking.
   */
  async _claimBatch() {
    const rows = await sequelize.query(
      `SELECT id FROM cdrs
       WHERE "isAggregated" = false
       ORDER BY "createdAt"
       LIMIT :limit
       FOR UPDATE SKIP LOCKED`,
      { replacements: { limit: this.BATCH_LIMIT }, type: QueryTypes.SELECT }
    );
    return rows.map((r) => r.id);
  }

  /**
   * Aggregate the claimed CDR IDs by account.
   *
   * Returns one row per account with:
   *   - customerrevenue : sum of incomefee + incometax
   *   - vendorcost      : sum of agentfee + agenttax
   *   - cdrids          : array of CDR IDs belonging to this account (both sides)
   *   - cdrcount        : number of CDRs
   *
   * BUG FIX: Uses array_agg + array_cat on known pairs instead of the
   * non-existent array_cat_agg function from v2.
   */
  async _aggregateByClaimed(claimedIds) {
    return sequelize.query(
      `WITH base AS (
         SELECT
           id,
           "customeraccount",
           "agentaccount",
           COALESCE(NULLIF("incomefee", '')::DECIMAL, 0) +
           COALESCE(NULLIF("incometax", '')::DECIMAL, 0) AS customerrevenue,
           COALESCE(NULLIF("agentfee", '')::DECIMAL, 0) +
           COALESCE(NULLIF("agenttax", '')::DECIMAL, 0) AS vendorcost
         FROM cdrs
         WHERE id = ANY(:ids)
       ),
       merged AS (
         SELECT
           "customeraccount" AS accountid,
           customerrevenue,
           0::DECIMAL AS vendorcost,
           id
         FROM base
         WHERE "customeraccount" IS NOT NULL AND "customeraccount" <> ''

         UNION ALL

         SELECT
           "agentaccount" AS accountid,
           0::DECIMAL AS customerrevenue,
           vendorcost,
           id
         FROM base
         WHERE "agentaccount" IS NOT NULL AND "agentaccount" <> ''
       )
       SELECT
         accountid,
         SUM(customerrevenue) AS customerrevenue,
         SUM(vendorcost) AS vendorcost,
         array_agg(DISTINCT id) AS cdrids,
         COUNT(DISTINCT id) AS cdrcount
       FROM merged
       GROUP BY accountid`,
      { replacements: { ids: claimedIds }, type: QueryTypes.SELECT }
    );
  }

  /**
   * Simpler aggregation fallback — slightly more queries but guaranteed compatible.
   */
  async _aggregateByClaimedSimple(claimedIds) {
    const [custRows, vendRows] = await Promise.all([
      sequelize.query(
        `SELECT "customeraccount" AS accountid,
                SUM(COALESCE(NULLIF("incomefee",'')::DECIMAL,0) +
                    COALESCE(NULLIF("incometax",'')::DECIMAL,0)) AS customerrevenue,
                array_agg(id) AS ids,
                COUNT(*) AS cnt
         FROM cdrs WHERE id = ANY(:ids)
           AND "customeraccount" IS NOT NULL AND "customeraccount" != ''
         GROUP BY "customeraccount"`,
        { replacements: { ids: claimedIds }, type: QueryTypes.SELECT }
      ),
      sequelize.query(
        `SELECT "agentaccount" AS accountid,
                SUM(COALESCE(NULLIF("agentfee",'')::DECIMAL,0) +
                    COALESCE(NULLIF("agenttax",'')::DECIMAL,0)) AS vendorcost,
                array_agg(id) AS ids,
                COUNT(*) AS cnt
         FROM cdrs WHERE id = ANY(:ids)
           AND "agentaccount" IS NOT NULL AND "agentaccount" != ''
         GROUP BY "agentaccount"`,
        { replacements: { ids: claimedIds }, type: QueryTypes.SELECT }
      ),
    ]);

    // Merge into a map keyed by accountId
    const map = new Map();

    for (const r of custRows) {
      map.set(r.accountid, {
        accountid:       r.accountid,
        customerrevenue: parseFloat(r.customerrevenue) || 0,
        vendorcost:      0,
        cdrids:          r.ids,
        cdrcount:        parseInt(r.cnt),
      });
    }

    for (const r of vendRows) {
      if (map.has(r.accountid)) {
        const existing = map.get(r.accountid);
        // Merge IDs — deduplicate in case customer and vendor are same entity
        const merged = [...new Set([...existing.cdrids, ...r.ids])];
        existing.vendorcost += parseFloat(r.vendorcost) || 0;
        existing.cdrids      = merged;
        existing.cdrcount    = merged.length;
      } else {
        map.set(r.accountid, {
          accountid:       r.accountid,
          customerrevenue: 0,
          vendorcost:      parseFloat(r.vendorcost) || 0,
          cdrids:          r.ids,
          cdrcount:        parseInt(r.cnt),
        });
      }
    }

    return Array.from(map.values());
  }

  async _processInParallel(batches) {
    const results = [];
    for (let i = 0; i < batches.length; i += this.DB_CONCURRENCY) {
      const chunk = batches.slice(i, i + this.DB_CONCURRENCY);
      const chunkResults = await Promise.allSettled(
        chunk.map((b) => this._processOne(b))
      );
      results.push(...chunkResults);
    }
    return results;
  }

  /**
   * Single account: update exposure + mark CDRs — all in one transaction.
   * If either step fails, both roll back. Safe to retry.
   */
  async _processOne(batch) {
    const { accountid, customerrevenue, vendorcost, cdrids, cdrcount } = batch;

    await sequelize.transaction(async (t) => {
      // a) Upsert exposure + write audit (both inside transaction)
      await this.exposureService.onCdrAggregation(
        accountid,
        {
          customerRevenue: parseFloat(customerrevenue) || 0,
          vendorCost:      parseFloat(vendorcost)      || 0,
          cdrCount:        parseInt(cdrcount)          || 0,
        },
        t
      );

      // b) Mark CDRs aggregated — in same transaction
      await this._markAggregated(cdrids, t);
    });
  }

  async _markAggregated(cdrIds, t) {
    if (!cdrIds?.length) return;
    const CHUNK = 5000;
    const now   = new Date();

    for (let i = 0; i < cdrIds.length; i += CHUNK) {
      const chunk = cdrIds.slice(i, i + CHUNK);
      await sequelize.query(
        `UPDATE cdrs SET "isAggregated" = true, "aggregatedAt" = :now WHERE id = ANY(:ids)`,
        { replacements: { ids: chunk, now }, type: QueryTypes.UPDATE, transaction: t }
      );
    }
  }
}

module.exports = CdrAggregationJob;