const CountryCode = require('../models/CountryCode');
const { stripTrunkPrefix } = require('./trunkUtils');

let countryCodesCache = null;
let cacheTimestamp = null;
const CACHE_DURATION = 1000 * 60 * 5; // 5 minutes
const MEMO_LIMIT = 50000;

const getCountryCodes = async () => {
  if (!countryCodesCache || Date.now() - cacheTimestamp > CACHE_DURATION) {
    countryCodesCache = await CountryCode.findAll({ raw: true });
    cacheTimestamp = Date.now();
  }
  return countryCodesCache;
};

const stripIntlPrefix = (number) => {
  if (!number) return '';
  return String(number).replace(/^(\+|00)/, '');
};

/* ===== Prefix index: built once per countryCodes array reference ===== */
const indexCache = new WeakMap();

const buildIndex = (countryCodes) => {
  const byCode = new Map();
  let maxLen = 0;
  let fallback = null; // rows with empty code (matched everything in old logic)

  for (const cc of countryCodes) {
    const code = String(cc.code ?? '');
    if (!code) {
      if (!fallback) fallback = cc;
      continue;
    }
    if (!byCode.has(code)) byCode.set(code, cc); // first wins, same as stable sort
    if (code.length > maxLen) maxLen = code.length;
  }

  return { byCode, maxLen, fallback, memo: new Map() };
};

const getIndex = (countryCodes) => {
  if (!Array.isArray(countryCodes)) return buildIndex([]);
  let idx = indexCache.get(countryCodes);
  if (!idx) {
    idx = buildIndex(countryCodes);
    indexCache.set(countryCodes, idx);
  }
  return idx;
};

const findCountryMatch = (number, countryCodes) => {
  if (!number) return null;
  const cleaned = stripIntlPrefix(number);
  const idx = getIndex(countryCodes);

  if (idx.memo.has(cleaned)) return idx.memo.get(cleaned);

  let hit = null;
  for (let len = Math.min(idx.maxLen, cleaned.length); len >= 1; len--) {
    hit = idx.byCode.get(cleaned.slice(0, len));
    if (hit) break;
  }
  if (!hit) hit = idx.fallback;

  if (idx.memo.size >= MEMO_LIMIT) idx.memo.clear();
  idx.memo.set(cleaned, hit);
  return hit;
};

const getCountryFromNumber = (number, countryCodes = []) => {
  if (!number) return 'Unknown';
  const hit = findCountryMatch(number, countryCodes);
  return hit ? hit.country_name : 'Unknown';
};

const getCountryCallingCodeFromNumber = (number, countryCodes = []) => {
  if (!number) return '';
  const hit = findCountryMatch(number, countryCodes);
  return hit ? `+${hit.code}` : '';
};

const getCountryLookupFromCdrRow = (row, vendorReport = false) => {
  if (!row) return { value: '', trunkResolved: true };
  const e164 = row.calleee164;
  const trunkMap = row._account?.trunkPrefixMap || {};
  const stripped = stripTrunkPrefix(e164, trunkMap);
  const trunkResolved = stripped !== e164;

  return { value: stripped, trunkResolved };
};

const UNMAPPED_TRUNK_LABEL = 'Others (Unmapped Trunk)';

module.exports = {
  getCountryCodes,
  getCountryFromNumber,
  getCountryCallingCodeFromNumber,
  getCountryLookupFromCdrRow,
  UNMAPPED_TRUNK_LABEL,
};