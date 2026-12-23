const { Op } = require('sequelize');
const SystemSetting = require('../models/SystemSetting');

const SETTINGS_KEY = 'global';

const BILLING_CLASS_RESERVED_KEYS = new Set([SETTINGS_KEY]);

const DEFAULT_SETTINGS = {
  systemName: 'CDR Billing System',
  currency: 'USD',
  timezone: 'UTC',
  // File NAME of the uploaded company logo (see services/branding-service.js).
  // Set only by the logo endpoints; updateGlobalSettings ignores it if a client sends it.
  companyLogoFile: '',
  // Exposure go-live cutoff (epoch ms, UTC). null = not configured -> CDR aggregation stays paused.
  // Set only via setExposureStartAtOnce() / resetExposureStartAt();
  // updateGlobalSettings ignores it if a client sends it.
  exposureStartAt: null,
  dataRetentionDays: 180,
  notificationPollingSeconds: 10,
  lastProcessedCdrFilename: '',
  lastProcessedCdrTimestampUtc: '',
  emailNotifications: true,
  notifyInvoiceGenerated: true,
  notifyPaymentDue: true,
  notifyDisputes: true,
  notifyErrors: true,
  notifyPaymentReceived: true,
  notificationEmail: '',
  syncEmailProfiles: false,
  billingSmtpEmail: '',
  billingSmtpPassword: '',
  billingSmtpHost: '',
  billingSmtpPort: '',
  billingSmtpSecure: false,
  billingSmtpCertificateCheck: false,
  reportsSmtpEmail: '',
  reportsSmtpPassword: '',
  reportsSmtpHost: '',
  reportsSmtpPort: '',
  reportsSmtpSecure: false,
  reportsSmtpCertificateCheck: false,
  ratesSmtpEmail: '',
  ratesSmtpPassword: '',
  ratesSmtpHost: '',
  ratesSmtpPort: '',
  ratesSmtpSecure: false,
  ratesSmtpCertificateCheck: false,
  managementSmtpEmail: '',
  managementSmtpPassword: '',
  managementSmtpHost: '',
  managementSmtpPort: '',
  managementSmtpSecure: false,
  managementSmtpCertificateCheck: false,
  // Validation bounds — admin-editable via updateGlobalSettings (see below).
  // These values are only the *initial seed*; once a settings row exists in
  // the DB, the DB value is the source of truth.
  dataRetentionMinDays: 60,
  dataRetentionMaxDays: 180,
  notificationPollingMinSeconds: 5,
  notificationPollingMaxSeconds: 3600,
};

// Absolute floor/ceiling — NOT user-editable. These just stop an admin from
// setting a bound so extreme it defeats the purpose of having a cap
// (e.g. min=0, or max=100000 days). Everything between these is the
// admin's call and is fully configurable from the frontend.
const HARD_FLOOR_RETENTION_DAYS = 1;
const HARD_CEILING_RETENTION_DAYS = 3650; // 10 years
const HARD_FLOOR_POLLING_SECONDS = 1;
const HARD_CEILING_POLLING_SECONDS = 86400; // 24h

const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS);

const normalizeIncomingSettings = (raw = {}) => {
  const source = raw && typeof raw === 'object' ? raw : {};

  // Map known legacy keys to canonical settings keys.
  const legacyMapped = {
    ...source,
    dataRetentionDays: source.dataRetentionDays ?? source.dataretentiondays,
    notificationPollingSeconds:
      source.notificationPollingSeconds ?? source.notificationpollingseconds,
  };

  // Keep only supported settings keys.
  return SETTINGS_KEYS.reduce((acc, key) => {
    if (legacyMapped[key] !== undefined) {
      acc[key] = legacyMapped[key];
    }
    return acc;
  }, {});
};

/**
 * Normalises the exposure cutoff.
 * @returns {number|null} epoch ms; null when not set; NaN when the input is invalid.
 */
const normalizeExposureStartAt = (raw) => {
  if (raw === null || raw === undefined || raw === '') return null;
  const asNumber = Number(raw);
  if (Number.isFinite(asNumber) && asNumber > 0) return Math.trunc(asNumber);
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
};

const normalizeBillingClassTag = (tag) => String(tag || '').trim().toLowerCase();

const normalizeAddressLines = (value, fallback = []) => {
  if (Array.isArray(value)) {
    const lines = value
      .map((line) => String(line || '').trim())
      .filter(Boolean);
    return lines.length ? lines : fallback;
  }

  if (typeof value === 'string') {
    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return lines.length ? lines : fallback;
  }

  return fallback;
};

const normalizeBillingClassProfile = (tag, rawProfile = {}) => {
  const normalizedTag = normalizeBillingClassTag(tag);
  const base = {
    tag: normalizedTag,
    displayName: normalizedTag,
    companyName: '',
    addressLines: [],
    email: '',
    phone: '',
    paymentInfo: {
      beneficiaryName: '',
      bankName: '',
      swiftCode: '',
      accountNo: '',
      iban: '',
      bankAddress: '',
      accountCurrency: '',
    },
    footerText: '',
    logoFile: '', // file NAME only; set via the logo endpoints
  };

  const source = rawProfile && typeof rawProfile === 'object' ? rawProfile : {};
  const paymentInfoSource = source.paymentInfo && typeof source.paymentInfo === 'object'
    ? source.paymentInfo
    : {};

  return {
    ...base,
    ...source,
    tag: normalizedTag || base.tag,
    displayName: String(source.displayName || base.displayName || '').trim() || normalizedTag,
    companyName: String(source.companyName || base.companyName || '').trim(),
    addressLines: normalizeAddressLines(source.addressLines, base.addressLines),
    email: String(source.email || base.email || '').trim(),
    phone: String(source.phone || base.phone || '').trim(),
    paymentInfo: {
      ...base.paymentInfo,
      ...paymentInfoSource,
      beneficiaryName: String(paymentInfoSource.beneficiaryName || base.paymentInfo.beneficiaryName || '').trim(),
      bankName: String(paymentInfoSource.bankName || base.paymentInfo.bankName || '').trim(),
      swiftCode: String(paymentInfoSource.swiftCode || base.paymentInfo.swiftCode || '').trim(),
      accountNo: String(paymentInfoSource.accountNo || base.paymentInfo.accountNo || '').trim(),
      iban: String(paymentInfoSource.iban || base.paymentInfo.iban || '').trim(),
      bankAddress: String(paymentInfoSource.bankAddress || base.paymentInfo.bankAddress || '').trim(),
      accountCurrency: String(paymentInfoSource.accountCurrency || base.paymentInfo.accountCurrency || '').trim(),
    },
    footerText: String(source.footerText || base.footerText || '').trim(),
    logoFile: String(source.logoFile || '').trim(),
  };
};

const isBillingClassProfileValue = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;

  const hasCompanyFields = [
    'companyName',
    'displayName',
    'addressLines',
    'paymentInfo',
    'footerText',
  ].some((key) => Object.prototype.hasOwnProperty.call(value, key));

  const looksLikeCheckpoint = Object.prototype.hasOwnProperty.call(value, 'flowno')
    && Object.keys(value).length <= 2;

  return hasCompanyFields && !looksLikeCheckpoint;
};

async function getBillingClassProfiles() {
  const rows = await SystemSetting.findAll({
    where: {
      key: {
        [Op.notIn]: Array.from(BILLING_CLASS_RESERVED_KEYS),
      },
    },
    raw: true,
  });

  return rows
    .filter((row) => isBillingClassProfileValue(row.value))
    .map((row) => normalizeBillingClassProfile(row.key, row.value))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

async function getBillingClassProfile(tag) {
  const normalizedTag = normalizeBillingClassTag(tag);
  if (!normalizedTag || BILLING_CLASS_RESERVED_KEYS.has(normalizedTag)) {
    return null;
  }

  const row = await SystemSetting.findOne({
    where: { key: normalizedTag },
    raw: true,
  });

  if (!row || !isBillingClassProfileValue(row.value)) {
    return null;
  }

  return normalizeBillingClassProfile(normalizedTag, row.value || {});
}

async function upsertBillingClassProfile(tag, nextProfile = {}, updatedBy) {
  const normalizedTag = normalizeBillingClassTag(tag);
  if (!normalizedTag) {
    throw new Error('Billing class tag is required');
  }
  if (BILLING_CLASS_RESERVED_KEYS.has(normalizedTag)) {
    throw new Error(`Unsupported billing class tag: ${tag}`);
  }

  const current = (await getBillingClassProfile(normalizedTag)) || normalizeBillingClassProfile(normalizedTag, {});
  // The logo can only be changed through the logo endpoints, never via the profile body.
  // eslint-disable-next-line no-unused-vars
  const { logoFile: _ignoredLogoFile, logoUrl: _ignoredLogoUrl, ...safeNext } =
    nextProfile && typeof nextProfile === 'object' ? nextProfile : {};
  const merged = normalizeBillingClassProfile(normalizedTag, {
    ...current,
    ...safeNext,
  });

  await SystemSetting.upsert({
    key: normalizedTag,
    value: merged,
    updatedBy: updatedBy || null,
  });

  return merged;
}

async function getGlobalSettings() {
  const row = await SystemSetting.findByPk(SETTINGS_KEY);
  if (!row) {
    return { ...DEFAULT_SETTINGS };
  }
  const normalized = normalizeIncomingSettings(row.value || {});
  return {
    ...DEFAULT_SETTINGS,
    ...normalized,
  };
}

async function updateGlobalSettings(nextSettings, updatedBy) {
  const currentSettings = await getGlobalSettings();
  // companyLogoFile and exposureStartAt are controlled by their own endpoints only.
  // eslint-disable-next-line no-unused-vars
  const {
    companyLogoFile: _ignoredLogo,
    exposureStartAt: _ignoredExposureStart,
    ...incomingSettings
  } = nextSettings && typeof nextSettings === 'object' ? nextSettings : {};
  const normalizedNext = normalizeIncomingSettings(incomingSettings);
  const merged = {
    ...currentSettings,
    ...normalizedNext,
  };

  // ── Resolve + validate the bounds themselves (now admin-editable) ─────────
  // Only the hard floor/ceiling and min < max are enforced here; everything
  // in between is the admin's call from the frontend.
  const resolveBoundPair = (minKey, maxKey, hardFloor, hardCeiling, label) => {
    let min = Number(merged[minKey]);
    let max = Number(merged[maxKey]);

    if (!Number.isFinite(min) || !Number.isInteger(min)) min = currentSettings[minKey];
    if (!Number.isFinite(max) || !Number.isInteger(max)) max = currentSettings[maxKey];

    if (min < hardFloor || min > hardCeiling) {
      throw new Error(`${label} minimum must be between ${hardFloor} and ${hardCeiling}`);
    }
    if (max < hardFloor || max > hardCeiling) {
      throw new Error(`${label} maximum must be between ${hardFloor} and ${hardCeiling}`);
    }
    if (min >= max) {
      throw new Error(`${label} minimum (${min}) must be less than maximum (${max})`);
    }

    merged[minKey] = min;
    merged[maxKey] = max;
    return { min, max };
  };

  const { min: retentionMinDays, max: retentionMaxDays } = resolveBoundPair(
    'dataRetentionMinDays',
    'dataRetentionMaxDays',
    HARD_FLOOR_RETENTION_DAYS,
    HARD_CEILING_RETENTION_DAYS,
    'CDR data retention (days)',
  );

  const { min: pollingMinSeconds, max: pollingMaxSeconds } = resolveBoundPair(
    'notificationPollingMinSeconds',
    'notificationPollingMaxSeconds',
    HARD_FLOOR_POLLING_SECONDS,
    HARD_CEILING_POLLING_SECONDS,
    'Notification polling interval (seconds)',
  );

  // Validate dataRetentionDays against the (possibly just-updated) bounds
  if (!Number.isFinite(Number(merged.dataRetentionDays))) {
    merged.dataRetentionDays = DEFAULT_SETTINGS.dataRetentionDays;
  } else {
    const days = Number(merged.dataRetentionDays);
    if (days < retentionMinDays || days > retentionMaxDays) {
      throw new Error(`CDR data retention (days) must be between ${retentionMinDays} and ${retentionMaxDays}`);
    }
    merged.dataRetentionDays = days;
  }

  // Validate notificationPollingSeconds against the (possibly just-updated) bounds
  if (!Number.isFinite(Number(merged.notificationPollingSeconds))) {
    merged.notificationPollingSeconds = DEFAULT_SETTINGS.notificationPollingSeconds;
  } else {
    const seconds = Number(merged.notificationPollingSeconds);
    if (seconds < pollingMinSeconds || seconds > pollingMaxSeconds) {
      throw new Error(`Notification polling interval (seconds) must be between ${pollingMinSeconds} and ${pollingMaxSeconds}`);
    }
    merged.notificationPollingSeconds = seconds;
  }

  await SystemSetting.upsert({
    key: SETTINGS_KEY,
    value: merged,
    updatedBy: updatedBy || null,
  });

  return merged;
}

async function setCompanyLogoFile(fileName, updatedBy) {
  const current = await getGlobalSettings();
  await SystemSetting.upsert({
    key: SETTINGS_KEY,
    value: { ...current, companyLogoFile: String(fileName || '') },
    updatedBy: updatedBy || null,
  });
}

/**
 * One-time set of the exposure go-live cutoff (used by the Settings UI).
 * Refuses when already set (locked) or when the value is invalid / in the future.
 */
async function setExposureStartAtOnce(nextValue, updatedBy) {
  const current = await getGlobalSettings();
  if (normalizeExposureStartAt(current.exposureStartAt) !== null) {
    throw Object.assign(
      new Error('exposureStartAt is already set and locked'),
      { status: 409 },
    );
  }

  const next = normalizeExposureStartAt(nextValue);
  if (next === null || Number.isNaN(next)) {
    throw Object.assign(new Error('A valid start date is required'), { status: 400 });
  }
  if (next > Date.now()) {
    throw Object.assign(new Error('Start date cannot be in the future'), { status: 400 });
  }

  await SystemSetting.upsert({
    key: SETTINGS_KEY,
    value: { ...current, exposureStartAt: next },
    updatedBy: updatedBy || null,
  });
  return next;
}

/**
 * Lock bypass. NOT exposed in the UI — call only from an explicit admin "Reset Exposure" flow,
 * together with clearing exposure tables / CDR aggregation flags.
 */
async function resetExposureStartAt(nextValue, updatedBy) {
  const next = normalizeExposureStartAt(nextValue);
  if (Number.isNaN(next)) {
    throw Object.assign(new Error('exposureStartAt must be a valid date/time'), { status: 400 });
  }
  const current = await getGlobalSettings();
  await SystemSetting.upsert({
    key: SETTINGS_KEY,
    value: { ...current, exposureStartAt: next },
    updatedBy: updatedBy || null,
  });
  return next;
}

async function setBillingClassLogoFile(tag, fileName, updatedBy) {
  const normalizedTag = normalizeBillingClassTag(tag);
  const current = await getBillingClassProfile(normalizedTag);
  if (!current) {
    throw Object.assign(
      new Error(`Billing class profile not found for tag: ${normalizedTag}`),
      { status: 404 },
    );
  }
  await SystemSetting.upsert({
    key: normalizedTag,
    value: { ...current, logoFile: String(fileName || '') },
    updatedBy: updatedBy || null,
  });
}

module.exports = {
  DEFAULT_SETTINGS,
  getGlobalSettings,
  updateGlobalSettings,
  getBillingClassProfiles,
  getBillingClassProfile,
  upsertBillingClassProfile,
  setCompanyLogoFile,
  setBillingClassLogoFile,
  normalizeExposureStartAt,
  setExposureStartAtOnce,
  resetExposureStartAt,
};