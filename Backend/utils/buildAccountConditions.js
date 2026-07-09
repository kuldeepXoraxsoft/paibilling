const { Op } = require('sequelize');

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
      } catch (_) { /* fall through to comma-split */ }
    }
    return [...new Set(trimmed.split(',').map((v) => v.trim()).filter(Boolean))];
  }
  if (value == null) return [];
  const single = String(value).trim();
  return single ? [single] : [];
};

/**
 * Builds Sequelize WHERE-OR conditions for matching CDRs to an account.
 *
 * Matching semantics are aligned with reportHelper.js's matchesCDRAuthentication():
 * case-insensitive, EXACT match — never substring. Uses Op.iLike WITHOUT
 * wildcards (Postgres-specific case-insensitive equality), instead of
 * Op.like which is case-sensitive exact match and would miss rows that
 * differ only in case.
 */
const buildAccountConditions = (account, vendorReport = false) => {
  const or = [];

  const authType  = vendorReport
    ? (account.vendorauthenticationType || account.customerauthenticationType)
    : account.customerauthenticationType;
  const authValue = vendorReport
    ? (account.vendorauthenticationValue || account.customerauthenticationValue)
    : account.customerauthenticationValue;

  const normalizedAuthType = String(authType || '').trim().toLowerCase() || 'custom';
  const authValues = normalizeAuthValues(authValue);

  // ── 1. IP auth — exact match, no case/wildcard concerns ──────────────────
  if (normalizedAuthType === 'ip' && authValues.length > 0) {
    authValues.forEach((v) => {
      or.push(vendorReport ? { calleeip: v.trim() } : { callerip: v.trim() });
    });
    return or; // IP auth is authoritative — don't fall through to code matching
  }

  // ── 2. Custom / default auth — case-insensitive EXACT match ──────────────
  if (normalizedAuthType !== 'ip' && authValues.length > 0) {
    authValues.forEach((v) => {
      const trimmed = v.trim();
      if (vendorReport) {
        or.push({ agentaccount: { [Op.iLike]: trimmed } });
        or.push({ agentname:    { [Op.iLike]: trimmed } });
      } else {
        or.push({ customeraccount: { [Op.iLike]: trimmed } });
        or.push({ customername:    { [Op.iLike]: trimmed } });
      }
    });
  }

  // ── 3. Fallback — authValue completely empty, match on account code ──────
  if (or.length === 0) {
    const code = vendorReport ? account.vendorCode : account.customerCode;
    if (code) {
      const safeCode = String(code).trim();
      if (vendorReport) {
        or.push({ agentaccount: { [Op.iLike]: safeCode } });
        or.push({ agentname:    { [Op.iLike]: safeCode } });
      } else {
        or.push({ customeraccount: { [Op.iLike]: safeCode } });
        or.push({ customername:    { [Op.iLike]: safeCode } });
      }
    }
  }

  return or;
};

module.exports = { buildAccountConditions, normalizeAuthValues };