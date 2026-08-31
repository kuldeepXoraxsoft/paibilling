const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { ensureDirSync } = require('../config/storage');
const controller = require('../controllers/ratesController');
const injectRateType = require('../middleware/injectRateType');

const rateType = injectRateType('vendor');

// Own upload directory — kept separate from customer_rates uploads.
const vendorRatesUploadDir = path.join(__dirname, '../uploads/vendor_rates');

const vendorRatesStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDirSync(vendorRatesUploadDir);
    cb(null, vendorRatesUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.xlsx', '.xls', '.csv'].includes(ext) ? ext : '.xlsx';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${safeExt}`);
  },
});

const vendorRatesUpload = multer({
  storage: vendorRatesStorage,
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

// rateType middleware runs AFTER multer here too — same reason as the
// customer route (multer rebuilds req.body from multipart fields).
router.post('/upload', vendorRatesUpload.single('file'), rateType, controller.uploadRates);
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

// No send-email route — vendor is the source of these rates, nothing to
// email back to them. (If hit anyway via a stray call, controller itself
// also 400s on rateType==='vendor' as a second layer of defense.)

router.get('/upload-history', rateType, controller.getUploadHistory);
router.get('/upload-history/:id/download', controller.downloadUploadedRateSheet);

module.exports = router;