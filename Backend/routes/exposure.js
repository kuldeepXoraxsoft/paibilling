'use strict';

const { Router } = require('express');

/**
 * Exposure API routes.
 *
 * Mount with: app.use('/api/exposure', require('./routes/exposure')(exposureService))
 *
 * Endpoints:
 *   GET  /api/exposure/:accountId              — live exposure
 *   POST /api/exposure/bulk                    — live exposure for multiple accounts
 *   GET  /api/exposure/:accountId/audit        — audit trail
 *   POST /api/exposure/:accountId/invoice      — record customer invoice (for testing/admin)
 *   POST /api/exposure/:accountId/payment      — record customer payment
 */
module.exports = function createExposureRouter(exposureService) {
  const router = Router();

  // ── GET /api/exposure/:accountId ──────────────────────────────────────────
  router.get('/:accountId', async (req, res) => {
    try {
      const data = await exposureService.getLiveExposure(req.params.accountId);
      if (!data) return res.status(404).json({ error: 'Account not found' });
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[GET /exposure/:accountId]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/exposure/bulk ───────────────────────────────────────────────
  router.post('/bulk', async (req, res) => {
    try {
      const { accountIds } = req.body;
      if (!Array.isArray(accountIds) || accountIds.length === 0) {
        return res.status(400).json({ error: 'accountIds must be a non-empty array' });
      }
      if (accountIds.length > 500) {
        return res.status(400).json({ error: 'Maximum 500 accountIds per request' });
      }
      const data = await exposureService.getBulkLiveExposure(accountIds);
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[POST /exposure/bulk]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── GET /api/exposure/:accountId/audit ───────────────────────────────────
  router.get('/:accountId/audit', async (req, res) => {
    try {
      const { limit = 50, offset = 0, eventType } = req.query;
      const data = await exposureService.getAuditTrail(req.params.accountId, {
        limit:     Math.min(parseInt(limit)  || 50, 500),
        offset:    parseInt(offset) || 0,
        eventType: eventType || null,
      });
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[GET /exposure/:accountId/audit]', err);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  // ── POST /api/exposure/:accountId/invoice ─────────────────────────────────
  // Convenience endpoint — in production this would be called from your invoice service
  router.post('/:accountId/invoice', async (req, res) => {
    try {
      const { amount, referenceId, type = 'customer' } = req.body;
      if (!amount) return res.status(400).json({ error: 'amount is required' });

      if (type === 'customer') {
        await exposureService.onCustomerInvoiceCreated(req.params.accountId, amount, { referenceId });
      } else if (type === 'vendor') {
        await exposureService.onVendorInvoiceCreated(req.params.accountId, amount, { referenceId });
      } else {
        return res.status(400).json({ error: 'type must be customer or vendor' });
      }

      const data = await exposureService.getLiveExposure(req.params.accountId);
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[POST /exposure/:accountId/invoice]', err);
      return res.status(400).json({ error: err.message });
    }
  });

  // ── POST /api/exposure/:accountId/payment ─────────────────────────────────
  router.post('/:accountId/payment', async (req, res) => {
    try {
      const { amount, referenceId, type = 'customer' } = req.body;
      if (!amount) return res.status(400).json({ error: 'amount is required' });

      if (type === 'customer') {
        await exposureService.onCustomerPaymentReceived(req.params.accountId, amount, { referenceId });
      } else if (type === 'vendor') {
        await exposureService.onVendorPaymentSent(req.params.accountId, amount, { referenceId });
      } else {
        return res.status(400).json({ error: 'type must be customer or vendor' });
      }

      const data = await exposureService.getLiveExposure(req.params.accountId);
      return res.json({ success: true, data });
    } catch (err) {
      console.error('[POST /exposure/:accountId/payment]', err);
      return res.status(400).json({ error: err.message });
    }
  });

  return router;
};