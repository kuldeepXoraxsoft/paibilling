"use strict";

const fs = require("fs");
const emailService = require("../services/EmailService");
const templates = require("../services/EmailTemplateService");
const logger = require("../utils/logger");

// Assumes auth middleware sets req.user = { id, role }. Adjust if your shape differs.
const requireAdmin = (req, res) => {
  if (req.user?.role !== "admin") {
    res.status(403).json({ success: false, error: "Only admin can manage email templates" });
    return false;
  }
  return true;
};

const handle = (name, fn) => async (req, res) => {
  if (!requireAdmin(req, res)) return;
  try {
    await fn(req, res);
  } catch (error) {
    const status = error.status || 500;
    if (status >= 500) logger.error(`[EmailTemplate] ${name} failed:`, error);
    res.status(status).json({
      success: false,
      error: status >= 500 ? "Internal server error" : error.message,
    });
  }
};

// Preview renders in the browser, where cid: images don't load, so inline the logo.
const previewLogoSrc = () => {
  try {
    const { attachment } = emailService.getLogoAsset();
    if (!attachment) return "";
    return `data:image/png;base64,${fs.readFileSync(attachment.path).toString("base64")}`;
  } catch (_e) {
    return "";
  }
};

exports.listTemplates = handle("list", async (_req, res) => {
  res.json({ success: true, data: await templates.list() });
});

exports.getTemplate = handle("get", async (req, res) => {
  res.json({ success: true, data: await templates.get(req.params.key) });
});

exports.saveTemplate = handle("save", async (req, res) => {
  const data = await templates.save(req.params.key, req.body || {}, req.user?.id || null);
  res.json({ success: true, message: "Template saved", data });
});

exports.resetTemplate = handle("reset", async (req, res) => {
  const data = await templates.reset(req.params.key);
  res.json({ success: true, message: "Template reset to default", data });
});

exports.previewTemplate = handle("preview", async (req, res) => {
  const { subject, html } = await templates.renderPreview(req.params.key, req.body || {}, {
    logoSrc: previewLogoSrc(),
  });
  res.json({ success: true, data: { subject, html } });
});

exports.sendTestTemplate = handle("test", async (req, res) => {
  const { to } = req.body || {};
  const profile = templates.getProfile(req.params.key);
  const { subject, html } = await templates.renderPreview(req.params.key, req.body || {}, {
    logoSrc: emailService.getLogoAsset().logoSrc,
  });
  await emailService.sendRenderedEmail({ to, subject: `[TEST] ${subject}`, html, profileName: profile });
  res.json({ success: true, message: "Test email sent" });
});