const Customer = require('../models/Account');
const { Op } = require('sequelize');
const logger = require('../utils/logger');
const accountsController = require('./accountController');
const {
  MAX_ROWS,
  loadLookups,
  buildTemplate,
  parseWorkbook,
  buildAccountPayloads,
} = require('../services/accountBulkTemplate');

const { prepareAccountForCreate, validateAccountPayload, formatDbError } = accountsController.internals;

exports.downloadTemplate = async (req, res) => {
  try {
    const buffer = await buildTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', 'attachment; filename="account_bulk_upload_template.xlsx"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(Buffer.from(buffer));
  } catch (err) {
    logger.error('Failed to generate account template', { error: err.message, stack: err.stack });
    res.status(500).json({ error: 'Could not generate template' });
  }
};

exports.uploadAccounts = async (req, res) => {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ error: 'Excel file is required' });
    }

    let rows;
    try {
      rows = await parseWorkbook(req.file.buffer);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }

    if (rows.length === 0) return res.status(400).json({ error: 'Sheet has no data rows' });
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Maximum ${MAX_ROWS} accounts per upload` });
    }

    const lookups = await loadLookups();
    const { accounts, errors: parseErrors } = buildAccountPayloads(rows, lookups, req.user?.id ?? null);

    const errors = [...parseErrors];
    const created = [];
    const candidates = [];
    const seenEmails = new Set();

    // Single create wala hi pipeline: prepare -> validate
    for (const { row, data: raw } of accounts) {
      try {
        const data = prepareAccountForCreate(raw);

        const validationError = validateAccountPayload(data);
        if (validationError) {
          errors.push({ row, name: raw.accountName, error: validationError });
          continue;
        }

        const emailKey = String(data.email).trim().toLowerCase();
        if (seenEmails.has(emailKey)) {
          errors.push({ row, name: raw.accountName, error: 'Duplicate email in file' });
          continue;
        }
        seenEmails.add(emailKey);
        candidates.push({ row, data });
      } catch (err) {
        errors.push({ row, name: raw.accountName, error: err.message });
      }
    }

    // DB duplicate emails: ek hi query
    let toCreate = candidates;
    if (candidates.length > 0) {
      const existing = await Customer.findAll({
        where: { email: { [Op.in]: candidates.map((c) => c.data.email) } },
        attributes: ['email'],
        raw: true,
      });
      const existingEmails = new Set(existing.map((e) => String(e.email).toLowerCase()));

      toCreate = [];
      for (const c of candidates) {
        if (existingEmails.has(String(c.data.email).toLowerCase())) {
          errors.push({ row: c.row, name: c.data.accountName, error: 'Account Email already exists' });
        } else {
          toCreate.push(c);
        }
      }
    }

    // Sequential create (parallel nahi): auto-generated IDs/codes collide na karein
    for (const { row, data } of toCreate) {
      try {
        const account = await Customer.create(data);
        created.push({ row, id: account.id, accountId: account.accountId, accountName: account.accountName });
      } catch (err) {
        errors.push({ row, name: data.accountName, error: formatDbError(err) });
      }
    }

    errors.sort((a, b) => a.row - b.row);

    return res.json({
      success: true,
      createdCount: created.length,
      failedCount: errors.length,
      created,
      errors,
    });
  } catch (err) {
    logger.error('Bulk account upload failed', { error: err.message, stack: err.stack });
    return res.status(500).json({ error: 'Bulk upload failed' });
  }
};