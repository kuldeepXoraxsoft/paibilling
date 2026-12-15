"use strict";

const { Router } = require("express");
const multer = require("multer");
const path = require("path");
const {
  getAllAccountsExposure,
  getLiveExposure,
  getBulkLiveExposure,
  getAuditTrail,
  getExposureHistory,
  exportExposure,
  downloadUploadTemplate,
  uploadExposure,
  recordInvoice,
  recordPayment,
} = require("../controllers/exposureController");

// ─── Exposure upload (memory, .xlsx only) ────────────────────────────────────

const EXPOSURE_UPLOAD_MAX_MB = 5;

const exposureUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: EXPOSURE_UPLOAD_MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname || "").toLowerCase() !== ".xlsx") {
      return cb(new Error("Invalid file type. Upload the .xlsx template."));
    }
    cb(null, true);
  },
});

const handleExposureUpload = (req, res, next) =>
  exposureUpload.single("file")(req, res, (err) => {
    if (!err) return next();
    const message =
      err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
        ? `File too large. Max allowed is ${EXPOSURE_UPLOAD_MAX_MB}MB.`
        : err.message || "Invalid upload request.";
    return res.status(400).json({ success: false, error: message, message });
  });

const router = Router();

// ─── Static routes (must stay BEFORE '/:accountId') ──────────────────────────

router.get("/upload-template", downloadUploadTemplate);
router.post("/upload", handleExposureUpload, uploadExposure);

router.get("/", getAllAccountsExposure);
router.post("/bulk", getBulkLiveExposure);
router.post("/export", exportExposure);

// ─── Per-account routes ──────────────────────────────────────────────────────

router.get("/:accountId", getLiveExposure);
router.get("/:accountId/audit", getAuditTrail);
router.get("/:accountId/history", getExposureHistory);

router.post("/:accountId/invoice", recordInvoice);
router.post("/:accountId/payment", recordPayment);

module.exports = router;