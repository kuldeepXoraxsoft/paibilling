// scripts/backfill-missing-payments.js
"use strict";

const { Op } = require("sequelize");
const sequelize = require("../config/db");
const { QueryTypes } = require("sequelize");
const Payment = require("../models/Payment");
const ExposureService = require("../services/ExposureService");
const connection = require("../redis/connection");

const exposureService = new ExposureService(connection);

async function backfillMissingPayments() {
  // Step 1: Get all payments from the Payment table
  const allPayments = await Payment.findAll({
    order: [["paymentDate", "ASC"]],
    raw: true,
  });

  console.log(`Total payments in DB: ${allPayments.length}`);

  if (allPayments.length === 0) {
    console.log("No payments found — nothing to do.");
    process.exit(0);
  }

  // Step 2: Get referenceIds that are ALREADY in the audit table for
  // payment-type events, so we know which payments were already processed
  // by ExposureService (real-time, at creation time).
  const paymentEventTypes = [
    "CUSTOMER_PAYMENT_RECEIVED",
    "VENDOR_PAYMENT_SENT",
  ];

  const existingAuditRows = await sequelize.query(
    `SELECT DISTINCT "referenceId"
     FROM account_exposure_audit
     WHERE "eventType" IN (:eventTypes)
       AND "referenceId" IS NOT NULL`,
    { replacements: { eventTypes: paymentEventTypes }, type: QueryTypes.SELECT }
  );

  const processedReferenceIds = new Set(existingAuditRows.map((r) => String(r.referenceId)));

  console.log(`Payments already processed (found in audit trail): ${processedReferenceIds.size}`);

  // Step 3: Filter to only payments NOT yet in the audit trail
  const missingPayments = allPayments.filter(
    (p) => !processedReferenceIds.has(String(p.id))
  );

  console.log(`Payments missing from exposure system: ${missingPayments.length}`);

  if (missingPayments.length === 0) {
    console.log("Nothing to backfill — all payments already reflected in exposure.");
    process.exit(0);
  }

  // Step 4: Backfill each missing payment
  let successCount = 0;
  let failCount = 0;

  for (const payment of missingPayments) {
    try {
      if (!payment.accountId) {
        console.warn(`Skipping payment ${payment.id} — no accountId set`);
        failCount++;
        continue;
      }

      const amount = Number(payment.amount);
      if (!isFinite(amount) || amount <= 0) {
        console.warn(`Skipping payment ${payment.id} — invalid amount: ${payment.amount}`);
        failCount++;
        continue;
      }

      if (payment.paymentDirection === "inbound") {
        await exposureService.onCustomerPaymentReceived(
          String(payment.accountId),
          amount,
          {
            referenceId: String(payment.id),
            metadata: { backfill: true, backfilledAt: new Date().toISOString() },
          },
        );
      } else if (payment.paymentDirection === "outbound") {
        await exposureService.onVendorPaymentSent(
          String(payment.accountId),
          amount,
          {
            referenceId: String(payment.id),
            metadata: { backfill: true, backfilledAt: new Date().toISOString() },
          },
        );
      } else {
        console.warn(`Skipping payment ${payment.id} — unknown paymentDirection: ${payment.paymentDirection}`);
        failCount++;
        continue;
      }

      console.log(`✓ Backfilled payment ${payment.id} (account: ${payment.accountId}, direction: ${payment.paymentDirection}, amount: ${amount})`);
      successCount++;
    } catch (err) {
      console.error(`✗ Failed to backfill payment ${payment.id}:`, err.message);
      failCount++;
    }
  }

  console.log(`\nBackfill complete: ${successCount} succeeded, ${failCount} failed/skipped`);
  process.exit(0);
}

backfillMissingPayments().catch((err) => {
  console.error("Backfill script crashed:", err);
  process.exit(1);
});