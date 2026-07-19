const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { ensureDirSync } = require('../config/storage');
const controller = require('../controllers/customerRatesController');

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

// Upload a new rate sheet (optionally pass sendEmail=true in the body to notify immediately)
router.post('/upload', customerRatesUpload.single('file'), controller.uploadRates);

// List / fetch
router.get('/', controller.listRates);
router.get('/history/:accountId', controller.getHistory);
router.get('/:accountId/:trunk/changes', controller.getChanges);
router.get('/:id', controller.getRateById);

// Mutations
router.put('/:id', controller.updateRates);
router.post('/:id/revert', controller.revertRate);
router.delete('/:id', controller.deleteRate);
router.patch("/:id/rate", controller.patchSingleRate);
router.delete("/:id/rate", controller.deleteSingleRate);

// Email
router.post('/:accountId/:trunk/send-email', controller.sendRatesEmail);

module.exports = router;