// scripts/backfill-missing-invoices.js
"use strict";

const sequelize = require("../config/db");
const { QueryTypes } = require("sequelize");
const Invoice = require("../models/Invoice");
const VendorInvoice = require("../models/Vendorinvoice");
const Account = require("../models/Account");
const ExposureService = require("../services/ExposureService");
const connection = require("../redis/connection");

const exposureService = new ExposureService(connection);

async function getProcessedReferenceIds(eventTypes) {
  const rows = await sequelize.query(
    `SELECT DISTINCT "referenceId"
     FROM account_exposure_audit
     WHERE "eventType" IN (:eventTypes)
       AND "referenceId" IS NOT NULL`,
    { replacements: { eventTypes }, type: QueryTypes.SELECT }
  );
  return new Set(rows.map((r) => String(r.referenceId)));
}

async function backfillCustomerInvoices() {
  console.log("\n=== Customer Invoices ===");

  const processedIds = await getProcessedReferenceIds([
    "CUSTOMER_INVOICE_CREATED",
    "CUSTOMER_INVOICE_REVERSED",
  ]);

  // No status filter — the Invoice model's enum is only
  // pending/sent/paid/overdue (no "cancelled"/"draft"), and a row existing
  // in the table IS the definition of "live" here, since delete performs a
  // hard destroy() (see deleteInvoiceWithBillingRestore in invoiceController.js).
  const invoices = await Invoice.findAll({
    order: [["invoiceDate", "ASC"]],
    raw: true,
  });

  console.log(`Total customer invoices: ${invoices.length}`);

  const missing = invoices.filter((inv) => !processedIds.has(String(inv.id)));
  console.log(`Missing from exposure system: ${missing.length}`);

  let ok = 0, fail = 0;

  for (const invoice of missing) {
    try {
      if (!invoice.customerCode) {
        console.warn(`Skipping invoice ${invoice.id} — no customerCode`);
        fail++;
        continue;
      }

      const account = await Account.findOne({
        where: { customerCode: invoice.customerCode },
        raw: true,
      });

      if (!account) {
        console.warn(`Skipping invoice ${invoice.id} — no account found for customerCode ${invoice.customerCode}`);
        fail++;
        continue;
      }

      const arAmount = Number(invoice.totalAmount);
      const usageAmount = Number(invoice.subtotal);

      if (!isFinite(arAmount) || arAmount <= 0) {
        console.warn(`Skipping invoice ${invoice.id} — invalid totalAmount: ${invoice.totalAmount}`);
        fail++;
        continue;
      }

      await exposureService.onCustomerInvoiceCreated(
        account.accountId,
        arAmount,
        {
          usageAmount: isFinite(usageAmount) && usageAmount > 0 ? usageAmount : arAmount,
          referenceId: String(invoice.id),
          metadata: { backfill: true, backfilledAt: new Date().toISOString() },
        },
      );

      console.log(`✓ Backfilled invoice ${invoice.id} (account: ${account.accountId}, amount: ${arAmount})`);
      ok++;
    } catch (err) {
      console.error(`✗ Failed invoice ${invoice.id}:`, err.message);
      fail++;
    }
  }

  console.log(`Customer invoices: ${ok} succeeded, ${fail} failed/skipped`);
}

async function backfillVendorInvoices() {
  console.log("\n=== Vendor Invoices ===");

  const processedIds = await getProcessedReferenceIds([
    "VENDOR_INVOICE_CREATED",
    "VENDOR_INVOICE_REVERSED",
  ]);

  // No status filter — the VendorInvoice model's enum is only
  // pending/paid/disputed (no "cancelled"), same reasoning as above.
  const vendorInvoices = await VendorInvoice.findAll({
    order: [["createdAt", "ASC"]],
    raw: true,
  });

  console.log(`Total vendor invoices: ${vendorInvoices.length}`);

  const missing = vendorInvoices.filter((inv) => !processedIds.has(String(inv.id)));
  console.log(`Missing from exposure system: ${missing.length}`);

  let ok = 0, fail = 0;

  for (const invoice of missing) {
    try {
      if (!invoice.vendorCode) {
        console.warn(`Skipping vendor invoice ${invoice.id} — no vendorCode`);
        fail++;
        continue;
      }

      const account = await Account.findOne({
        where: { vendorCode: invoice.vendorCode },
        raw: true,
      });

      if (!account) {
        console.warn(`Skipping vendor invoice ${invoice.id} — no account found for vendorCode ${invoice.vendorCode}`);
        fail++;
        continue;
      }

      // Net of credit notes — matches how SOA/exports already compute vendor
      // invoice totals elsewhere (reportController's generateSOAExcelBuffer).
      const apAmount = Number(invoice.grandTotal || 0) - Number(invoice.creditNoteAmount || 0);

      if (!isFinite(apAmount) || apAmount <= 0) {
        console.warn(`Skipping vendor invoice ${invoice.id} — invalid net amount: ${apAmount}`);
        fail++;
        continue;
      }

      await exposureService.onVendorInvoiceCreated(
        account.accountId,
        apAmount,
        {
          // No separate "usage" field distinct from billed amount is tracked
          // on VendorInvoice in the current schema, so usageAmount defaults
          // to apAmount (same behavior as if tax/credit adjustments were 0).
          referenceId: String(invoice.id),
          metadata: { backfill: true, backfilledAt: new Date().toISOString() },
        },
      );

      console.log(`✓ Backfilled vendor invoice ${invoice.id} (account: ${account.accountId}, amount: ${apAmount})`);
      ok++;
    } catch (err) {
      console.error(`✗ Failed vendor invoice ${invoice.id}:`, err.message);
      fail++;
    }
  }

  console.log(`Vendor invoices: ${ok} succeeded, ${fail} failed/skipped`);
}

async function main() {
  await backfillCustomerInvoices();
  await backfillVendorInvoices();
  console.log("\nDone.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Backfill script crashed:", err);
  process.exit(1);
});