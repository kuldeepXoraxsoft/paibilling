const { Worker } = require("bullmq");
const connection = require("../redis/connection");
const Invoice = require("../models/Invoice");
const InvoiceItem = require("../models/InvoiceItem");
const EmailService = require("../services/EmailService");
const { getGlobalSettings } = require("../services/system-settings");
const {
  generateInvoicePDFBuffer,
  resolveInvoiceAccount,
} = require("../controllers/Billingcontroller");

const logger = require("../utils/logger");

const worker = new Worker(
  "invoice-email",
  async (job) => {
    const {
      invoiceId,
      recipients: recipientsOverride,
      cc: ccOverride,
    } = job.data;

    logger.debug("Processing invoice email job", {
      jobId: job.id,
      invoiceId,
    });

    const [globalSettings, invoice] = await Promise.all([
      getGlobalSettings(),
      Invoice.findByPk(invoiceId, {
        include: [{ model: InvoiceItem, as: "items" }],
      }),
    ]);

    if (!invoice) {
      throw new Error(`Invoice ${invoiceId} not found`);
    }

    const billingEmailRaw = String(
      globalSettings.billingSmtpEmail || ""
    ).trim();

    const [pdfBuffer, account] = await Promise.all([
      generateInvoicePDFBuffer(invoice),
      resolveInvoiceAccount(invoice),
    ]);

    const recipients =
      Array.isArray(recipientsOverride) &&
      recipientsOverride.length > 0
        ? recipientsOverride
        : EmailService.getBillingRecipients(account || {}, invoice);

    if (!recipients.length) {
      throw new Error("No recipient email configured");
    }

    const cc =
      Array.isArray(ccOverride) && ccOverride.length > 0
        ? [...ccOverride]
        : [];

    cc.push(billingEmailRaw);

    if (!ccOverride?.length) {
      const contactEmail = String(
        account?.contactPersonEmail || ""
      ).trim();

      if (
        contactEmail &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) &&
        !recipients
          .map((e) => e.toLowerCase())
          .includes(contactEmail.toLowerCase())
      ) {
        cc.push(contactEmail);
      }
    }

    await EmailService.sendInvoiceWithAttachment(
      recipients,
      invoice,
      pdfBuffer,
      cc
    );

    const updates = { sentDate: Date.now() };
    if (String(invoice.status || "").toLowerCase() !== "paid") {
      updates.status = "sent";
    }
    await invoice.update(updates);

    logger.debug("Invoice email sent successfully", {
      invoiceId,
      sentTo: recipients,
      cc,
      sentDate: updates.sentDate,
    });

    return {
      invoiceId,
      sentTo: recipients,
      cc,
      sentDate: updates.sentDate,
    };
  },
  {
    connection,
    concurrency: 1, // equivalent to process(1)
  }
);

worker.on("completed", (job) => {
  logger.info("Invoice email job completed", {
    jobId: job.id,
    invoiceId: job.data.invoiceId,
  });
});

worker.on("failed", (job, err) => {
  logger.error("Invoice email job failed", {
    jobId: job?.id,
    invoiceId: job?.data?.invoiceId,
    error: err.message,
    stack: err.stack,
  });
});

worker.on("error", (err) => {
  logger.error("Worker error", {
    error: err.message,
    stack: err.stack,
  });
});

logger.info("[invoiceEmailWorker] Running — concurrency 1");