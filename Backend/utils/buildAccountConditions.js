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
      } catch (_) {}
    }
    return [...new Set(trimmed.split(',').map((v) => v.trim()).filter(Boolean))];
  }
  if (value == null) return [];
  const single = String(value).trim();
  return single ? [single] : [];
};

const buildAccountConditions = (account, vendorReport = false) => {
  const or = [];

  const authType  = vendorReport
    ? account.vendorauthenticationType
    : account.customerauthenticationType;
  const authValue = vendorReport
    ? account.vendorauthenticationValue
    : account.customerauthenticationValue;

  const normalizedAuthType = String(authType || '').trim().toLowerCase() || 'custom';
  const authValues = normalizeAuthValues(authValue);

  // ── 1. IP auth ────────────────────────────────────────────────────────────
  if (normalizedAuthType === 'ip' && authValues.length > 0) {
    authValues.forEach((v) => {
      or.push(vendorReport ? { calleeip: v } : { callerip: v });
    });
  }

  // ── 2. Custom / default auth ──────────────────────────────────────────────
  if (normalizedAuthType !== 'ip' && authValues.length > 0) {
    authValues.forEach((v) => {
      if (vendorReport) {
        or.push({ agentaccount: { [Op.like]: v } });
        or.push({ agentname:    { [Op.like]: v } });
      } else {
        or.push({ customeraccount: { [Op.like]: v } });
        or.push({ customername:    { [Op.like]: v } });
      }
    });
  }

  // ── 3. Fallback — authValue completely empty ──────────────────────────────
  if (or.length === 0) {
    const code = vendorReport ? account.vendorCode : account.customerCode;
    if (code) {
      const safeCode = String(code);
      if (vendorReport) {
        or.push({ agentaccount: { [Op.like]: safeCode } });
        or.push({ agentname:    { [Op.like]: safeCode } });
      } else {
        or.push({ customeraccount: { [Op.like]: safeCode } });
        or.push({ customername:    { [Op.like]: safeCode } });
      }
    }
  }

  return or;
};

module.exports = { buildAccountConditions, normalizeAuthValues };