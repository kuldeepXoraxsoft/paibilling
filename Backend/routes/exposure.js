"use strict";

const { Router } = require("express");
const {
  getAllAccountsExposure,
  getLiveExposure,
  getBulkLiveExposure,
  getAuditTrail,
  getExposureHistory,
  exportExposure,
  recordInvoice,
  recordPayment,
} = require("../controllers/ExposureController");

const router = Router();

router.get("/", getAllAccountsExposure);
router.post("/bulk", getBulkLiveExposure);
router.post("/export", exportExposure);   

router.get("/:accountId", getLiveExposure);
router.get("/:accountId/audit", getAuditTrail);
router.get("/:accountId/history", getExposureHistory);

router.post("/:accountId/invoice", recordInvoice);
router.post("/:accountId/payment", recordPayment);

module.exports = router;