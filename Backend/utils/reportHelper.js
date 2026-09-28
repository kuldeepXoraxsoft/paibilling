const { literal } = require('sequelize');
const { getCountryFromNumber } = require('./countryUtils');

const normalizeAuthValues = (value) => {
  if (Array.isArray(value)) {
    return [...new Set(value.map((v) => String(v || '').trim()).filter(Boolean))];
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [...new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean))];
        }
      } catch (_) { /* fall through */ }
    }
    return [...new Set(trimmed.split(',').map((v) => v.trim()).filter(Boolean))];
  }
  if (value == null) return [];
  const single = String(value).trim();
  return single ? [single] : [];
};

// ---------------------------------------------------------------------------
// SQL fragment: STRING column -> numeric (NULL / '' -> 0)
// NOTE: fee/tax/feetime columns are varchar. One bad value (e.g. 'abc')
// makes the whole query throw, so callers must NOT swallow the error.
// ---------------------------------------------------------------------------
const num = (column) => `COALESCE(NULLIF(${column}::text, '')::numeric, 0)`;

// ---------------------------------------------------------------------------
// completedCall — feetime > 0 means the call was answered and billed
// ---------------------------------------------------------------------------
const completedCall = literal(`CASE WHEN ${num('feetime')} > 0 THEN 1 ELSE 0 END`);

// ---------------------------------------------------------------------------
// failedCall — feetime = 0 or NULL means unanswered / failed
// ---------------------------------------------------------------------------
const failedCall = literal(`CASE WHEN ${num('feetime')} = 0 THEN 1 ELSE 0 END`);

// ---------------------------------------------------------------------------
// durationSec — call duration in SECONDS (same column as completedCall)
// ---------------------------------------------------------------------------
const durationSec = literal(num('feetime'));

// ---------------------------------------------------------------------------
// revenue — customer-side billing fields
// ---------------------------------------------------------------------------
const revenue = literal(
  `(${num('fee')} + ${num('tax')} + ${num('suitefee')} + ${num('incomefee')} + ${num('incometax')})`,
);

// ---------------------------------------------------------------------------
// cost — vendor-side billing fields
// ---------------------------------------------------------------------------
const cost = literal(
  `(${num('agentfee')} + ${num('agenttax')} + ${num('agentsuitefee')})`,
);

// ---------------------------------------------------------------------------
// Standalone helpers
// ---------------------------------------------------------------------------
const tax = literal(num('tax'));
const incomeFee = literal(num('incomefee'));
const agentFee = literal(num('agentfee'));

// ---------------------------------------------------------------------------
// hour — UTC hour bucket (0-23) for hourly reports.
// starttime is BIGINT epoch-ms, so plain integer math is exact and cheap
// (no regex, no to_timestamp). Same result as EXTRACT(HOUR ... AT TIME ZONE 'UTC').
// ---------------------------------------------------------------------------
const hour = literal(`((starttime / 3600000) % 24)::int`);

// ---------------------------------------------------------------------------
// reportDate — UTC date for daily reports
// ---------------------------------------------------------------------------
const reportDate = literal(
  `DATE(to_timestamp(starttime / 1000.0) AT TIME ZONE 'UTC')`,
);

// ===========================================================================
// JS helper: strip VoIP routing prefix from calleee164
// ===========================================================================
/**
 * Prefix patterns observed in live data:
 *   "4004#"  "2004#"  "2006"  "1004#"  "2011#"  → numeric trunk codes
 *   "apexcc" "arptel"                             → text gateway prefixes
 */
const stripCallePrefix = (number) => {
  if (!number) return '';
  const s = String(number).trim();

  if (s.startsWith('apexcc')) return s.slice(6);
  if (s.startsWith('arptel')) return s.slice(6);

  if (/^\d{4}#/.test(s)) return s.slice(5);

  // 4-digit trunk without '#', only if followed by enough digits
  if (/^\d{4}\d{6,}/.test(s)) return s.slice(4);

  return s;
};

// ===========================================================================
// JS helpers: CDR ↔ account matching (post-query partitioning)
// ===========================================================================
const matchesCDRAuthentication = (cdr, account, isVendor = false) => {
  if (!cdr || !account) return false;

  const authType = isVendor
    ? (account.vendorauthenticationType || account.customerauthenticationType)
    : account.customerauthenticationType;

  const authValue = isVendor
    ? (account.vendorauthenticationValue || account.customerauthenticationValue)
    : account.customerauthenticationValue;

  const authValues = normalizeAuthValues(authValue);
  const normType = String(authType || '').trim().toLowerCase();

  // Fallback: no authType configured — match on account code
  if (!normType || authValues.length === 0) {
    const code = isVendor ? account.vendorCode : account.customerCode;
    const cdrField = isVendor ? cdr.agentaccount : cdr.customeraccount;
    if (!code) return false;
    return String(cdrField || '').trim().toLowerCase() === String(code).trim().toLowerCase();
  }

  if (normType === 'ip') {
    const cdrIp = String(isVendor ? (cdr.calleeip || '') : (cdr.callerip || '')).trim();
    return authValues.some((v) => cdrIp === String(v).trim());
  }

  if (normType === 'custom') {
    const normValues = authValues.map((v) => String(v).trim().toLowerCase());
    if (isVendor) {
      const agent = String(cdr.agentaccount || '').trim().toLowerCase();
      const agentName = String(cdr.agentname || '').trim().toLowerCase();
      return normValues.some((v) => agent === v || agentName === v);
    }
    const cust = String(cdr.customeraccount || '').trim().toLowerCase();
    const custName = String(cdr.customername || '').trim().toLowerCase();
    return normValues.some((v) => cust === v || custName === v);
  }

  return false;
};

/** Returns the first matching account for a CDR, or null. */
const matchCDRToAccount = (cdr, accounts, isVendor = false) => {
  if (!cdr || !accounts || accounts.length === 0) return null;
  for (const account of accounts) {
    if (matchesCDRAuthentication(cdr, account, isVendor)) return account;
  }
  return null;
};

/** Splits CDRs into matched [{cdr, account}] and unmatched [cdr]. */
const partitionCDRsByMatch = (cdrs, accounts, isVendor = false) => {
  const matched = [];
  const unmatched = [];
  cdrs.forEach((cdr) => {
    const account = matchCDRToAccount(cdr, accounts, isVendor);
    account ? matched.push({ cdr, account }) : unmatched.push(cdr);
  });
  return { matched, unmatched };
};

module.exports = {
  completedCall,
  failedCall,
  durationSec,
  revenue,
  cost,
  tax,
  incomeFee,
  agentFee,
  hour,
  reportDate,

  stripCallePrefix,
  getCountryFromNumber,
  matchesCDRAuthentication,
  matchCDRToAccount,
  partitionCDRsByMatch,
};