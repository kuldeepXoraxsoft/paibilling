const {
  getGlobalSettings,
  setCompanyLogoFile,
  getBillingClassProfile,
  setBillingClassLogoFile,
} = require('../services/system-settings');
const {
  companyOwnerPrefix,
  billingOwnerPrefix,
  logoFileExists,
  logoUrl,
  replaceLogo,
  clearLogo,
} = require('../services/branding-service');

const normalizeTag = (tag) => String(tag || '').trim().toLowerCase();

// Runs BEFORE multer so a non-admin never gets to push a file into memory.
exports.adminOnly = (req, res, next) => {
  if (req.user?.role?.toLowerCase() !== 'admin') {
    return res.status(403).json({ error: 'Only admin can change logos' });
  }
  return next();
};

const sendError = (res, error) =>
  res.status(error.status || 500).json({ error: error.message || 'Logo request failed' });

// ─── Company branding (sidebar) ──────────────────────────────────────────────

// Any logged-in user: the sidebar needs it. Returns ONLY name + logo, unlike
// GET /settings which returns everything (SMTP settings included).
exports.getBranding = async (_req, res) => {
  try {
    const settings = await getGlobalSettings();
    const file = logoFileExists(settings.companyLogoFile) ? settings.companyLogoFile : '';

    // "no-cache" = the browser may keep a copy but must revalidate; Express's ETag
    // turns every repeat call into a tiny 304 response.
    res.set('Cache-Control', 'private, no-cache');
    return res.json({
      companyName: String(settings.systemName || '').trim(),
      logoUrl: logoUrl(file),
    });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.uploadCompanyLogo = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No logo file received' });

    const file = await replaceLogo({
      ownerPrefix: companyOwnerPrefix(),
      buffer: req.file.buffer,
      readCurrent: async () => (await getGlobalSettings()).companyLogoFile || '',
      persist: (fileName) => setCompanyLogoFile(fileName, req.user?.email),
    });

    return res.json({ message: 'Company logo updated', logoUrl: logoUrl(file) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.deleteCompanyLogo = async (req, res) => {
  try {
    await clearLogo({
      readCurrent: async () => (await getGlobalSettings()).companyLogoFile || '',
      persist: (fileName) => setCompanyLogoFile(fileName, req.user?.email),
    });
    return res.json({ message: 'Company logo removed' });
  } catch (error) {
    return sendError(res, error);
  }
};

// ─── Billing-class logo ──────────────────────────────────────────────────────

const loadBillingProfile = async (req, res) => {
  const tag = normalizeTag(req.params?.tag);
  if (!tag) {
    res.status(400).json({ error: 'Billing class tag is required' });
    return null;
  }
  const profile = await getBillingClassProfile(tag);
  if (!profile) {
    res.status(404).json({ error: `Billing class profile not found for tag: ${tag}` });
    return null;
  }
  return { tag, profile };
};

exports.uploadBillingClassLogo = async (req, res) => {
  try {
    const found = await loadBillingProfile(req, res);
    if (!found) return undefined;
    if (!req.file) return res.status(400).json({ error: 'No logo file received' });

    const { tag } = found;
    const file = await replaceLogo({
      ownerPrefix: billingOwnerPrefix(tag),
      buffer: req.file.buffer,
      readCurrent: async () => (await getBillingClassProfile(tag))?.logoFile || '',
      persist: (fileName) => setBillingClassLogoFile(tag, fileName, req.user?.email),
    });

    return res.json({ message: `Logo for ${tag} updated`, logoUrl: logoUrl(file) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.deleteBillingClassLogo = async (req, res) => {
  try {
    const found = await loadBillingProfile(req, res);
    if (!found) return undefined;

    const { tag } = found;
    await clearLogo({
      readCurrent: async () => (await getBillingClassProfile(tag))?.logoFile || '',
      persist: (fileName) => setBillingClassLogoFile(tag, fileName, req.user?.email),
    });

    return res.json({ message: `Logo for ${tag} removed` });
  } catch (error) {
    return sendError(res, error);
  }
};
