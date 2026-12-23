"use strict";

const { QueryTypes }       = require("sequelize");
const sequelize            = require("../config/db");
const AccountExposureAudit = require("../models/AccountExposureAudit");

/**
 * ExposureService
 *
 * All exposure writes are a single atomic SQL upsert:
 *   INSERT ... ON CONFLICT DO UPDATE ... RETURNING
 *
 * This means:
 *  - No read-modify-write — PostgreSQL does the arithmetic atomically
 *  - RETURNING gives post-update balances in the same round trip
 *  - No second query needed for the audit log
 *  - Redis cache is invalidated on every write (non-fatal if Redis is down)
 *  - Every public method accepts an optional Sequelize transaction `t`
 *    so callers can wrap exposure changes inside their own business transactions
 */
class ExposureService {
  constructor(redisClient = null) {
    this.redis        = redisClient;
    this.CACHE_TTL    = 30; // seconds
    this.CACHE_PREFIX = "exposure:live:";
    this.BULK_CHUNK   = 500; // max accountIds per IN (...) query during export
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // INTERNAL — single atomic upsert, returns post-update row
  // ─────────────────────────────────────────────────────────────────────────────

  async _applyDelta(accountId, deltas, isCdrAggregation = false, t = null, usageUpTo = null) {
    if (accountId === null || accountId === undefined || String(accountId).trim() === "") {
      throw new Error("[ExposureService] accountId is required");
    }

    const {
      ar               = 0,
      ap               = 0,
      unbilledCustomer = 0,
      unbilledVendor   = 0,
    } = deltas;

    const rows = await sequelize.query(
      `INSERT INTO account_exposure
         ("accountId", "arExposure", "apExposure",
          "unbilledCustomerUsage", "unbilledVendorUsage",
          "lastUsageAggregationAt", "createdAt", "updatedAt")
        VALUES
         (:accountId, :ar, :ap, :unbilledCustomer, :unbilledVendor,
          :aggregationTs::timestamptz, NOW(), NOW())
       ON CONFLICT ("accountId") DO UPDATE SET
         "arExposure"             = account_exposure."arExposure"            + :ar,
         "apExposure"             = account_exposure."apExposure"            + :ap,
         "unbilledCustomerUsage"  = account_exposure."unbilledCustomerUsage" + :unbilledCustomer,
         "unbilledVendorUsage"    = account_exposure."unbilledVendorUsage"   + :unbilledVendor,
         "lastUsageAggregationAt" = CASE
           WHEN :isCdrAggregation::boolean
             THEN GREATEST(account_exposure."lastUsageAggregationAt", :aggregationTs::timestamptz)
           ELSE account_exposure."lastUsageAggregationAt"
         END,
         "updatedAt" = NOW()
       RETURNING
         "arExposure"            AS arexposure,
         "apExposure"            AS apexposure,
         "unbilledCustomerUsage" AS unbilledcustomerusage,
         "unbilledVendorUsage"   AS unbilledvendorusage`,
      {
        replacements: {
          accountId,
          ar,
          ap,
          unbilledCustomer,
          unbilledVendor,
          aggregationTs:    isCdrAggregation ? usageUpTo : null,
          isCdrAggregation,
        },
        type:        QueryTypes.SELECT,
        transaction: t,
      }
    );

    const row = rows[0];
    if (!row) throw new Error(`[ExposureService] Upsert returned no row for ${accountId}`);

    if (parseFloat(row.unbilledcustomerusage) < 0) {
      console.warn(`[ExposureService] unbilledCustomerUsage negative for ${accountId}: ${row.unbilledcustomerusage}`);
    }
    if (parseFloat(row.unbilledvendorusage) < 0) {
      console.warn(`[ExposureService] unbilledVendorUsage negative for ${accountId}: ${row.unbilledvendorusage}`);
    }

    await this._invalidateCache(accountId);
    return row;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CUSTOMER INVOICE
  // AR ↑ by the billed amount (incl. tax, net of discount)
  // unbilledCustomer ↓ by the raw usage amount that was actually accumulated
  // during CDR aggregation (i.e. invoice.subtotal, NOT invoice.totalAmount).
  //
  // If tax/discount are applied at invoice time, arAmount !== usageAmount —
  // passing only one value and reusing it for both would silently drift
  // unbilledCustomerUsage out of sync with actual unbilled CDR revenue.
  // ─────────────────────────────────────────────────────────────────────────────

  async onCustomerInvoiceCreated(accountId, arAmount, { usageAmount = null, t = null, referenceId = null, metadata = null } = {}) {
    const arAmt    = this._parse(arAmount, "invoice amount");
    const usageAmt = usageAmount != null ? this._parse(usageAmount, "invoice usage amount") : arAmt;
    const row = await this._applyDelta(accountId, { ar: arAmt, unbilledCustomer: -usageAmt }, false, t);
    await this._audit({ accountId, eventType: "CUSTOMER_INVOICE_CREATED", referenceId, metadata,
      deltas: { ar: arAmt, unbilledCustomer: -usageAmt }, row, t });
  }

  async onCustomerInvoiceReversed(accountId, arAmount, { usageAmount = null, t = null, referenceId = null, metadata = null } = {}) {
    const arAmt    = this._parse(arAmount, "invoice reversal amount");
    const usageAmt = usageAmount != null ? this._parse(usageAmount, "invoice reversal usage amount") : arAmt;
    const row = await this._applyDelta(accountId, { ar: -arAmt, unbilledCustomer: usageAmt }, false, t);
    await this._audit({ accountId, eventType: "CUSTOMER_INVOICE_REVERSED", referenceId, metadata,
      deltas: { ar: -arAmt, unbilledCustomer: usageAmt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // VENDOR INVOICE
  // AP ↑ by billed amount (net of credit notes) | unbilledVendor ↓ by raw usage cost
  // Same arAmount vs usageAmount split as customer side, for the same reason.
  // ─────────────────────────────────────────────────────────────────────────────

  async onVendorInvoiceCreated(accountId, apAmount, { usageAmount = null, t = null, referenceId = null, metadata = null } = {}) {
    const apAmt    = this._parse(apAmount, "vendor invoice amount");
    const usageAmt = usageAmount != null ? this._parse(usageAmount, "vendor invoice usage amount") : apAmt;
    const row = await this._applyDelta(accountId, { ap: apAmt, unbilledVendor: -usageAmt }, false, t);
    await this._audit({ accountId, eventType: "VENDOR_INVOICE_CREATED", referenceId, metadata,
      deltas: { ap: apAmt, unbilledVendor: -usageAmt }, row, t });
  }

  async onVendorInvoiceReversed(accountId, apAmount, { usageAmount = null, t = null, referenceId = null, metadata = null } = {}) {
    const apAmt    = this._parse(apAmount, "vendor invoice reversal amount");
    const usageAmt = usageAmount != null ? this._parse(usageAmount, "vendor invoice reversal usage amount") : apAmt;
    const row = await this._applyDelta(accountId, { ap: -apAmt, unbilledVendor: usageAmt }, false, t);
    await this._audit({ accountId, eventType: "VENDOR_INVOICE_REVERSED", referenceId, metadata,
      deltas: { ap: -apAmt, unbilledVendor: usageAmt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CUSTOMER PAYMENT — AR ↓ (customer settled their debt)
  // ─────────────────────────────────────────────────────────────────────────────

  async onCustomerPaymentReceived(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, "payment amount");
    const row = await this._applyDelta(accountId, { ar: -amt }, false, t);
    await this._audit({ accountId, eventType: "CUSTOMER_PAYMENT_RECEIVED", referenceId, metadata,
      deltas: { ar: -amt }, row, t });
  }

  async onCustomerPaymentReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, "payment reversal amount");
    const row = await this._applyDelta(accountId, { ar: amt }, false, t);
    await this._audit({ accountId, eventType: "CUSTOMER_PAYMENT_REVERSED", referenceId, metadata,
      deltas: { ar: amt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // VENDOR PAYMENT — AP ↓ (we settled our debt to the vendor)
  // ─────────────────────────────────────────────────────────────────────────────

  async onVendorPaymentSent(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, "vendor payment amount");
    const row = await this._applyDelta(accountId, { ap: -amt }, false, t);
    await this._audit({ accountId, eventType: "VENDOR_PAYMENT_SENT", referenceId, metadata,
      deltas: { ap: -amt }, row, t });
  }

  async onVendorPaymentReversed(accountId, amount, { t = null, referenceId = null, metadata = null } = {}) {
    const amt = this._parse(amount, "vendor payment reversal amount");
    const row = await this._applyDelta(accountId, { ap: amt }, false, t);
    await this._audit({ accountId, eventType: "VENDOR_PAYMENT_REVERSED", referenceId, metadata,
      deltas: { ap: amt }, row, t });
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CDR AGGREGATION — called by CdrAggregationWorker inside its transaction
  // unbilledCustomer ↑ | unbilledVendor ↑ | sets lastUsageAggregationAt
  // ─────────────────────────────────────────────────────────────────────────────

   async onCdrAggregation(accountId, { customerRevenue, vendorCost, cdrCount, usageUpTo = null }, t) {
    const rev  = parseFloat(customerRevenue);
    const cost = parseFloat(vendorCost);

    if (customerRevenue != null && !isFinite(rev)) {
      console.warn(`[ExposureService] Non-numeric customerRevenue for ${accountId}: "${customerRevenue}" — treated as 0`);
    }
    if (vendorCost != null && !isFinite(cost)) {
      console.warn(`[ExposureService] Non-numeric vendorCost for ${accountId}: "${vendorCost}" — treated as 0`);
    }

    const safeRev  = isFinite(rev)  ? rev  : 0;
    const safeCost = isFinite(cost) ? cost : 0;

    await this._applyDelta(
      accountId,
      { unbilledCustomer: safeRev, unbilledVendor: safeCost },
      true, // sets lastUsageAggregationAt inside the upsert
      t,
      usageUpTo,
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // READ
  // ─────────────────────────────────────────────────────────────────────────────

  async getLiveExposure(accountId) {
    if (this.redis) {
      try {
        const hit = await this.redis.get(`${this.CACHE_PREFIX}${accountId}`);
        if (hit) return JSON.parse(hit);
      } catch (err) {
        console.warn("[ExposureService] Cache read failed, using DB:", err.message);
      }
    }

    const rows = await sequelize.query(
      `SELECT "accountId", "arExposure", "apExposure",
              "unbilledCustomerUsage", "unbilledVendorUsage",
              "lastUsageAggregationAt", "updatedAt"
       FROM account_exposure
       WHERE "accountId" = :accountId`,
      { replacements: { accountId }, type: QueryTypes.SELECT }
    );

    const row = rows[0];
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
        console.warn("[ExposureService] Cache write failed:", err.message);
      }
    }

    return summary;
  }

  async getBulkLiveExposure(accountIds) {
    if (!accountIds?.length) return [];

    const rows = await sequelize.query(
      `SELECT "accountId", "arExposure", "apExposure",
              "unbilledCustomerUsage", "unbilledVendorUsage",
              "lastUsageAggregationAt", "updatedAt"
       FROM account_exposure
       WHERE "accountId" IN (:accountIds)`,
      { replacements: { accountIds }, type: QueryTypes.SELECT }
    );

    return rows.map((r) => this._buildSummary(r));
  }

  async getAuditTrail(accountId, { limit = 100, offset = 0, eventType = null } = {}) {
    const hasFilter = typeof eventType === "string" && eventType.length > 0;

    const sql = `
      SELECT * FROM account_exposure_audit
      WHERE "accountId" = :accountId
      ${hasFilter ? 'AND "eventType" = :eventType' : ""}
      ORDER BY "createdAt" DESC
      LIMIT :limit OFFSET :offset
    `;

    const replacements = hasFilter
      ? { accountId, eventType, limit, offset }
      : { accountId, limit, offset };

    return sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
  }

  /**
   * Daily historical exposure trend for one account, from the nightly
   * snapshot table. Used for "Daily History" view — day-over-day AR/AP/
   * unbilled totals, without scanning the (much larger) audit ledger.
   */
  async getSnapshotTrend(accountId, { days = 30 } = {}) {
    const rows = await sequelize.query(
      `SELECT
         "snapshotDate",
         "arExposure"            AS arexposure,
         "apExposure"            AS apexposure,
         "unbilledCustomerUsage" AS unbilledcustomerusage,
         "unbilledVendorUsage"   AS unbilledvendorusage
       FROM account_exposure_snapshot
       WHERE "accountId" = :accountId
         AND "snapshotDate" >= CURRENT_DATE - :days::int
       ORDER BY "snapshotDate" ASC`,
      { replacements: { accountId, days }, type: QueryTypes.SELECT }
    );

    return rows.map((row) => {
      const ar               = parseFloat(row.arexposure)            || 0;
      const ap               = parseFloat(row.apexposure)            || 0;
      const unbilledCustomer = parseFloat(row.unbilledcustomerusage) || 0;
      const unbilledVendor   = parseFloat(row.unbilledvendorusage)   || 0;
      const receivable = ar + unbilledCustomer;
      const payable    = ap + unbilledVendor;

      return {
        snapshotDate:          row.snapshotDate,
        arExposure:            +ar.toFixed(4),
        apExposure:            +ap.toFixed(4),
        unbilledCustomerUsage: +unbilledCustomer.toFixed(4),
        unbilledVendorUsage:   +unbilledVendor.toFixed(4),
        receivableExposure:    +receivable.toFixed(4),
        payableExposure:       +payable.toFixed(4),
        netExposure:           +(receivable - payable).toFixed(4),
      };
    });
  }

  /**
   * Paginated account list merged with live exposure, scoped by owner
   * server-side. Frontend only sends accountOwner/page/limit — it never
   * needs to know or send accountIds; that mapping (owner -> accounts ->
   * exposure) happens here in one place.
   */
  async getAllAccountsExposure({ accountOwner = null, page = 1, limit = 25 } = {}) {
    const Account = require("../models/Account");

    const where       = this._accountWhere(accountOwner);
    const total       = await Account.count({ where });
    const parsedPage  = Math.max(1, Number(page) || 1);
    const parsedLimit = Math.min(100, Math.max(1, Number(limit) || 25));
    const totalPages  = Math.max(1, Math.ceil(total / parsedLimit));
    const offset      = (parsedPage - 1) * parsedLimit;

    const accounts = await Account.findAll({
      where,
      attributes: ["id", "accountId", "accountName", "accountRole", "accountOwner"],
      order: [["accountName", "ASC"]],
      limit: parsedLimit,
      offset,
      raw: true,
    });

    const data = await this._attachExposure(accounts);

    return { data, pagination: { total, page: parsedPage, limit: parsedLimit, totalPages } };
  }

  /**
   * Same shape as getAllAccountsExposure().data but for ALL active accounts
   * (no pagination) — used by the export endpoint. Exposure is fetched in
   * chunks so the IN (...) list stays bounded for large account sets.
   */
  async getAllAccountsExposureForExport({ accountOwner = null } = {}) {
    const Account = require("../models/Account");

    const accounts = await Account.findAll({
      where: this._accountWhere(accountOwner),
      attributes: ["id", "accountId", "accountName", "accountRole", "accountOwner"],
      order: [["accountName", "ASC"]],
      raw: true,
    });

    return this._attachExposure(accounts);
  }

    // ─────────────────────────────────────────────────────────────────────────────
  // EXPOSURE UPLOAD — SET AR / AP to an absolute value
  //
  // Row-locks the exposure row, computes (target - current) and applies that
  // delta through the same atomic upsert + audit path as every other event,
  // so history, balanceAfter and cache invalidation stay consistent.
  // `ar` / `ap` = null means "leave this balance untouched".
  // Re-running with the same values is a no-op (delta 0).
  // ─────────────────────────────────────────────────────────────────────────────

  async setExposureBalances(accountId, { ar = null, ap = null } = {}, { referenceId = null, metadata = null } = {}) {
    const hasAr = ar !== null && ar !== undefined;
    const hasAp = ap !== null && ap !== undefined;
    if (!hasAr && !hasAp) return { changed: false };

    const targetAr = hasAr ? this._parseBalance(ar, "AR amount") : null;
    const targetAp = hasAp ? this._parseBalance(ap, "AP amount") : null;
    const round4   = (n) => +Number(n).toFixed(4);

    const result = await sequelize.transaction(async (t) => {
      const rows = await sequelize.query(
        `SELECT "arExposure", "apExposure"
           FROM account_exposure
          WHERE "accountId" = :accountId
            FOR UPDATE`,
        { replacements: { accountId }, type: QueryTypes.SELECT, transaction: t }
      );

      const currentAr = parseFloat(rows[0]?.arExposure) || 0;
      const currentAp = parseFloat(rows[0]?.apExposure) || 0;
      const deltaAr   = hasAr ? round4(targetAr - currentAr) : 0;
      const deltaAp   = hasAp ? round4(targetAp - currentAp) : 0;

      if (Math.abs(deltaAr) < 0.00005 && Math.abs(deltaAp) < 0.00005) {
        return { changed: false };
      }

      const row = await this._applyDelta(accountId, { ar: deltaAr, ap: deltaAp }, false, t);
      await this._audit({
        accountId,
        eventType: "EXPOSURE_UPLOAD_ADJUSTMENT",
        referenceId,
        metadata,
        deltas: { ar: deltaAr, ap: deltaAp },
        row,
        t,
      });

      return { changed: true, deltaAr, deltaAp };
    });

    // _applyDelta invalidated the cache inside the transaction; do it again
    // after commit so a reader can't re-cache the pre-commit value.
    if (result.changed) await this._invalidateCache(accountId);
    return result;
  }

    // ─────────────────────────────────────────────────────────────────────────────
  // EXPOSURE UPLOAD — SET NET EXPOSURE to an absolute value
  //
  // net = (ar + unbilledCustomer) - (ap + unbilledVendor)
  // Positive net = receivable, negative net = payable.
  //
  // Row-locks the exposure row, computes (target - currentNet) and books it as
  // an adjustment: positive delta -> AR, negative delta -> AP.
  // Unbilled usage is never touched. Re-running with the same value is a no-op.
  // dryRun = true: computes and returns the result, writes nothing.
  // ─────────────────────────────────────────────────────────────────────────────

  async setNetExposure(accountId, netTarget, { referenceId = null, metadata = null, dryRun = false } = {}) {
    if (netTarget === null || netTarget === undefined || String(netTarget).trim() === "") {
      return { changed: false };
    }

    const Account = require("../models/Account");
    const round4  = (n) => +Number(n).toFixed(4);
    const target  = round4(this._parseNet(netTarget, "net exposure"));

    const accountExists = await Account.count({ where: { accountId: String(accountId) } });
    if (!accountExists) {
      throw new Error(`[ExposureService] Account not found: "${accountId}"`);
    }

    const result = await sequelize.transaction(async (t) => {
      const rows = await sequelize.query(
        `SELECT "arExposure", "apExposure",
                "unbilledCustomerUsage", "unbilledVendorUsage"
           FROM account_exposure
          WHERE "accountId" = :accountId
            FOR UPDATE`,
        { replacements: { accountId }, type: QueryTypes.SELECT, transaction: t }
      );

      const r = rows[0] || {};
      const currentAr = parseFloat(r.arExposure)            || 0;
      const currentAp = parseFloat(r.apExposure)            || 0;
      const unbilledC = parseFloat(r.unbilledCustomerUsage) || 0;
      const unbilledV = parseFloat(r.unbilledVendorUsage)   || 0;

      const currentNet = round4(currentAr + unbilledC - currentAp - unbilledV);
      const delta      = round4(target - currentNet);

      if (Math.abs(delta) < 0.00005) {
        return { changed: false, previousNet: currentNet, newNet: currentNet, delta: 0 };
      }

      const deltaAr = delta > 0 ? delta : 0;
      const deltaAp = delta < 0 ? -delta : 0;

      if (dryRun) {
        return { changed: true, dryRun: true, previousNet: currentNet, newNet: target, delta, deltaAr, deltaAp };
      }

      const row = await this._applyDelta(accountId, { ar: deltaAr, ap: deltaAp }, false, t);
      await this._audit({
        accountId,
        eventType: "EXPOSURE_UPLOAD_ADJUSTMENT",
        referenceId,
        metadata: { ...(metadata || {}), mode: "NET", previousNet: currentNet, targetNet: target },
        deltas: { ar: deltaAr, ap: deltaAp },
        row,
        t,
      });

      return { changed: true, previousNet: currentNet, newNet: target, delta, deltaAr, deltaAp };
    });

    // _applyDelta invalidated the cache inside the transaction; do it again
    // after commit so a reader can't re-cache the pre-commit value.
    if (result.changed && !result.dryRun) await this._invalidateCache(accountId);
    return result;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ─────────────────────────────────────────────────────────────────────────────

  _accountWhere(accountOwner) {
    const where = { active: true };
    if (accountOwner) where.accountOwner = accountOwner;
    return where;
  }

  /**
   * Takes raw account rows and returns them enriched with owner name and
   * live exposure. Two bulk queries total (owners + exposure chunks) — no N+1.
   */
  async _attachExposure(accounts) {
    if (!accounts.length) return [];

    const User = require("../models/User");

    // Owner display names
    const ownerIds = [...new Set(accounts.filter((a) => a.accountOwner).map((a) => a.accountOwner))];
    const owners = ownerIds.length
      ? await User.findAll({ where: { id: ownerIds }, attributes: ["id", "first_name", "last_name"], raw: true })
      : [];
    const ownerMap = {};
    owners.forEach((o) => { ownerMap[o.id] = `${o.first_name} ${o.last_name}`; });

    // Live exposure — bulk queries in chunks, keyed by canonical accountId
    const accountIds = accounts.map((a) => String(a.accountId)).filter(Boolean);
    const exposureMap = new Map();
    for (let i = 0; i < accountIds.length; i += this.BULK_CHUNK) {
      const chunk = accountIds.slice(i, i + this.BULK_CHUNK);
      const exposures = await this.getBulkLiveExposure(chunk);
      exposures.forEach((e) => exposureMap.set(String(e.accountId), e));
    }

    return accounts.map((a) => {
      const exposure = exposureMap.get(String(a.accountId)) || {
        arExposure: 0, apExposure: 0,
        unbilledCustomerUsage: 0, unbilledVendorUsage: 0,
        receivableExposure: 0, payableExposure: 0, netExposure: 0,
        lastUsageAggregationAt: null, updatedAt: null,
      };

      const net = Number(exposure.netExposure || 0);

      return {
        id:           a.id,
        accountId:    a.accountId,
        accountName:  a.accountName,
        accountRole:  a.accountRole,
        ownerName:    a.accountOwner ? (ownerMap[a.accountOwner] || "") : "",
        ...exposure,
        netAmount:    +Math.abs(net).toFixed(4),
        netPosition:  net > 0 ? "receivable" : net < 0 ? "payable" : "balanced",
      };
    });
  }

  _parse(value, label) {
    const n = parseFloat(value);
    if (!isFinite(n) || n <= 0) {
      throw new Error(`[ExposureService] Invalid ${label}: "${value}"`);
    }
    return n;
  }

    _parseBalance(value, label) {
    const n = parseFloat(value);
    if (!isFinite(n) || n < 0) {
      throw new Error(`[ExposureService] Invalid ${label}: "${value}"`);
    }
    return n;
  }

    _parseNet(value, label) {
    const n = parseFloat(value);
    if (!isFinite(n) || Math.abs(n) > 1e13) {
      throw new Error(`[ExposureService] Invalid ${label}: "${value}"`);
    }
    return n;
  }

  _buildSummary(row) {
    const ar               = parseFloat(row.arExposure            ?? row.arexposure)            || 0;
    const ap               = parseFloat(row.apExposure            ?? row.apexposure)            || 0;
    const unbilledCustomer = parseFloat(row.unbilledCustomerUsage ?? row.unbilledcustomerusage) || 0;
    const unbilledVendor   = parseFloat(row.unbilledVendorUsage   ?? row.unbilledvendorusage)   || 0;
    const receivable       = ar + unbilledCustomer;
    const payable          = ap + unbilledVendor;

    return {
      accountId:              row.accountId             ?? row.accountid,
      arExposure:             +ar.toFixed(4),
      apExposure:             +ap.toFixed(4),
      unbilledCustomerUsage:  +unbilledCustomer.toFixed(4),
      unbilledVendorUsage:    +unbilledVendor.toFixed(4),
      receivableExposure:     +receivable.toFixed(4),
      payableExposure:        +payable.toFixed(4),
      netExposure:            +(receivable - payable).toFixed(4),
      lastUsageAggregationAt: row.lastUsageAggregationAt ?? row.lastusageaggregationat ?? null,
      updatedAt:              row.updatedAt              ?? row.updatedat,
    };
  }

  async _audit({ accountId, eventType, referenceId, metadata, deltas, row, cdrCount = null, t }) {
    await AccountExposureAudit.create(
      {
        accountId,
        eventType,
        referenceId:                  referenceId ?? null,
        metadata:                     metadata    ?? null,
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
      console.warn("[ExposureService] Cache invalidation failed (non-fatal):", err.message);
    }
  }
}

module.exports = ExposureService;