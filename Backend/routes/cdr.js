const express = require('express');
const router = express.Router();
const cdrController = require('../controllers/cdrController');
const reportController = require('../controllers/reports.controller');

// Get CDR total count (fast and memory-safe for dashboards/settings)
router.get('/count', cdrController.getCdrCount);

// Download CDRs as CSV for a given time period (admin only)
router.get('/export', cdrController.exportCdrCsv);

router.get('/missing-gateways', (req, res, next) => {
  req.body = { ...req.query };
  reportController.missingGatewayReport(req, res, next);
});

// Get all CDRs (paginated)
router.get('/', cdrController.listCdrs);

// Upload multiple CDRs (bulk create)
router.post('/bulk', cdrController.bulkCreateCdrs);

// Create single CDR
router.post('/', cdrController.createCdr);

// Update CDR
router.put('/:id', cdrController.updateCdr);

// Delete CDR
router.delete('/:id', cdrController.deleteCdr);

module.exports = router;