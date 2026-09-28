const { Op } = require('sequelize');

/* ===================== TRUNK UTILITIES ===================== */

const normalizeTrunkName = (name) =>
  String(name || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

const parseTrunks = (trunks) => {
  if (!trunks) return [];
  if (typeof trunks === 'string') {
    try {
      trunks = JSON.parse(trunks);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(trunks)) return [];
  return trunks.filter((t) => t && t.name && t.prefix);
};

const getTrunkSource = (account, vendorReport = false) =>
  parseTrunks(vendorReport ? account?.vendorTrunks : account?.customerTrunks);

const buildTrunkMapFromAccounts = (accounts, vendorReport = false) => {
  const map = {};

  for (const account of accounts) {
    for (const trunk of getTrunkSource(account, vendorReport)) {
      const key = normalizeTrunkName(trunk.name);
      const prefix = String(trunk.prefix).trim().toLowerCase();
      if (!key || !prefix) continue;
      if (!map[key]) map[key] = new Set();
      map[key].add(prefix);
    }
  }

  const result = {};
  for (const [key, set] of Object.entries(map)) {
    result[key] = Array.from(set).sort();
  }
  return result;
};

const buildAccountTrunkMap = (account, vendorReport = false) =>
  buildTrunkMapFromAccounts([account], vendorReport);

const buildGlobalTrunkMap = (accounts, vendorReport = false) =>
  buildTrunkMapFromAccounts(accounts, vendorReport);

const buildTrunkPrefixMap = buildGlobalTrunkMap;

const normalizeTrunkFilter = (trunk) => {
  const raw = String(trunk || '').trim().toUpperCase();
  if (!raw || raw === 'ALL') return '';

  if (['ORTP/TDM', 'ORTP_TDM', 'ORTP-TDM'].includes(raw)) return 'ORTP/TDM';

  return raw;
};

/* ===== Sorted-candidates cache: built once per trunk map reference ===== */
// NOTE: assumes an account trunk map is not mutated after it is built
// (buildAccountTrunkMap returns a fresh object and nothing edits it).
const candidatesCache = new WeakMap();

const getSortedCandidates = (accountTrunkMap) => {
  if (!accountTrunkMap || typeof accountTrunkMap !== 'object') return [];

  let cached = candidatesCache.get(accountTrunkMap);
  if (cached) return cached;

  const list = [];
  for (const [trunkName, prefixes] of Object.entries(accountTrunkMap)) {
    for (const prefix of prefixes) {
      list.push({ prefix: prefix.toLowerCase(), trunkName });
    }
  }
  // Array.prototype.sort is stable: same-length prefixes keep original order
  list.sort((a, b) => b.prefix.length - a.prefix.length);

  candidatesCache.set(accountTrunkMap, list);
  return list;
};

/**
 * Builds the SQL WHERE condition for trunk filtering.
 * Matches against calleee164 for vendor-side reports, callere164 for
 * customer-side reports — mirroring the same vendorReport-based e164
 * selection used everywhere else in the pipeline (buildAccountTrunkMap,
 * getCountryLookupFromCdrRow, stripTrunkPrefix consumers).
 *
 * @param {string} trunk           - Trunk name selected by the user
 * @param {object} globalTrunkMap  - Built from buildGlobalTrunkMap(accounts, vendorReport)
 * @param {boolean} vendorReport   - true = vendor side (calleee164), false = customer side (callere164)
 * @returns {object|null}          - Sequelize condition or null
 */
const getTrunkWhereCondition = (trunk, globalTrunkMap = {}, vendorReport = false) => {
  const normalized = normalizeTrunkFilter(trunk);
  if (!normalized) return null;

  const conditions = [];
  const lookupKey = normalizeTrunkName(normalized);
  const field = vendorReport ? 'callere164' : 'calleee164';

  const accountPrefixes = globalTrunkMap[lookupKey] || [];
  for (const prefix of accountPrefixes) {
    conditions.push({ [field]: { [Op.iLike]: `${prefix}%` } });
  }

  if (conditions.length === 0) return null;
  if (conditions.length === 1) return conditions[0];
  return { [Op.or]: conditions };
};

/**
 * Resolves the trunk name for a given e164 number.
 * Should be called with the ACCOUNT-SPECIFIC map (buildAccountTrunkMap)
 * so that trunk identification is accurate for that account only.
 *
 * @param {string} e164
 * @param {object} accountTrunkMap - Built from buildAccountTrunkMap(account, vendorReport)
 * @returns {string} Trunk name e.g. 'CC', 'ORTP/TDM', 'Other'
 */
const getTrunkName = (e164, accountTrunkMap = {}) => {
  if (!e164) return 'Other';

  const num = String(e164).toLowerCase();
  const candidates = getSortedCandidates(accountTrunkMap);

  for (let i = 0; i < candidates.length; i++) {
    if (num.startsWith(candidates[i].prefix)) {
      return candidates[i].trunkName;
    }
  }

  return 'Other';
};

/**
 * Strips the trunk prefix from an e164 number so the remaining digits
 * can be used for country code detection.
 * Should be called with the ACCOUNT-SPECIFIC map (buildAccountTrunkMap)
 * so that only this account's prefixes are stripped.
 *
 * If no configured prefix matches, returns the number UNCHANGED —
 * never guesses a digit count.
 *
 * @param {string} e164
 * @param {object} accountTrunkMap - Built from buildAccountTrunkMap(account, vendorReport)
 * @returns {string} The number with trunk prefix removed
 */
const stripTrunkPrefix = (e164, accountTrunkMap = {}) => {
  if (!e164) return '';

  const num = String(e164);
  const lower = num.toLowerCase();
  const candidates = getSortedCandidates(accountTrunkMap);

  for (let i = 0; i < candidates.length; i++) {
    const { prefix } = candidates[i];
    if (lower.startsWith(prefix)) {
      return num.substring(prefix.length);
    }
  }

  return num;
};

module.exports = {
  normalizeTrunkName,
  normalizeTrunkFilter,
  parseTrunks,
  buildAccountTrunkMap,
  buildGlobalTrunkMap,
  buildTrunkPrefixMap,
  getTrunkWhereCondition,
  getTrunkName,
  stripTrunkPrefix,
};