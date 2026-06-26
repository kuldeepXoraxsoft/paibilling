  const { invoiceEmailQueue }              = require("../queues/invoiceQueue");
  const Invoice                            = require("../models/Invoice");
  const InvoiceItem                        = require("../models/InvoiceItem");
  const Account                            = require("../models/Account");
  const { Op }                             = require("sequelize");
  const EmailService                       = require("../services/EmailService");
  const { getGlobalSettings }              = require("../services/system-settings");
  const {
    generateInvoicePDFBuffer,
    resolveInvoiceAccount,
  } = require("../controllers/Billingcontroller");
  const logger = require("../utils/logger");

  invoiceEmailQueue.process(1, async (job) => {
    const { invoiceId, recipients: recipientsOverride, cc: ccOverride } = job.data;
    logger.debug('Processing invoice email job', { jobId: job.id, invoiceId });

    const [globalSettings, invoice] = await Promise.all([
      getGlobalSettings(),
      Invoice.findByPk(invoiceId, { include: [{ model: InvoiceItem, as: "items" }] }),
    ]);

    if (!invoice) throw new Error(`Invoice ${invoiceId} not found`);

    const billingEmailRaw = String(globalSettings.billingSmtpEmail || "").trim();

    const [pdfBuffer, account] = await Promise.all([
      generateInvoicePDFBuffer(invoice),
      resolveInvoiceAccount(invoice),
    ]);

    const recipients =
      Array.isArray(recipientsOverride) && recipientsOverride.length > 0
        ? recipientsOverride
        : EmailService.getBillingRecipients(account || {}, invoice);

    if (recipients.length === 0) throw new Error("No recipient email configured");

    const cc = Array.isArray(ccOverride) && ccOverride.length > 0 ? [...ccOverride] : [];
    cc.push(billingEmailRaw);

    if (!ccOverride?.length) {
      const contactEmail = String(account?.contactPersonEmail || "").trim();
      if (
        contactEmail &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail) &&
        !recipients.map((e) => e.toLowerCase()).includes(contactEmail.toLowerCase())
      ) {
        cc.push(contactEmail);
      }
    }

    await EmailService.sendInvoiceWithAttachment(recipients, invoice, pdfBuffer, cc);

    if (String(invoice.status || "").toLowerCase() !== "paid") {
      await invoice.update({ status: "sent" });
    }
    logger.debug('Invoice email sent successfully', { invoiceId, sentTo: recipients, cc }); 
    return { invoiceId, sentTo: recipients, cc };
  });

  invoiceEmailQueue.on("failed", (job, err) => {
    logger.error('Invoice email job failed', {
      jobId: job.id,
      invoiceId: job.data.invoiceId,
      error: err.message,
      stack: err.stack,
    });
  });

  logger.info("[invoiceEmailWorker] Running — concurrency 1");