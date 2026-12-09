const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const {
  accountDocumentUploadDir,
  ensureDirSync,
} = require('../config/storage');
const accountController = require('../controllers/accountController');
const accountBulkController = require('../controllers/accountBulkController');

// ─── Account documents upload (disk) ─────────────────────────────────────────

const accountDocMaxFileSizeMb = Math.max(1, Number(process.env.MAX_ACCOUNT_DOCUMENT_FILE_MB));
const accountDocMaxFileSize = accountDocMaxFileSizeMb * 1024 * 1024;
const accountDocAllowedExtensions = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx', '.xls', '.xlsx',
]);

const accountDocStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    ensureDirSync(accountDocumentUploadDir);
    cb(null, accountDocumentUploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = accountDocAllowedExtensions.has(ext) ? ext : '';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${safeExt}`);
  },
});

const accountDocUpload = multer({
  storage: accountDocStorage,
  limits: {
    fileSize: accountDocMaxFileSize,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!accountDocAllowedExtensions.has(ext)) {
      return cb(new Error('Invalid document type. Allowed: PDF, PNG, JPG, DOC, DOCX, XLS, XLSX'));
    }
    cb(null, true);
  },
});

const handleAccountDocUpload = (req, res, next) => {
  accountDocUpload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `File too large. Max allowed is ${accountDocMaxFileSizeMb}MB.` });
    }
    return res.status(400).json({ error: err.message || 'Invalid document upload request.' });
  });
};

// ─── Bulk account upload (memory, .xlsx only) ────────────────────────────────

const BULK_MAX_FILE_MB = 5;

const bulkExcelUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: BULK_MAX_FILE_MB * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.xlsx') {
      return cb(new Error('Invalid file type. Upload the .xlsx template.'));
    }
    cb(null, true);
  },
});

const handleBulkExcelUpload = (req, res, next) => {
  bulkExcelUpload.single('file')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `File too large. Max allowed is ${BULK_MAX_FILE_MB}MB.` });
    }
    return res.status(400).json({ error: err.message || 'Invalid bulk upload request.' });
  });
};

// ─── SEARCH / STATS ROUTES (FIRST) ───────────────────────────────────────────

router.get('/stats/summary', accountController.getStatsSummary);
router.get('/search/autocomplete', accountController.searchAutocomplete);

// ─── BULK ROUTES (must stay BEFORE '/:id') ───────────────────────────────────

router.get('/bulk-template', accountBulkController.downloadTemplate);
router.post('/bulk-upload', handleBulkExcelUpload, accountBulkController.uploadAccounts);

// ─── LOOKUP ROUTES ───────────────────────────────────────────────────────────

router.get('/lookup/:accountId', accountController.lookupByAccountId);
router.get('/customer/:customerCode', accountController.lookupByCustomerCode);
router.get('/vendor/:vendorCode', accountController.lookupByVendorCode);

// ─── MAIN LIST API ───────────────────────────────────────────────────────────

router.get('/', accountController.getAccounts);

// ─── SINGLE ACCOUNT ──────────────────────────────────────────────────────────

router.get('/:id', accountController.getAccountById);

// ─── Documents ───────────────────────────────────────────────────────────────

router.post('/:id/documents', handleAccountDocUpload, accountController.uploadDocument);
router.delete('/:id/documents/:documentId', accountController.deleteDocument);
router.get('/:id/documents/:documentId/download', accountController.downloadDocument);
router.get('/:id/documents/:documentId/view', accountController.viewDocument);

// ─── Create / update / delete ────────────────────────────────────────────────

router.post('/', accountController.createAccount);
router.put('/:id', accountController.updateAccount);
router.delete('/:id', accountController.deleteAccount);

module.exports = router;