const nodemailer = require('nodemailer');
const ejs = require('ejs');
const fs = require('fs');
const path = require('path');
const { getGlobalSettings } = require('./system-settings');
require('dotenv').config();
const logger = require('../utils/logger');
const emailTemplateService = require('./EmailTemplateService');
const {
  absoluteLogoPath,
  logoFileExists,
} = require('./branding-service');

const SMTP_PROFILE_PREFIXES = {
  billing: 'billingSmtp',
  reports: 'reportsSmtp',
  rates: 'ratesSmtp',
  management: 'managementSmtp',
};

class EmailService {
  constructor() {
    this.defaultProfile = 'management';
  }

  toBoolean(value, fallback = false) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (!normalized) return fallback;
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
      if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return Boolean(value);
  }

  getProfilePrefix(profileName = this.defaultProfile) {
    return SMTP_PROFILE_PREFIXES[profileName] || SMTP_PROFILE_PREFIXES[this.defaultProfile];
  }

  async getSystemEmails() {
  const settings = await getGlobalSettings();
  return {
    billing: String(settings.billingSmtpEmail || '').trim() || null,
    reports: String(settings.reportsSmtpEmail || '').trim() || null,
    rates: String(settings.ratesSmtpEmail || '').trim() || null,
    management: String(settings.managementSmtpEmail || '').trim() || null,
  };
}

  async resolveSmtpConfig(profileName = this.defaultProfile) {
    const settings = await getGlobalSettings();
    const prefix = this.getProfilePrefix(profileName);

    const host = String(settings[`${prefix}Host`]).trim();
    const portValue = String(settings[`${prefix}Port`]).trim();
    const user = String(settings[`${prefix}Email`]).trim();
    const pass = String(settings[`${prefix}Password`]).trim();
    const secure = this.toBoolean(settings[`${prefix}Secure`], Number.parseInt(portValue, 10) === 465);
    const certificateCheck = this.toBoolean(settings[`${prefix}CertificateCheck`], false);

    if (!host || !portValue || !user || !pass) {
      throw new Error(`Email profile "${profileName}" is not configured. Set host, port, email, and password in Settings.`);
    }

    const port = Number.parseInt(portValue, 10);
    if (!Number.isFinite(port)) {
      throw new Error(`Email profile "${profileName}" has an invalid SMTP port.`);
    }
 

    return {
      host,
      port,
      secure,
      auth: {
        user,
        pass,
      },
      fromAddress: String(process.env.EMAIL_FROM || user).trim(),
      smtpUser: user,
      certificateCheck,
    };
  }

  async createTransporter(profileName = this.defaultProfile) {
    const config = await this.resolveSmtpConfig(profileName);
    return {
      transporter: nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        authMethod: 'LOGIN',
        auth: config.auth,
        tls: {
          rejectUnauthorized: config.certificateCheck,
        },
      }),
      ...config,
    };
  }

  isSafeSingleRecipient(email) {
    if (typeof email !== 'string') return false;
    const trimmed = email.trim();

    // Disallow recipient lists/groups and header-injection characters.
    if (!trimmed || /[,;:\r\n]/.test(trimmed)) return false;

    // Keep recipient format strict because this app sends one recipient per email.
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  }

  parseEmailCandidates(value) {
    if (value == null) return [];

    if (Array.isArray(value)) {
      return value.flatMap((item) => this.parseEmailCandidates(item));
    }

    if (typeof value !== 'string') {
      return [];
    }

    const trimmed = value.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.flatMap((item) => this.parseEmailCandidates(item));
        }
      } catch (_error) {
        // Fall through to split parsing.
      }
    }

    return trimmed
      .split(/[,;]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  normalizeRecipients(...values) {
    const unique = new Map();

    for (const value of values) {
      const candidates = this.parseEmailCandidates(value);
      for (const candidate of candidates) {
        const email = candidate.trim();
        const key = email.toLowerCase();
        if (!this.isSafeSingleRecipient(email) || unique.has(key)) continue;
        unique.set(key, email);
      }
    }

    return Array.from(unique.values());
  }

  getBillingRecipients(customer = {}, invoice = {}) {
    return this.normalizeRecipients(
      customer.billingEmails,
      customer.billingEmail,
      invoice.customerEmail
    );
  }

  getSOARecipients(account = {}) {
    return this.normalizeRecipients(
      account.soaEmail
    );
  }

  getDisputeRecipients(customer = {}) {
    return this.normalizeRecipients(
      customer.disputeEmails,
      customer.disputeEmail
    );
  }

  getRatesRecipients(account = {}) {
    return this.normalizeRecipients(
      account.ratesEmails
    );
  }

  getNOCRecipients(account = {}) {
    return this.normalizeRecipients(
      account.nocEmails,
      account.nocEmail
    );
  }

    escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // User ka plain text -> safe HTML (line breaks preserved)
  buildCustomMessageHtml(message) {
    const text = typeof message === 'string' ? message.trim().slice(0, 5000) : '';
    if (!text) return '';
    return this.escapeHtml(text).replace(/\r?\n/g, '<br>');
  }

async getEmailBranding() {
  const settings = await getGlobalSettings();

  const companyName =
    String(settings.systemName || '').trim() || 'CDR Billing System';

  const logoFile = String(settings.companyLogoFile || '').trim();

  let logoSrc = '';
  let logoAttachment = null;

  if (logoFile && logoFileExists(logoFile)) {
    const logoPath = absoluteLogoPath(logoFile);

    logoSrc = 'cid:company-logo';
    logoAttachment = {
      filename: path.basename(logoPath),
      path: logoPath,
      cid: 'company-logo',
      contentDisposition: 'inline',
    };
  }

  return { companyName, logoSrc, logoAttachment };
}

  async sendEmail(to, subject, templateName, data, attachments = [], profileName = this.defaultProfile, cc = []) {
    try {
      const recipients = this.normalizeRecipients(to);
      if (recipients.length === 0) {
        throw new Error('Invalid recipient email format');
      }

      // Normalize CC the same way as recipients — deduplicates and validates
      const normalizedCc = this.normalizeRecipients(cc);

      const { transporter, fromAddress, smtpUser } = await this.createTransporter(profileName);

      const {
  companyName,
  logoSrc,
  logoAttachment,
} = await this.getEmailBranding();
      // Custom template (Settings > Email Template) wins when one is saved AND active.
      // Any failure falls back to the built-in EJS template so mail never stops flowing.
      // let custom = null;
      // try {
      //   custom = await emailTemplateService.renderForSend(templateName, data, {
      //     logoSrc,
      //     companyEmail: smtpUser,
      //   });
      // } catch (templateError) {
      //   logger.error(`Custom email template "${templateName}" failed, using default:`, templateError);
      // }

      // let html;
      // if (custom) {
      //   html = custom.html;
      // } else {
      //   const templatePath = path.join(__dirname, '../templates/email', `${templateName}.ejs`);
      //   html = await ejs.renderFile(templatePath, { ...(data || {}), companyName, logoSrc });
      // }
      // const finalSubject = custom?.subject || subject;


      const templatePath = path.join(
  __dirname,
  '../templates/email',
  `${templateName}.ejs`
);

const html = await ejs.renderFile(templatePath, {
  ...(data || {}),
  companyName,
  logoSrc,
});

const finalSubject = String(subject || '')
  .replace(/CDR Billing System/gi, companyName)
  .replace(/Cyvoratech/gi, companyName);

      const deliveryResults = [];
      for (let index = 0; index < recipients.length; index += 1) {
        const recipient = recipients[index];
        const isFirstRecipient = index === 0;
        const envelopeTo = isFirstRecipient
          ? [recipient, ...normalizedCc]
          : [recipient];

        const mailOptions = {
          from: fromAddress,
          to: recipient,
          subject: finalSubject,
          html,
          attachments: logoAttachment ? [...attachments, logoAttachment] : attachments,
          envelope: {
            from: smtpUser || fromAddress,
            to: envelopeTo,
          },
        };

        if (isFirstRecipient && normalizedCc.length > 0) {
          mailOptions.cc = normalizedCc;
        }

        if (fromAddress && smtpUser && fromAddress.toLowerCase() !== smtpUser.toLowerCase()) {
          mailOptions.replyTo = fromAddress;
        }

        const info = await transporter.sendMail(mailOptions);
        deliveryResults.push(info);
        logger.debug(
          `Email send result -> to: ${recipient} | cc: ${JSON.stringify(isFirstRecipient ? normalizedCc : [])} | envelopeTo: ${JSON.stringify(envelopeTo)} | accepted: ${JSON.stringify(info.accepted)} | rejected: ${JSON.stringify(info.rejected)} | id: ${info.messageId}`
        );
      }

      return deliveryResults.length === 1 ? deliveryResults[0] : deliveryResults;
    } catch (error) {
      logger.error('Error sending email:', error);
      throw error;
    }
  }

    async sendRenderedEmail({ to, subject, html, profileName = this.defaultProfile }) {
    const recipients = this.normalizeRecipients(to);
    if (recipients.length === 0) {
      throw new Error('Invalid recipient email format');
    }

    const { transporter, fromAddress, smtpUser } = await this.createTransporter(profileName);
    const { logoAttachment } = await this.getEmailBranding();

    return transporter.sendMail({
      from: fromAddress,
      to: recipients[0],
      subject,
      html,
      attachments: logoAttachment ? [logoAttachment] : [],
      envelope: { from: smtpUser || fromAddress, to: [recipients[0]] },
    });
  }

  async sendInvoiceWithAttachment(to, invoice, pdfBuffer, cc = []) {
    const normalizedCc = this.normalizeRecipients(cc);

    return this.sendEmail(
      to,
      `Invoice ${invoice.invoiceNumber}`,
      'invoice-notification',
      { invoice, customer: { accountName: invoice.customerName } },
      [{
        filename: `Invoice_${invoice.invoiceNumber}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf'
      }],
      'billing',
      normalizedCc,   
    );
  }

  async sendInvoiceEmail(invoice, customer) {
    const recipients = this.getBillingRecipients(customer, invoice);
    if (recipients.length === 0) {
      throw new Error('Customer has no billing email address');
    }

    return this.sendEmail(
      recipients,
      `New Invoice: ${invoice.invoiceNumber}`,
      'invoice-notification',
      { invoice, customer },
      [],
      'billing'
    );
  }

  async sendPaymentConfirmation(payment, invoice, customer) {
    const recipients = this.getBillingRecipients(customer, invoice);
    if (recipients.length === 0) {
      throw new Error('Customer has no billing email address');
    }

    return this.sendEmail(
      recipients,
      `Payment Confirmation: ${payment.paymentNumber}`,
      'payment-confirmation',
      { payment, invoice, customer },
      [],
      'billing'
    );
  }

  async sendDisputeRaisedNotification(disputeData, customer) {
    const recipients = this.getDisputeRecipients(customer);
    if (recipients.length === 0) {
      throw new Error('Account has no dispute email address');
    }

    return this.sendEmail(
      recipients,
      `New Dispute Raised: ${customer.accountName}`,
      'dispute-raised',
      { disputeData, customer },
      [],
      'billing'
    );
  }

  async sendDisputeStatusUpdateNotification(dispute, status, customer) {
    const recipients = this.getDisputeRecipients(customer);
    if (recipients.length === 0) {
      throw new Error('Account has no dispute email address');
    }

    return this.sendEmail(
      recipients,
      `Dispute ${status.charAt(0).toUpperCase() + status.slice(1)}`,
      'dispute-status-update',
      { dispute, status, customer },
      [],
      'billing'
    );
  }

  async sendWelcomeEmail(user, password) {
    const portalUrl = (
      process.env.BASE_API_URL
    ).replace(/\/+$/, '');

    return this.sendEmail(
      user.email,
      'Welcome to CDR Billing System - Your Login Credentials',
      'welcome-credentials',
      {
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        password,
        role: user.role,
        phone: user.phone,
        portalUrl
      },
      [],
      'management'
    );
  }

  async sendPasswordResetEmail(user, resetUrl, expiresInMinutes = 30) {
  return this.sendEmail(
    user.email,
    'Reset Your Password - CDR Billing System',
    'password-reset',
    {
      firstName: user.first_name,
      lastName: user.last_name,
      resetUrl,
      expiresInMinutes,
    },
    [],
    'management'
  );
}

  async sendSOAEmail(account, startDate, endDate, soaData) {
    const recipients = this.getSOARecipients(account);

    return this.sendEmail(
      recipients,
      `Statement of Account - ${account.accountName} (${startDate} to ${endDate})`,
      'soa-statement',
      {
        account,
        startDate,
        endDate,
        soaData,
      },
      soaData.attachment
        ? [{
            filename: soaData.attachment.filename,
            content: soaData.attachment.content,
            contentType: soaData.attachment.contentType,
          }]
        : [],
      'reports'
    );
  }
  /**
   * @param {Object} account
   * @param {Object} payload
   */
  async sendRatesUpdateEmail(
      account,
      {
          trunkName,
          trunkPrefix,
          effectiveDate,
          changeTracking,
          billingExceptions = [],
          attachments = [],
          extraRecipients = [],
          cc = [],
          ownerEmail = null,
          customMessage = null,
      }
  ) {
      const recipients = this.normalizeRecipients(
          this.getRatesRecipients(account),
          extraRecipients,
      );

      if (recipients.length === 0) {
          throw new Error("Account has no rates email address configured");
      }

      const systemEmails = await this.getSystemEmails();

      const combinedCc = this.normalizeRecipients(
          systemEmails.rates,
          account.contactPersonEmail,
          ownerEmail,
          cc,
      );


      return this.sendEmail(
          recipients,
          `Rate Update - ${account.accountName} (${trunkName})`,
          "rates-update",
          {
              account,
              trunkName,
              trunkPrefix,
              effectiveDate,
              changeTracking,
              billingExceptions,
              companyEmail: systemEmails.rates,
              customMessageHtml: this.buildCustomMessageHtml(customMessage), // already escaped
          },
          attachments,
          "rates",
          combinedCc,
      );
  }
}

module.exports = new EmailService();