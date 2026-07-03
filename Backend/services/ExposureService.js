'use strict';

const { QueryTypes } = require('sequelize');
const sequelize        = require('../config/db');
const AccountExposureAudit = require('../models/AccountExposureAudit');

/**
 * ExposureService
 *
 * Single source of truth for all account exposure changes.
 *
 * Design principles:
 *  1. Every write is a single atomic SQL upsert — no read-modify-write in JS.
 *  2. RETURNING gives us post-update balances in the same round trip —
 *     no second query needed for the audit log.
 *  3. lastUsageAggregationAt is updated inside the same upsert for CDR events,
 *     not in a separate UPDATE (fixes the race window in v2).
 *  4. Redis cache is write-through invalidated on every change.
 *     Cache failures are non-fatal — always falls back to DB.
 *  5. Every public method accepts an optional Sequelize transaction so callers
 *     can wrap exposure updates inside their own business transactions.
 *  6. Column names in raw SQL use lowercase (how pg driver returns them).
 */
class ExposureService {
  /**
   * @param {import('ioredis').Redis|null} redisClient
   */
  constructor(redisClient = null) {
    this.redis            = redisClient;
    this.CACHE_TTL        = 30;               // seconds
    this.CACHE_PREFIX     = 'exposure:live:';
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CORE ATOMIC UPSERT
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Apply signed deltas to an account's exposure row in one atomic statement.
   * Creates the row with the delta values if it doesn't exist yet (upsert).
   * Returns the post-update balances — no second query needed.
   *
   * BUG FIX vs v2: lastUsageAggregationAt is now handled here via a conditional
   * expression so CDR aggregation doesn't need a second UPDATE statement.
   *
   * @param {string}  accountId
   * @param {{ ar?, ap?, unbilledCustomer?, unbilledVendor? }} deltas
   * @param {boolean} isCdrAggregation - when true, also sets lastUsageAggregationAt
   * @param {object}  [t]              - Sequelize transaction
   * @returns {{ arexposure, apexposure, unbilledcustomerusage, unbilledvendorusage }}
   */
  async _applyDelta(accountId, deltas, isCdrAggregation = false, t = null) {
    const {
      ar               = 0,
      ap               = 0,
      unbilledCustomer = 0,
      unbilledVendor   = 0,
    } = deltas;

    // NOTE: pg driver returns column names in lowercase regardless of the
    // quoted identifiers used in CREATE TABLE. We rely on lowercase keys below.
    const rows = await sequelize.query(
      `INSERT INTO account_exposure
         ("accountId", "arExposure", "apExposure",
          "unbilledCustomerUsage", "unbilledVendorUsage",
          "lastUsageAggregationAt", "createdAt", "updatedAt")
       VALUES
         (:accountId, :ar, :ap, :unbilledCustomer, :unbilledVendor,
          :aggregationTs, NOW(), NOW())
       ON CONFLICT ("accountId") DO UPDATE SET
         "arExposure"             = account_exposure."arExposure"            + :ar,
         "apExposure"             = account_exposure."apExposure"            + :ap,
         "unbilledCustomerUsage"  = account_exposure."unbilledCustomerUsage" + :unbilledCustomer,
         "unbilledVendorUsage"    = account_exposure."unbilledVendorUsage"   + :unbilledVendor,
         "lastUsageAggregationAt" = CASE
           WHEN :isCdrAggregation THEN NOW()
           ELSE account_exposure."lastUsageAggregationAt"
         END,
         "updatedAt"              = NOW()
       RETURNING
         "arExposure"             AS arexposure,
         "apExposure"             AS apexposure,
         "unbilledCustomerUsage"  AS unbilledcustomerusage,
         "unbilledVendorUsage"    AS unbilledvendorusage`,
      {
        replacements: {
          accountId,
          ar,
          ap,
          unbilledCustomer,
          unbilledVendor,
          aggregationTs:    isCdrAggregation ? new Date() : null,
          isCdrAggregation: isCdrAggregation,
        },
        type:        QueryTypes.SELECT,
        transaction: t,
      }
    );

    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) throw new Error(`[ExposureService] Upsert returned no row for account ${accountId}`);

    // Warn on negative unbilled — means an invoice was raised before CDRs aggregated
    if (parseFloat(row.unbilledcustomerusage) < 0) {
      console.warn(
        `[ExposureService] unbilledCustomerUsage negative for ${accountId}: ${row.unbilledcustomerusage}`
      );
    }
    if (parseFloat(row.unbilledvendorusage) < 0) {
      console.warn(
        `[ExposureService] unbilledVendorUsage negative for ${accountId}: ${row.unbilledvendorusage}`
      );
    }

    await this._invalidateCache(accountId);
    return row;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // INVOICE EVENTS
  // ─────────────────────────────────────────────────────────────────────────────

  async onCustomerInvoiceCreated(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'invoice amount');
    const row = await this._applyDelta(accountId, { ar: amt, unbilledCustomer: -amt }, false, t);
    await this._audit({ accountId, eventType: 'CUSTOMER_INVOICE_CREATED', referenceId, metadata,
      deltas: { ar: amt, unbilledCustomer: -amt }, row, t });
  }

  async onVendorInvoiceCreated(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'vendor invoice amount');
    const row = await this._applyDelta(accountId, { ap: amt, unbilledVendor: -amt }, false, t);
    await this._audit({ accountId, eventType: 'VENDOR_INVOICE_CREATED', referenceId, metadata,
      deltas: { ap: amt, unbilledVendor: -amt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PAYMENT EVENTS
  // ─────────────────────────────────────────────────────────────────────────────

  async onCustomerPaymentReceived(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'payment amount');
    const row = await this._applyDelta(accountId, { ar: -amt }, false, t);
    await this._audit({ accountId, eventType: 'CUSTOMER_PAYMENT_RECEIVED', referenceId, metadata,
      deltas: { ar: -amt }, row, t });
  }

  async onVendorPaymentSent(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'vendor payment amount');
    const row = await this._applyDelta(accountId, { ap: -amt }, false, t);
    await this._audit({ accountId, eventType: 'VENDOR_PAYMENT_SENT', referenceId, metadata,
      deltas: { ap: -amt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // REVERSAL EVENTS
  // ─────────────────────────────────────────────────────────────────────────────

  async onCustomerInvoiceReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'reversal amount');
    const row = await this._applyDelta(accountId, { ar: -amt, unbilledCustomer: amt }, false, t);
    await this._audit({ accountId, eventType: 'CUSTOMER_INVOICE_REVERSED', referenceId, metadata,
      deltas: { ar: -amt, unbilledCustomer: amt }, row, t });
  }

  async onVendorInvoiceReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'vendor reversal amount');
    const row = await this._applyDelta(accountId, { ap: -amt, unbilledVendor: amt }, false, t);
    await this._audit({ accountId, eventType: 'VENDOR_INVOICE_REVERSED', referenceId, metadata,
      deltas: { ap: -amt, unbilledVendor: amt }, row, t });
  }

  async onCustomerPaymentReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'payment reversal amount');
    const row = await this._applyDelta(accountId, { ar: amt }, false, t);
    await this._audit({ accountId, eventType: 'CUSTOMER_PAYMENT_REVERSED', referenceId, metadata,
      deltas: { ar: amt }, row, t });
  }

  async onVendorPaymentReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, 'vendor payment reversal amount');
    const row = await this._applyDelta(accountId, { ap: amt }, false, t);
    await this._audit({ accountId, eventType: 'VENDOR_PAYMENT_REVERSED', referenceId, metadata,
      deltas: { ap: amt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CDR AGGREGATION  (called by CdrAggregationJob inside its transaction)
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * @param {string} accountId
   * @param {{ customerRevenue: number, vendorCost: number, cdrCount: number }} payload
   * @param {object} t - Sequelize transaction (required — called inside job transaction)
   */
  async onCdrAggregation(accountId, { customerRevenue, vendorCost, cdrCount }, t) {
    const rev  = parseFloat(customerRevenue) || 0;
    const cost = parseFloat(vendorCost)      || 0;

    // isCdrAggregation = true → upsert also sets lastUsageAggregationAt in same statement
    const row = await this._applyDelta(
      accountId,
      { unbilledCustomer: rev, unbilledVendor: cost },
      true,
      t
    );

    await this._audit({
      accountId,
      eventType: 'CDR_AGGREGATION',
      referenceId: null,
      metadata:    null,
      deltas:      { unbilledCustomer: rev, unbilledVendor: cost },
      cdrCount,
      row,
      t,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // READ
  // ─────────────────────────────────────────────────────────────────────────────

  /**
   * Live exposure for one account.
   * Served from Redis cache (30s TTL) when available; falls back to DB.
   */
  async getLiveExposure(accountId) {
    if (this.redis) {
      try {
        const hit = await this.redis.get(`${this.CACHE_PREFIX}${accountId}`);
        if (hit) return JSON.parse(hit);
      } catch (err) {
        console.warn('[ExposureService] Cache read failed, using DB:', err.message);
      }
    }

    const rows = await sequelize.query(
      `SELECT "accountId", "arExposure", "apExposure",
              "unbilledCustomerUsage", "unbilledVendorUsage",
              "lastUsageAggregationAt", "updatedAt"
       FROM account_exposure WHERE "accountId" = :accountId`,
      { replacements: { accountId }, type: QueryTypes.SELECT }
    );

    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) return null;

    const summary = this._buildSummary(row);

    if (this.redis) {
      try {
        await this.redis.setex(
          `${this.CACHE_PREFIX}${accountId}`,
          this.CACHE_TTL,
          JSON.stringify(summary)
        );
      } catch (err) {
        console.warn('[ExposureService] Cache write failed:', err.message);
      }
    }

    return summary;
  }

  /**
   * Live exposure for multiple accounts in one query (no cache — bulk reads).
   */
  async getBulkLiveExposure(accountIds) {
    if (!accountIds?.length) return [];

    const rows = await sequelize.query(
      `SELECT "accountId", "arExposure", "apExposure",
              "unbilledCustomerUsage", "unbilledVendorUsage",
              "lastUsageAggregationAt", "updatedAt"
       FROM account_exposure WHERE "accountId" = ANY(:accountIds)`,
      { replacements: { accountIds }, type: QueryTypes.SELECT }
    );

    return rows.map((r) => this._buildSummary(r));
  }

  /**
   * Audit trail for an account with optional event type filter.
   * BUG FIX vs v2: null eventType no longer passed as a replacement
   * (PostgreSQL ENUM comparison against null would error).
   */
  async getAuditTrail(accountId, { limit = 100, offset = 0, eventType = null } = {}) {
    const hasFilter = typeof eventType === 'string' && eventType.length > 0;

    const sql = `
      SELECT * FROM account_exposure_audit
      WHERE "accountId" = :accountId
      ${hasFilter ? 'AND "eventType" = :eventType' : ''}
      ORDER BY "createdAt" DESC
      LIMIT :limit OFFSET :offset
    `;

    const replacements = hasFilter
      ? { accountId, eventType, limit, offset }
      : { accountId, limit, offset };

    return sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ─────────────────────────────────────────────────────────────────────────────

  _parse(value, label) {
    const n = parseFloat(value);
    if (!isFinite(n) || n <= 0) {
      throw new Error(`[ExposureService] Invalid ${label}: "${value}"`);
    }
    return n;
  }

  /**
   * Build the public summary object.
   * BUG FIX vs v2: pg returns lowercase column names from raw SQL.
   * We handle BOTH cases (Sequelize model instance vs raw query row).
   */
  _buildSummary(row) {
    // Support both camelCase (Sequelize model) and lowercase (raw pg)
    const ar               = parseFloat(row.arExposure            ?? row.arexposure)            || 0;
    const ap               = parseFloat(row.apExposure            ?? row.apexposure)            || 0;
    const unbilledCustomer = parseFloat(row.unbilledCustomerUsage ?? row.unbilledcustomerusage) || 0;
    const unbilledVendor   = parseFloat(row.unbilledVendorUsage   ?? row.unbilledvendorusage)   || 0;

    const receivable = ar + unbilledCustomer;
    const payable    = ap + unbilledVendor;
    const net        = receivable - payable;

    return {
      accountId:             row.accountId   ?? row.accountid,
      arExposure:            +ar.toFixed(4),
      apExposure:            +ap.toFixed(4),
      unbilledCustomerUsage: +unbilledCustomer.toFixed(4),
      unbilledVendorUsage:   +unbilledVendor.toFixed(4),
      receivableExposure:    +receivable.toFixed(4),
      payableExposure:       +payable.toFixed(4),
      netExposure:           +net.toFixed(4),
      lastUsageAggregationAt: row.lastUsageAggregationAt ?? row.lastusageaggregatedat ?? null,
      updatedAt:             row.updatedAt ?? row.updatedat,
    };
  }

  async _audit({ accountId, eventType, referenceId, metadata, deltas, row, cdrCount = null, t }) {
    await AccountExposureAudit.create(
      {
        accountId,
        eventType,
        referenceId:                  referenceId  ?? null,
        metadata:                     metadata     ?? null,
        deltaAr:                      deltas.ar               ?? 0,
        deltaAp:                      deltas.ap               ?? 0,
        deltaUnbilledCustomer:        deltas.unbilledCustomer ?? 0,
        deltaUnbilledVendor:          deltas.unbilledVendor   ?? 0,
        balanceAfterAr:               parseFloat(row.arexposure)            || 0,
        balanceAfterAp:               parseFloat(row.apexposure)            || 0,
        balanceAfterUnbilledCustomer: parseFloat(row.unbilledcustomerusage) || 0,
        balanceAfterUnbilledVendor:   parseFloat(row.unbilledvendorusage)   || 0,
        cdrCount:                     cdrCount ?? null,
      },
      { transaction: t }
    );
  }

  async _invalidateCache(accountId) {
    if (!this.redis) return;
    try {
      await this.redis.del(`${this.CACHE_PREFIX}${accountId}`);
    } catch (err) {
      console.warn('[ExposureService] Cache invalidation failed (non-fatal):', err.message);
    }
  }
}

module.exports = ExposureService;