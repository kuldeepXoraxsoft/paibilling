const { Op } = require('sequelize');
const sequelize = require('../models/db');
const CDR = require('../models/CDR');
const Account = require('../models/Account');
const { createNotification } = require('../services/notification-service');
const logger = require('../utils/logger');

/* ===================== AUTH HELPERS ===================== */

const trimmedEq = (column, value) =>
  sequelize.where(sequelize.fn('TRIM', sequelize.col(column)), {
    [Op.eq]: String(value).trim(),
  });

const normalizeAuthType = (value) => {
  const v = String(value || '').trim().toLowerCase();
  return v === 'ip' || v === 'custom' ? v : null;
};

const normalizeAuthValues = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v || '').trim()).filter(Boolean))];
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [...new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean))];
        }
      } catch (_error) {
        // Fall through to comma-delimited parsing.
      }
    }
    return [...new Set(trimmed.split(',').map((v) => v.trim()).filter(Boolean))];
  }
  if (value == null) return [];
  const single = String(value).trim();
  return single ? [single] : [];
};

const buildConditionsFromAuth = (account, vendorSide = false) => {
  const or = [];
  const authType = normalizeAuthType(
    vendorSide ? account.vendorauthenticationType : account.customerauthenticationType,
  );
  const authValues = normalizeAuthValues(
    vendorSide ? account.vendorauthenticationValue : account.customerauthenticationValue,
  );

  if (authType === 'ip' && authValues.length > 0) {
    authValues.forEach((value) => {
      or.push(trimmedEq(vendorSide ? 'calleeip' : 'callerip', value));
    });
  }

  if (authType === 'custom' && authValues.length > 0) {
    authValues.forEach((value) => {
      const v = String(value).trim();
      if (!v) return;
      if (vendorSide) {
        or.push(trimmedEq('agentaccount', v));
        or.push(trimmedEq('agentname', v));
      } else {
        or.push(trimmedEq('customeraccount', v));
        or.push(trimmedEq('customername', v));
      }
    });
  }

  // Legacy fallback when auth is not configured.
  if (or.length === 0 && authType !== 'ip' && authType !== 'custom') {
    if (vendorSide) {
      const vCode = account.vendorCode || account.gatewayId;
      if (vCode) or.push(trimmedEq('agentaccount', vCode));
    } else {
      const cCode = account.customerCode || account.gatewayId;
      if (cCode) or.push(trimmedEq('customeraccount', cCode));
    }
  }

  return or;
};

const normalizeRole = (role) =>
  String(role || '').trim().toLowerCase().replace(/[\s_]+/g, '-');

const normalizeCdrSide = (side) => {
  const v = String(side || 'all').trim().toLowerCase();
  if (v === 'customer' || v === 'vendor' || v === 'all') return v;
  return null;
};

const toCsvValue = (value) => {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

/* ===================== CONTROLLERS ===================== */

// GET /cdr/count — fast, memory-safe count for dashboards/settings
exports.getCdrCount = async (_req, res) => {
  try {
    const count = await CDR.count();
    res.json({ count });
  } catch (err) {
    logger.error('CDR stats query failed:', err.message);
    return res.json({
      totalCalls: 0,
      totalDuration: 0,
      totalRevenue: 0,
      totalTax: 0,
      answeredCalls: 0,
      degraded: true,
    });
  }
};

// GET /cdr/export — download CDRs as CSV for a given time period (admin only)
exports.exportCdrCsv = async (req, res) => {
  try {
    if (normalizeRole(req.user?.role) !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }

    const accountId = String(req.query.accountId || '').trim();
    const cdrSide = normalizeCdrSide(req.query.cdrSide);
    const startTime = String(req.query.startTime || '').trim();
    const endTime = String(req.query.endTime || '').trim();

    if (!cdrSide)
      return res.status(400).json({ error: 'cdrSide must be one of: all, customer, vendor' });
    if (!startTime || !endTime)
      return res.status(400).json({ error: 'startTime and endTime are required' });

    const startTs = Number(new Date(startTime).getTime());
    const endTs = Number(new Date(endTime).getTime());

    if (!Number.isFinite(startTs) || !Number.isFinite(endTs))
      return res.status(400).json({ error: 'Invalid startTime or endTime' });
    if (startTs > endTs)
      return res.status(400).json({ error: 'startTime cannot be greater than endTime' });

    // starttime is a plain BIGINT column — use it directly so the
    // idx_cdr_starttime_ms index applies (no CASE/regex wrapping).
    const where = {
      [Op.and]: [
        { starttime: { [Op.between]: [Math.trunc(startTs), Math.trunc(endTs)] } },
      ],
    };

    if (cdrSide === 'customer') {
      where[Op.and].push(
        sequelize.literal("NULLIF(TRIM(COALESCE(\"CDR\".\"customeraccount\", '')), '') IS NOT NULL"),
      );
    }
    if (cdrSide === 'vendor') {
      where[Op.and].push(
        sequelize.literal("NULLIF(TRIM(COALESCE(\"CDR\".\"agentaccount\", '')), '') IS NOT NULL"),
      );
    }

    if (accountId && accountId !== 'all') {
      let account = null;
      if (!Number.isNaN(Number(accountId))) account = await Account.findByPk(Number(accountId));
      if (!account) {
        account = await Account.findOne({
          where: { [Op.or]: [{ accountId }, { customerCode: accountId }, { vendorCode: accountId }] },
        });
      }
      if (!account) return res.status(404).json({ error: 'Account not found for accountId' });

      const accountConditions = [];
      const role = account.accountRole || 'customer';
      if ((role === 'customer' || role === 'both') && cdrSide !== 'vendor')
        accountConditions.push(...buildConditionsFromAuth(account, false));
      if ((role === 'vendor' || role === 'both') && cdrSide !== 'customer')
        accountConditions.push(...buildConditionsFromAuth(account, true));
      if (accountConditions.length === 0)
        return res.status(400).json({ error: 'No valid CDR mapping found for selected account' });
      where[Op.and].push({ [Op.or]: accountConditions });
    }

    const excludedColumns = new Set(['id', 'source_file', 'createdAt', 'updatedAt']);
    const attributes = Object.keys(CDR.rawAttributes).filter((col) => !excludedColumns.has(col));
    const fileStart = new Date(startTs).toISOString().replace(/[:.]/g, '-');
    const fileEnd = new Date(endTs).toISOString().replace(/[:.]/g, '-');
    const fileName = `cdrs_${fileStart}_to_${fileEnd}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Cache-Control', 'no-store');

    let isClosed = false;
    req.on('close', () => {
      isClosed = true;
    });
    res.write(`${attributes.join(',')}\n`);

    const limit = 5000;
    let offset = 0;
    while (!isClosed) {
      const rows = await CDR.findAll({ where, attributes, order: [['id', 'ASC']], limit, offset, raw: true });
      if (!rows.length) break;
      for (const row of rows) {
        if (isClosed) break;
        res.write(`${attributes.map((key) => toCsvValue(row[key])).join(',')}\n`);
      }
      offset += rows.length;
    }

    if (!isClosed && !res.writableEnded) res.end();
  } catch (err) {
    if (!res.headersSent) return res.status(500).json({ error: err.message });
    if (!res.writableEnded) res.end();
  }
};

// GET /cdr — list CDRs (paginated)
exports.listCdrs = async (req, res) => {
  try {
    const limit = Math.max(1, Math.min(5000, Number(req.query.limit) || 1000));
    const page = Math.max(1, Number(req.query.page) || 1);
    const offset = (page - 1) * limit;
    const cdrs = await CDR.findAll({ order: [['createdAt', 'DESC']], limit, offset });
    res.json(cdrs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /cdr/bulk — upload multiple CDRs
exports.bulkCreateCdrs = async (req, res) => {
  try {
    logger.log('Received bulk CDR upload request');
    logger.log('Number of records:', req.body.length);
    logger.log('First record sample:', req.body[0]);

    const cdrs = await CDR.bulkCreate(req.body, { validate: true, ignoreDuplicates: true });
    logger.log(`Successfully created ${cdrs.length} CDRs`);

    await createNotification({
      title: 'CDR file processed',
      message: `${cdrs.length} CDR records were uploaded successfully.`,
      type: 'success',
      category: 'cdr',
      metadata: { count: cdrs.length },
    });

    res.status(201).json({ message: `${cdrs.length} CDRs uploaded successfully`, count: cdrs.length });
  } catch (err) {
    logger.error('Error creating CDRs:', err.message);
    res.status(400).json({ error: err.message });
  }
};

// POST /cdr — create a single CDR
exports.createCdr = async (req, res) => {
  try {
    const cdr = await CDR.create(req.body);
    await createNotification({
      title: 'CDR created',
      message: `CDR ${cdr.id} was created.`,
      type: 'info',
      category: 'cdr',
      metadata: { cdrId: cdr.id },
    });
    res.status(201).json(cdr);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

// PUT /cdr/:id
exports.updateCdr = async (req, res) => {
  try {
    const cdr = await CDR.findByPk(req.params.id);
    if (!cdr) return res.status(404).json({ error: 'CDR not found' });
    await cdr.update(req.body);
    res.json(cdr);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

// DELETE /cdr/:id
exports.deleteCdr = async (req, res) => {
  try {
    const cdr = await CDR.findByPk(req.params.id);
    if (!cdr) return res.status(404).json({ error: 'CDR not found' });
    await cdr.destroy();
    res.json({ message: 'CDR deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Exported for reuse/testing
exports._internal = {
  trimmedEq,
  normalizeAuthType,
  normalizeAuthValues,
  buildConditionsFromAuth,
  normalizeRole,
  normalizeCdrSide,
  toCsvValue,
};