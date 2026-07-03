const CountryCode = require('../models/CountryCode');
const { stripTrunkPrefix } = require('./trunkUtils');

let countryCodesCache = null;
let cacheTimestamp = null;
const CACHE_DURATION = 1000 * 60 * 5; // 5 minutes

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

const getCountryFromNumber = (number, countryCodes = []) => {
  if (!number) return 'Unknown';
  const cleaned = stripIntlPrefix(number);
  const sortedCodes = [...countryCodes].sort((a, b) => b.code.length - a.code.length);
  for (const cc of sortedCodes) {
    if (cleaned.startsWith(cc.code)) return cc.country_name;
  }
  return 'Unknown';
};

const getCountryCallingCodeFromNumber = (number, countryCodes = []) => {
  if (!number) return '';
  const cleaned = stripIntlPrefix(number);
  const sortedCodes = [...countryCodes].sort((a, b) => b.code.length - a.code.length);
  for (const cc of sortedCodes) {
    if (cleaned.startsWith(cc.code)) return `+${cc.code}`;
  }
  return '';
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