const express = require('express');
const router = express.Router();
const multer = require('multer');
const settingsController = require('../controllers/settingsController');
const brandingController = require('../controllers/brandingController');
const { uploadLogo } = require('../services/branding-service');


const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 10 * 1024 * 1024,
  },

  fileFilter: (_req, file, cb) => {
    const fileName = file.originalname.toLowerCase();

    const isCsv =
      file.mimetype === 'text/csv' ||
      fileName.endsWith('.csv');

    const isExcel =
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      fileName.endsWith('.xlsx') ||
      fileName.endsWith('.xls');

    if (!isCsv && !isExcel) {
      return cb(
        new Error('Only CSV, XLS or XLSX files are allowed')
      );
    }

    cb(null, true);
  },
});

const handleCountryCodeUpload = settingsController.handleCountryCodeUpload(upload);

// ─── General settings ──────────────────────────────────────────────────────
router.get('/', settingsController.getSettings);
router.put('/', settingsController.updateSettings);
router.post('/exposure-start', settingsController.setExposureStartAt);

// ─── Billing classes ───────────────────────────────────────────────────────
router.get('/billing-classes', settingsController.getBillingClasses);
router.get('/billing-classes/:tag', settingsController.getBillingClass);
router.put('/billing-classes/:tag', settingsController.updateBillingClass);
router.delete('/billing-classes/:tag', settingsController.deleteBillingClass);
router.post('/billing-classes/:tag/logo', brandingController.adminOnly, uploadLogo, brandingController.uploadBillingClassLogo);
router.delete('/billing-classes/:tag/logo', brandingController.adminOnly, brandingController.deleteBillingClassLogo);

// ─── Retention ──────────────────────────────────────────────────────────────
router.post('/retention/run', settingsController.runRetention);

// ─── Country codes ──────────────────────────────────────────────────────────
router.post('/country-codes/upload', handleCountryCodeUpload, settingsController.uploadCountryCodes);
router.get('/country-codes', settingsController.getCountryCodes);
router.post('/country-codes', settingsController.addCountryCode);
router.delete('/country-codes/:code', settingsController.deleteCountryCode);
router.get( '/country-codes/sample', settingsController.downloadCountryCodeSample );
router.get('/country-codes/download', settingsController.downloadCountryCodes); 


// ─── Test email ─────────────────────────────────────────────────────────────
router.post('/test-email', settingsController.sendTestEmail);

module.exports = router;