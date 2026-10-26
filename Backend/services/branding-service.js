const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { brandingUploadDir, ensureDirSync } = require('../config/storage');
const logger = require('../utils/logger');

// Logos live on local disk: Backend/<LOCAL_STORAGE_ROOT>/branding/
// The DB stores only the file NAME (e.g. "company-3fa9c1b2e0.png"), never the image.
//
// Public URL prefix (served by express.static in index.js). It sits under /api so the
// existing dev proxy / nginx rule for /api covers the images as well.
const PUBLIC_PREFIX = '/api/uploads/branding';
const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB

// ─── Validation ──────────────────────────────────────────────────────────────

// Trust the bytes, not the client-sent mimetype or file name.
// SVG is deliberately not accepted: Outlook and Puppeteer-PDF/e-mail pipelines handle it
// badly, and an SVG served from our own origin can carry scripts.
const detectImageExt = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.subarray(0, 8).equals(png)) return '.png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

// ─── Multer (memory) for the "logo" form field ───────────────────────────────

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_LOGO_BYTES, files: 1 },
}).single('logo'); // must match frontend: form.append('logo', file)

// Wrapper so multer errors come back as clean JSON { error } like the rest of the API.
const uploadLogo = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? `Logo must be ${MAX_LOGO_BYTES / 1024 / 1024} MB or smaller.`
        : 'Logo upload failed.';
    return res.status(400).json({ error: message });
  });

// ─── Files on disk ───────────────────────────────────────────────────────────

const billingOwnerPrefix = (tag) =>
  `billing-${crypto.createHash('sha1').update(String(tag || '').trim().toLowerCase()).digest('hex').slice(0, 8)}`;

const companyOwnerPrefix = () => 'company';

// path.basename => a tampered DB value can never point outside the branding folder.
const absoluteLogoPath = (fileName) =>
  fileName ? path.join(brandingUploadDir, path.basename(String(fileName))) : null;

const logoFileExists = (fileName) => {
  const full = absoluteLogoPath(fileName);
  return Boolean(full && fs.existsSync(full));
};

const logoUrl = (fileName) => (fileName ? `${PUBLIC_PREFIX}/${path.basename(String(fileName))}` : '');

async function saveLogoFile(ownerPrefix, buffer) {
  const ext = detectImageExt(buffer);
  if (!ext) throw httpError(400, 'Only PNG, JPG or WebP logos are allowed.');

  ensureDirSync(brandingUploadDir);
  // Content hash in the name => changed logo = new URL = browser can cache it for a year.
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 10);
  const fileName = `${ownerPrefix}-${hash}${ext}`;
  await fs.promises.writeFile(absoluteLogoPath(fileName), buffer);
  return fileName;
}

async function removeLogoFile(fileName) {
  const full = absoluteLogoPath(fileName);
  if (!full) return;
  try {
    await fs.promises.unlink(full);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      logger.warn('[Branding] Could not delete old logo file', { fileName, error: err.message });
    }
  }
}

/**
 * Replace a logo. The OLD file is deleted once the new one is safely saved.
 *
 *   readCurrent(): Promise<string>        -> file name currently in the DB ('' if none)
 *   persist(fileName): Promise<void>      -> write the new file name to the DB
 *
 * Order matters: save new file -> update DB -> delete old file.
 * If the DB update fails the new file is removed again, so nothing is left orphaned
 * and the old logo keeps working.
 */
async function replaceLogo({ ownerPrefix, buffer, readCurrent, persist }) {
  const oldFile = await readCurrent();
  const newFile = await saveLogoFile(ownerPrefix, buffer);

  try {
    await persist(newFile);
  } catch (err) {
    if (newFile !== oldFile) await removeLogoFile(newFile);
    throw err;
  }

  // Same image uploaded again => same file name => it must NOT be deleted.
  if (oldFile && oldFile !== newFile) await removeLogoFile(oldFile);
  return newFile;
}

/** Remove a logo completely (DB first, then the file). */
async function clearLogo({ readCurrent, persist }) {
  const oldFile = await readCurrent();
  await persist('');
  if (oldFile) await removeLogoFile(oldFile);
}

module.exports = {
  PUBLIC_PREFIX,
  MAX_LOGO_BYTES,
  detectImageExt,
  uploadLogo,
  companyOwnerPrefix,
  billingOwnerPrefix,
  absoluteLogoPath,
  logoFileExists,
  logoUrl,
  saveLogoFile,
  removeLogoFile,
  replaceLogo,
  clearLogo,
};
