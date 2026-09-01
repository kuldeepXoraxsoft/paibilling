const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { ensureDirSync } = require('../config/storage');
const controller = require('../controllers/ratesController');
const injectRateType = require('../middleware/injectRateType');

const rateType = injectRateType('customer');

// Configure upload directory for customer rates Excel files
const customerRatesUploadDir = path.join(__dirname, '../uploads/customer_rates');

const customerRatesStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDirSync(customerRatesUploadDir);
    cb(null, customerRatesUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.xlsx', '.xls', '.csv'].includes(ext) ? ext : '.xlsx';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${safeExt}`);
  },
});

const customerRatesUpload = multer({
  storage: customerRatesStorage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!['.xlsx', '.xls', '.csv'].includes(ext)) {
      return cb(new Error('Invalid file type. Allowed: XLSX, XLS, CSV'));
    }
    cb(null, true);
  },
});

// NOTE: rateType middleware runs AFTER multer here — multer reconstructs
// req.body from the multipart form fields, which would wipe out anything
// set on req.body beforehand.
router.post('/upload', customerRatesUpload.single('file'), rateType, controller.uploadRates);
router.post('/', rateType, controller.createRate);

router.get('/', rateType, controller.listActiveRates);
router.get('/export', rateType, controller.exportRates);
router.get('/sample', controller.downloadSampleSheet);

router.get('/history/:accountId/:areaPrefix', rateType, controller.getHistory);
router.get('/:accountId/:trunk/changes', rateType, controller.getChanges);

router.patch('/rate/bulk', rateType, controller.patchRates);
router.patch('/rate/bulk-common', rateType, controller.bulkCommonUpdateRates);
router.delete('/rate/bulk', rateType, controller.deleteRates);
router.patch('/:id/rate', rateType, controller.patchRates);
router.delete('/:id/rate', rateType, controller.deleteRates);

// Email — customer only, kept here as before.
router.post('/:accountId/:trunk/send-email', rateType, controller.sendRatesEmail);

router.get('/upload-history', rateType, controller.getUploadHistory);
router.get('/upload-history/:id/download', controller.downloadUploadedRateSheet);

router.get('/billing-exceptions/default', controller.getDefaultBillingExceptions);

module.exports = router;