"use strict";

const sanitizeHtml = require("sanitize-html");
const EmailTemplate = require("../models/EmailTemplate");
const { getGlobalSettings } = require("./system-settings");

const VAR_RE = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;
const MAX_HTML_BYTES = 90 * 1024;

// ─── helpers ────────────────────────────────────────────────────────────────

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const oneLine = (value) => String(value ?? "").replace(/[\r\n]+/g, " ").trim();

const fmtDate = (v) => {
  if (v === null || v === undefined || v === "") return "";
  const d = new Date(/^\d+$/.test(String(v)) ? Number(v) : v);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${d.getUTCFullYear()}`;
};

const fmtMoney = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : "";
};

const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== "") ?? "";

// Trusted HTML built here (all dynamic text escaped). Inserted unescaped by {{...Html}} variables.
const TD = "border:1px solid #e5e7eb;padding:6px 10px;text-align:left;font-size:13px;";
const buildExceptionsTableHtml = (list) => {
  const rows = (Array.isArray(list) ? list : []).filter((r) => r && r.destination);
  if (!rows.length) {
    return '<span style="font-size:12.5px;color:#4b5563;">No billing increment exceptions apply to this account currently.</span>';
  }
  const body = rows
    .map((r) => `<tr><td style="${TD}">${escapeHtml(r.destination)}</td><td style="${TD}">${escapeHtml(r.increments)}</td></tr>`)
    .join("");
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;"><thead><tr><th style="${TD}background:#f3f4f6;font-weight:600;">Destination</th><th style="${TD}background:#f3f4f6;font-weight:600;">Billing Increments</th></tr></thead><tbody>${body}</tbody></table>`;
};

const CUSTOM_MESSAGE_BOX =
  "margin:0 0 16px 0;padding:12px 16px;background:#f9fafb;border-left:3px solid #2563eb;border-radius:4px;color:#1f2937;";

class TemplateError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// ─── sanitiser (the HTML ends up inside real emails, so lock it down) ───────

const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i];

const SANITIZE_OPTIONS = {
  allowedTags: [
    "p", "br", "div", "span", "strong", "b", "em", "i", "u", "s", "strike", "mark",
    "h1", "h2", "h3", "ul", "ol", "li", "blockquote", "hr", "a",
    "table", "thead", "tbody", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    "*": ["style", "align"],
    table: ["style", "width", "cellpadding", "cellspacing", "border"],
    td: ["style", "colspan", "rowspan", "width", "align"],
    th: ["style", "colspan", "rowspan", "width", "align"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedStyles: {
    "*": {
      color: COLOR,
      "background-color": COLOR,
      "font-size": [/^\d+(\.\d+)?(px|pt|em|rem|%)$/],
      "font-family": [/^[\w\s,'"-]+$/],
      "font-weight": [/^(normal|bold|[1-9]00)$/],
      "font-style": [/^(normal|italic)$/],
      "text-align": [/^(left|right|center|justify)$/],
      "text-decoration": [/^(none|underline|line-through)( (none|underline|line-through))*$/],
      "line-height": [/^\d+(\.\d+)?(px|em|%)?$/],
      padding: [/^\d+(\.\d+)?(px)?( \d+(\.\d+)?(px)?){0,3}$/],
      border: [/^[\w\s#.,()-]+$/],
      width: [/^\d+(\.\d+)?(px|%)$/],
    },
  },
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer" },
    }),
  },
};

const clean = (html) => sanitizeHtml(String(html || ""), SANITIZE_OPTIONS);

const textOnly = (html) =>
  sanitizeHtml(String(html || ""), { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .trim();

// ─── registry: one entry per customisable email ─────────────────────────────
// Keys == EJS file names, so EmailService.sendEmail(templateName) can look them up.
// NOTE: build() reads the same `data` object that EmailService passes to the EJS
// template. Field names for disputes / SOA are best guesses: adjust to your models.

const COMMON_VARIABLES = [
  { name: "companyName", description: "System / company name (Settings > General)" },
  { name: "companyEmail", description: "Sender mailbox of this email profile" },
  { name: "year", description: "Current year" },
];

const SIGNATURE_BILLING =
  "<p>Thanks &amp; Best Regards,<br><strong>Billing Department</strong><br>{{companyName}}<br>{{companyEmail}}</p>";

const REGISTRY = {
  "invoice-notification": {
    label: "Invoice",
    description: "Sent to the customer with a new invoice.",
    profile: "billing",
    variables: [
      { name: "customerName", description: "Customer / account name" },
      { name: "invoiceNumber", description: "Invoice number" },
      { name: "invoiceDate", description: "Invoice date" },
      { name: "dueDate", description: "Payment due date" },
      { name: "billingPeriod", description: "Billing period (start - end)" },
      { name: "currency", description: "System currency code" },
      { name: "totalAmount", description: "Invoice total" },
      { name: "balanceAmount", description: "Outstanding balance" },
    ],
    defaults: {
      subject: "New Invoice: {{invoiceNumber}}",
      bodyHtml:
        "<h2>New Invoice</h2>" +
        "<p>Dear <strong>{{customerName}}</strong>,</p>" +
        "<p>A new invoice has been generated for your account. Please find the details below:</p>" +
        "<p><strong>Invoice Number:</strong> {{invoiceNumber}}<br>" +
        "<strong>Billing Period:</strong> {{billingPeriod}}<br>" +
        "<strong>Invoice Date:</strong> {{invoiceDate}}<br>" +
        "<strong>Due Date:</strong> {{dueDate}}<br>" +
        "<strong>Total Amount:</strong> {{totalAmount}} {{currency}}</p>" +
        "<p>Please review the invoice details shared in this email. If you have any issues with the invoice, contact the billing team.</p>",
     footerHtml:
        "<p>Thank you for choosing our services!</p>" +
        "<p>Best regards,<br><strong>{{companyName}}</strong></p>",
    },
    sample: {
      customerName: "Acme Telecom LLC", invoiceNumber: "INV-2026-11-0042", invoiceDate: "30-11-2026",
      dueDate: "07-12-2026", billingPeriod: "01-11-2026 - 30-11-2026", currency: "USD",
      totalAmount: "1250.00", balanceAmount: "1250.00",
    },
    build: ({ invoice = {}, customer = {} }, settings) => ({
      customerName: first(invoice.customerName, customer.accountName),
      invoiceNumber: invoice.invoiceNumber,
      invoiceDate: fmtDate(invoice.invoiceDate),
      dueDate: fmtDate(invoice.dueDate),
      billingPeriod: [fmtDate(invoice.billingPeriodStart), fmtDate(invoice.billingPeriodEnd)].filter(Boolean).join(" - "),
      currency: first(invoice.currency, settings.currency, "USD"),
      totalAmount: fmtMoney(invoice.totalAmount),
      balanceAmount: fmtMoney(first(invoice.balanceAmount, invoice.totalAmount)),
    }),
  },

  "soa-statement": {
    label: "Statement of Account (Reports)",
    description: "Statement of account / report email.",
    profile: "reports",
    variables: [
      { name: "accountName", description: "Account name" },
      { name: "startDate", description: "Statement start date" },
      { name: "endDate", description: "Statement end date" },
    ],
    defaults: {
      subject: "Statement of Account - {{accountName}} ({{startDate}} to {{endDate}})",
      bodyHtml:
        "<p>Dear {{accountName}},</p>" +
        "<p>Please find attached your statement of account for the period <strong>{{startDate}}</strong> to <strong>{{endDate}}</strong>.</p>" +
        "<p>Kindly review it and let us know if you notice any discrepancy.</p>",
      footerHtml:
        "<p>Thanks &amp; Best Regards,<br><strong>Accounts Department</strong><br>{{companyName}}<br>{{companyEmail}}</p>",
    },
    sample: { accountName: "Acme Telecom LLC", startDate: "01-11-2026", endDate: "30-11-2026" },
    build: ({ account = {}, startDate, endDate }) => ({
      accountName: account.accountName,
      startDate: fmtDate(startDate) || startDate,
      endDate: fmtDate(endDate) || endDate,
    }),
  },

  "dispute-raised": {
    label: "Dispute Raised",
    description: "Sent when a new dispute is raised.",
    profile: "billing",
    variables: [
      { name: "accountName", description: "Account name" },
      { name: "disputeNumber", description: "Dispute reference" },
      { name: "disputeAmount", description: "Disputed amount" },
      { name: "disputeReason", description: "Reason / description" },
    ],
    defaults: {
      subject: "New Dispute Raised - {{accountName}}",
      bodyHtml:
        "<p>Dear {{accountName}},</p>" +
        "<p>A new dispute <strong>{{disputeNumber}}</strong> has been raised.</p>" +
        "<p><strong>Amount:</strong> {{disputeAmount}}<br><strong>Reason:</strong> {{disputeReason}}</p>" +
        "<p>Our team will review it and get back to you shortly.</p>",
      footerHtml: SIGNATURE_BILLING,
    },
    sample: {
      accountName: "Acme Telecom LLC", disputeNumber: "DSP-0017",
      disputeAmount: "320.00", disputeReason: "Traffic mismatch for 12 Nov",
    },
    build: ({ disputeData = {}, customer = {} }) => ({
      accountName: customer.accountName,
      disputeNumber: first(disputeData.disputeNumber, disputeData.id),
      disputeAmount: fmtMoney(first(disputeData.amount, disputeData.disputedAmount)),
      disputeReason: first(disputeData.reason, disputeData.description, disputeData.notes),
    }),
  },

  "dispute-status-update": {
    label: "Dispute Status Update",
    description: "Sent when a dispute status changes.",
    profile: "billing",
    variables: [
      { name: "accountName", description: "Account name" },
      { name: "disputeNumber", description: "Dispute reference" },
      { name: "status", description: "New status" },
    ],
    defaults: {
      subject: "Dispute {{disputeNumber}} - {{status}}",
      bodyHtml:
        "<p>Dear {{accountName}},</p>" +
        "<p>The status of dispute <strong>{{disputeNumber}}</strong> has been updated to <strong>{{status}}</strong>.</p>",
      footerHtml: SIGNATURE_BILLING,
    },
    sample: { accountName: "Acme Telecom LLC", disputeNumber: "DSP-0017", status: "Resolved" },
    build: ({ dispute = {}, status, customer = {} }) => ({
      accountName: customer.accountName,
      disputeNumber: first(dispute.disputeNumber, dispute.id),
      status,
    }),
  },

  "payment-confirmation": {
    label: "Payment Confirmation",
    description: "Sent after a payment is received.",
    profile: "billing",
    variables: [
      { name: "customerName", description: "Customer / account name" },
      { name: "paymentNumber", description: "Payment number" },
      { name: "paymentAmount", description: "Payment amount" },
      { name: "paymentDate", description: "Payment date" },
      { name: "invoiceNumber", description: "Related invoice (if any)" },
      { name: "currency", description: "System currency code" },
    ],
    defaults: {
      subject: "Payment Confirmation - {{paymentNumber}}",
      bodyHtml:
        "<p>Dear {{customerName}},</p>" +
        "<p>We have received your payment <strong>{{paymentNumber}}</strong> of <strong>{{currency}} {{paymentAmount}}</strong> on {{paymentDate}}.</p>" +
        "<p>Thank you for your prompt payment.</p>",
      footerHtml: SIGNATURE_BILLING,
    },
    sample: {
      customerName: "Acme Telecom LLC", paymentNumber: "PAY-2026-11-0009", paymentAmount: "1250.00",
      paymentDate: "30-11-2026", invoiceNumber: "INV-2026-11-0042", currency: "USD",
    },
    build: ({ payment = {}, invoice = {}, customer = {} }, settings) => ({
      customerName: first(customer.accountName, invoice.customerName, payment.AccountName),
      paymentNumber: payment.paymentNumber,
      paymentAmount: fmtMoney(payment.amount),
      paymentDate: fmtDate(first(payment.paymentDate, payment.recordedDate)),
      invoiceNumber: invoice.invoiceNumber,
      currency: settings.currency || "USD",
    }),
  },

  "rates-update": {
    label: "Rates Update",
    description: "Rate notification sent from Customer Rates > Send Rates (Excel report is attached automatically).",
    profile: "rates",
    rawVariables: ["customMessageHtml", "billingExceptionsTableHtml"],
    variables: [
      { name: "accountName", description: "Account name" },
      { name: "trunkName", description: "Trunk name" },
      { name: "trunkPrefix", description: "Trunk prefix" },
      { name: "effectiveDate", description: "Next effective date of the changes" },
      { name: "totalChanges", description: "Total number of pending changes" },
      { name: "increaseCount", description: "Rate increases" },
      { name: "decreaseCount", description: "Rate decreases" },
      { name: "newCount", description: "New destinations" },
      { name: "deleteCount", description: "Destinations being removed" },
      { name: "customMessageHtml", description: "Message typed in the Send Rates dialog (empty if none). Keep it on its own line.", html: true },
      { name: "billingExceptionsTableHtml", description: "Billing-increment exceptions table from the Send Rates dialog. Keep it on its own line.", html: true },
    ],
    defaults: {
      subject: "Rate Update - {{accountName}} ({{trunkName}})",
      bodyHtml:
        "<h2>Rate Notification</h2>" +
        "<p><strong>Dear Partner</strong>,</p>" +
        "<p>{{customMessageHtml}}</p>" +
        "<p>Enclosed please find the rate notification for your perusal. Kindly confirm receipt of this notification by replying to this email.</p>" +
        "<p>If we do not receive a confirmation, the notification will be considered as received.</p>" +
        "<p><strong>Trunk - {{trunkName}} ({{trunkPrefix}})</strong></p>" +
        '<p>Should you have any query regarding the rates, please contact your account manager or <a href="mailto:{{companyEmail}}">{{companyEmail}}</a>.</p>' +
        "<p><strong>Please note:</strong></p>" +
        "<ol><li>Billing is in one-second increments with a one second minimum, except the following destinations:</li></ol>" +
        "<p>{{billingExceptionsTableHtml}}</p>" +
        "<p>All amounts are in US$.<br>Rates are subject to change with 7 days advance notice.<br>Destinations not offered will be billed at USD$5.00 per Minute in 1 Minute Increments.</p>" +
        "<p>Please review the attached report for the full rate details.</p>",
      footerHtml:
        "<p>Thanks &amp; Best Regards,<br><strong>Rates Department</strong><br>{{companyName}}<br>Mail &ndash; {{companyEmail}}</p>",
    },
    sample: {
      accountName: "Acme Telecom LLC", trunkName: "Premium-CLI", trunkPrefix: "1001", effectiveDate: "07-12-2026",
      totalChanges: "14", increaseCount: "5", decreaseCount: "6", newCount: "2", deleteCount: "1",
      customMessageHtml: `<div style="${CUSTOM_MESSAGE_BOX}">This is a sample custom message from the Send Rates dialog.</div>`,
      billingExceptionsTableHtml: buildExceptionsTableHtml([
        { destination: "BRAZIL ALL", increments: "30/6" },
        { destination: "USA & CANADA ALL", increments: "6/6" },
        { destination: "INDIA", increments: "60/60" },
      ]),
    },
    build: ({ account = {}, trunkName, trunkPrefix, effectiveDate, changeTracking = {}, billingExceptions, customMessageHtml }) => ({
      accountName: account.accountName,
      trunkName,
      trunkPrefix,
      effectiveDate: fmtDate(effectiveDate),
      totalChanges: String(changeTracking.totalPendingChanges ?? 0),
      increaseCount: String((changeTracking.increases || []).length),
      decreaseCount: String((changeTracking.decreases || []).length),
      newCount: String((changeTracking.newDestinations || []).length),
      deleteCount: String((changeTracking.pendingDeletes || []).length),
      // already HTML-escaped by EmailService.buildCustomMessageHtml
      customMessageHtml: customMessageHtml
        ? `<div style="${CUSTOM_MESSAGE_BOX}">${customMessageHtml}</div>`
        : "",
      billingExceptionsTableHtml: buildExceptionsTableHtml(billingExceptions),
    }),
  },
};

const getDef = (key) => {
  const def = Object.prototype.hasOwnProperty.call(REGISTRY, key) ? REGISTRY[key] : null;
  if (!def) throw new TemplateError(`Unknown template "${key}"`, 404);
  return def;
};

const allVariableNames = (def) =>
  new Set([...COMMON_VARIABLES, ...def.variables].map((v) => v.name));

// ─── rendering ──────────────────────────────────────────────────────────────

const fill = (template, vars, escape, rawNames = new Set()) =>
  String(template || "").replace(VAR_RE, (_, name) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) return "";
    return rawNames.has(name) ? vars[name] : escape(vars[name]);
  });

// "<p>{{rawVar}}</p>" -> "{{rawVar}}" so block HTML (tables, boxes) is not nested inside <p>.
const unwrapRawParagraphs = (html, rawNames) => {
  let out = html;
  for (const name of rawNames) {
    out = out.replace(new RegExp(`<p[^>]*>\\s*\\{\\{\\s*${name}\\s*\\}\\}\\s*</p>`, "g"), `{{${name}}}`);
  }
  return out;
};

const buildShell = ({ bodyHtml, footerHtml, logoSrc, companyName, year }) => `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>p{margin:0 0 12px 0;} ul,ol{margin:0 0 12px 0;padding-left:22px;} blockquote{margin:0 0 12px 0;padding-left:12px;border-left:3px solid #d1d5db;color:#4b5563;} h1,h2,h3{margin:0 0 12px 0;}</style>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f3f4f6;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;">
${logoSrc ? `<tr><td style="padding:20px 28px 0 28px;"><img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(companyName || "Logo")}" style="width:120px;height:auto;display:block;"></td></tr>` : ""}
<tr><td style="padding:24px 28px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#333333;">${bodyHtml}</td></tr>
${footerHtml ? `<tr><td style="padding:0 28px 24px 28px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#4b5563;">${footerHtml}</td></tr>` : ""}
<tr><td style="padding:14px 28px;border-top:1px solid #e5e7eb;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#888888;">&copy; ${escapeHtml(year)} ${escapeHtml(companyName || "")}. All rights reserved.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

const compose = ({ subject, bodyHtml, footerHtml }, vars, logoSrc, rawList = []) => {
  const rawNames = new Set(rawList);
  const safeVars = Object.fromEntries(
    Object.entries(vars).map(([k, v]) => [k, String(v ?? "")]),
  );
  return {
    subject: oneLine(fill(subject, safeVars, oneLine)),
    html: buildShell({
      bodyHtml: fill(unwrapRawParagraphs(clean(bodyHtml), rawNames), safeVars, escapeHtml, rawNames),
      footerHtml: fill(clean(footerHtml), safeVars, escapeHtml),
      logoSrc,
      companyName: safeVars.companyName,
      year: safeVars.year,
    }),
  };
};

const commonVars = async (companyEmail) => {
  const settings = await getGlobalSettings();
  return {
    settings,
    vars: {
      companyName: String(settings.systemName || "").trim(),
      companyEmail: companyEmail || "",
      year: String(new Date().getFullYear()),
    },
  };
};

// ─── public API ─────────────────────────────────────────────────────────────

const toDto = (key, def, row) => ({
  key,
  label: def.label,
  description: def.description,
  variables: [...COMMON_VARIABLES, ...def.variables],
  subject: row ? row.subject : def.defaults.subject,
  bodyHtml: row ? row.bodyHtml : def.defaults.bodyHtml,
  footerHtml: row ? row.footerHtml : def.defaults.footerHtml,
  isCustom: Boolean(row),
  isActive: row ? row.isActive : true,
  updatedAt: row ? row.updatedAt : null,
});

const EmailTemplateService = {
  TemplateError,

  async list() {
    const rows = await EmailTemplate.findAll({ raw: true });
    const byKey = new Map(rows.map((r) => [r.templateKey, r]));
    return Object.entries(REGISTRY).map(([key, def]) => {
      // eslint-disable-next-line no-unused-vars
      const { subject, bodyHtml, footerHtml, ...meta } = toDto(key, def, byKey.get(key));
      return meta;
    });
  },

  async get(key) {
    const def = getDef(key);
    const row = await EmailTemplate.findOne({ where: { templateKey: key }, raw: true });
    return toDto(key, def, row);
  },

  async save(key, { subject, bodyHtml, footerHtml = "", isActive = true }, userId = null) {
    const def = getDef(key);

    const subj = oneLine(subject);
    if (!subj) throw new TemplateError("Subject is required");
    if (subj.length > 300) throw new TemplateError("Subject is too long (max 300 characters)");

    const body = clean(bodyHtml);
    const footer = clean(footerHtml);
    if (!textOnly(body)) throw new TemplateError("Email body cannot be empty");
    if (Buffer.byteLength(body) + Buffer.byteLength(footer) > MAX_HTML_BYTES) {
      throw new TemplateError("Template is too large");
    }

    const allowed = allVariableNames(def);
    const unknown = new Set();
    for (const text of [subj, body, footer]) {
      for (const m of text.matchAll(VAR_RE)) {
        if (!allowed.has(m[1])) unknown.add(m[1]);
      }
    }
    const rawNames = new Set(def.rawVariables || []);
    for (const text of [subj, footer]) {
      for (const m of text.matchAll(VAR_RE)) {
        if (rawNames.has(m[1])) throw new TemplateError(`{{${m[1]}}} can only be used in the email body`);
      }
    }
    if (unknown.size) {
      throw new TemplateError(
        `Unknown variable(s): ${[...unknown].map((v) => `{{${v}}}`).join(", ")}`,
      );
    }

    const payload = {
      subject: subj,
      bodyHtml: body,
      footerHtml: footer,
      isActive: Boolean(isActive),
      updatedBy: userId,
    };
    const existing = await EmailTemplate.findOne({ where: { templateKey: key } });
    if (existing) await existing.update(payload);
    else await EmailTemplate.create({ templateKey: key, ...payload });

    return this.get(key);
  },

  async reset(key) {
    getDef(key);
    await EmailTemplate.destroy({ where: { templateKey: key } });
    return this.get(key);
  },

  /** Used by EmailService.sendEmail. Returns null when there is no ACTIVE custom template. */
  async renderForSend(key, data, { logoSrc = "", companyEmail = "" } = {}) {
    if (!Object.prototype.hasOwnProperty.call(REGISTRY, key)) return null;
    const def = REGISTRY[key];
    const row = await EmailTemplate.findOne({ where: { templateKey: key, isActive: true }, raw: true });
    if (!row) return null;

    const { settings, vars } = await commonVars(companyEmail);
    return compose(row, { ...vars, ...def.build(data || {}, settings) }, logoSrc, def.rawVariables);
  },

  /** Preview / test-send with sample data, using the unsaved draft from the editor. */
  async renderPreview(key, draft, { logoSrc = "", companyEmail = "" } = {}) {
    const def = getDef(key);
    const { vars } = await commonVars(companyEmail);
    return compose(
      {
        subject: oneLine(draft?.subject) || def.defaults.subject,
        bodyHtml: draft?.bodyHtml ?? def.defaults.bodyHtml,
        footerHtml: draft?.footerHtml ?? "",
      },
      { ...vars, ...def.sample },
      logoSrc,
      def.rawVariables,
    );
  },

  getProfile(key) {
    return getDef(key).profile;
  },
};

module.exports = EmailTemplateService;