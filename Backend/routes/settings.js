const express = require('express');
const router = express.Router();
const multer = require('multer');
const settingsController = require('../controllers/settingsController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const isCsv = file.mimetype === 'text/csv' || file.originalname.toLowerCase().endsWith('.csv');
    if (!isCsv) {
      return cb(new Error('Only CSV files are allowed'));
    }
    cb(null, true);
  },
});

const handleCountryCodeUpload = settingsController.handleCountryCodeUpload(upload);

// ─── General settings ──────────────────────────────────────────────────────
router.get('/', settingsController.getSettings);
router.put('/', settingsController.updateSettings);

// ─── Billing classes ───────────────────────────────────────────────────────
router.get('/billing-classes', settingsController.getBillingClasses);
router.get('/billing-classes/:tag', settingsController.getBillingClass);
router.put('/billing-classes/:tag', settingsController.updateBillingClass);
router.delete('/billing-classes/:tag', settingsController.deleteBillingClass);

// ─── Retention ──────────────────────────────────────────────────────────────
router.post('/retention/run', settingsController.runRetention);

// ─── Country codes ──────────────────────────────────────────────────────────
router.post('/country-codes/upload', handleCountryCodeUpload, settingsController.uploadCountryCodes);
router.get('/country-codes', settingsController.getCountryCodes);
router.post('/country-codes', settingsController.addCountryCode);
router.delete('/country-codes/:code', settingsController.deleteCountryCode);
// router.get('/sample', settingsController.downloadSampleSheet);


// ─── Test email ─────────────────────────────────────────────────────────────
router.post('/test-email', settingsController.sendTestEmail);

module.exports = router;