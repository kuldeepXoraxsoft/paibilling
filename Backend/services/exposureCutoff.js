'use strict';

const { getGlobalSettings, normalizeExposureStartAt } = require('./system-settings');

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Exposure go-live cutoff.
 * @returns {Promise<number|null>} epoch ms (UTC); null = not configured.
 * Throws if settings cannot be read, so callers fail closed.
 */
async function getExposureCutoffMs() {
  const settings = await getGlobalSettings();
  const value = normalizeExposureStartAt(settings?.exposureStartAt);
  return Number.isFinite(value) ? value : null;
}

/**
 * VOS tables are daily (e_cdr_YYYYMMDD) and the VOS day can differ from UTC,
 * so step back one day to never miss the boundary table.
 * The exact cut is done per row on starttime.
 * (Only needed if you patch MySQLCDRFetcher.)
 */
function cutoffToTableDate(cutoffMs) {
  const d = new Date(cutoffMs - ONE_DAY_MS);
  const y  = d.getUTCFullYear();
  const m  = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${dd}`;
}

module.exports = { getExposureCutoffMs, cutoffToTableDate };