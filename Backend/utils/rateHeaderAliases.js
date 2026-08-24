"use strict";

const normalizeHeader = (header) =>
  String(header ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-/().[\]]/g, "");

const RAW_ALIASES = {
  areaName: ["areaname", "area", "description", "Area Name", "Destination", "destination"],
  areaPrefix: ["areaprefix", "prefix", "code", "codes", "AreaCode", "Area Prefix"],
  rate: [
    "rate",
    "Rate/Minute",
    "RatePerMinute",
    "RatePerMin",
    "RatePerMinuteUSD",
    "RatePerMinUSD",
    "RatePerMinute (USD)",
    "RatePerMin (USD)",
    "rateperminusd",
    "rateperminusd",
    "ratepermin",
    "rateperminuteusd",
    "rateminute",
    "rateperminute",
    "Rate",
    "RatePerMin",
    "Rate Per Minute (USD)",
    "ratepermin",
    "rateperminuteusd",
  ],
  effectiveDate: [
    "effectivedate",
    "Effective Date",
    "EffectiveDate",
    "effective date",
    "effdate",
    "Date",
    "date",
    "eff date",
    "EffDate",
    "startdate",
    "Start Date",
    "applicablefrom",
    "Applicable From",
    "validfrom",
    "Valid From",
  ],
};

const ALIASES = Object.fromEntries(
  Object.entries(RAW_ALIASES).map(([field, aliases]) => [
    field,
    new Set(aliases.map(normalizeHeader)),
  ]),
);

// NOTE: effectiveDate is intentionally NOT in this list — buildHeaderMap
// takes its `required` list as a parameter per-call (see CustomerRateParser),
// so callers decide what's mandatory rather than it being hardcoded here.
const REQUIRED_FIELDS = ["areaPrefix", "rate"];
const ALL_FIELDS = Object.keys(RAW_ALIASES);

function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prevRow = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const currRow = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      currRow[j] = Math.min(
        prevRow[j] + 1, // deletion
        currRow[j - 1] + 1, // insertion
        prevRow[j - 1] + cost, // substitution
      );
    }
    prevRow = currRow;
  }
  return prevRow[b.length];
}

function similarity(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

const FUZZY_THRESHOLD = 0.75;

/**
 * Resolves a single normalized header to a canonical field name, trying
 * exact alias match first, then fuzzy match against every alias of every
 * field. Returns null if nothing clears the threshold.
 */
function resolveHeaderToField(normalizedHeader) {
  for (const field of ALL_FIELDS) {
    if (ALIASES[field].has(normalizedHeader)) return field;
  }

  let bestField = null;
  let bestScore = 0;
  for (const field of ALL_FIELDS) {
    for (const alias of ALIASES[field]) {
      const score = similarity(normalizedHeader, alias);
      if (score > bestScore) {
        bestScore = score;
        bestField = field;
      }
    }
  }

  return bestScore >= FUZZY_THRESHOLD ? bestField : null;
}

/**
 * Builds a { originalHeader -> canonicalField } map for one sheet's header
 * row, and reports any of `options.required` that couldn't be resolved.
 * `required` defaults to REQUIRED_FIELDS but callers (e.g. the parser,
 * since effectiveDate is now mandatory too) can pass their own list.
 */
function buildHeaderMap(originalHeaders, options = {}) {
  const required = options.required || REQUIRED_FIELDS;
  const headerMap = {};
  const resolvedFields = new Set();

  for (const original of originalHeaders) {
    const normalized = normalizeHeader(original);
    if (!normalized) continue;
    const field = resolveHeaderToField(normalized);
    if (field && !resolvedFields.has(field)) {
      headerMap[original] = field;
      resolvedFields.add(field);
    }
  }

  const missingRequired = required.filter((f) => !resolvedFields.has(f));

  return { headerMap, resolvedFields, missingRequired };
}

module.exports = {
  normalizeHeader,
  resolveHeaderToField,
  buildHeaderMap,
  REQUIRED_FIELDS,
  ALL_FIELDS,
};