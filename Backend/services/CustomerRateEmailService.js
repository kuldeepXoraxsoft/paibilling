"use strict";

const emailService = require("./EmailService");
const CustomerRateExcelService = require("./CustomerRateExcelService");
const CountryCode = require("../models/CountryCode");

class CustomerRateEmailService {
  static async _resolveCountriesForPrefixes(prefixes) {
    const allCodes = await CountryCode.findAll({
      attributes: ["code", "country_name"],
      raw: true,
    });

    const sortedCodes = [...allCodes].sort((a, b) => String(b.code).length - String(a.code).length);

    const resolved = new Map();
    for (const prefix of prefixes) {
      const prefixStr = String(prefix);
      const match = sortedCodes.find((c) => prefixStr.startsWith(String(c.code)));
      resolved.set(prefix, match ? match.country_name : null);
    }
    return resolved;
  }

  /**
   * @param {Array} comparison — CustomerRateService.getRateComparisonView()
   */
  static async sendRatesChangeEmail({ account, trunk, trunkInfo, comparison, extraRecipients = [], cc = [], ownerEmail = null }) {
  const rows = comparison || [];

  const excelBuffer = await CustomerRateExcelService.buildComparisonWorkbookBuffer(rows);
  const safeTrunkName = String(trunk).replace(/[^a-zA-Z0-9_-]/g, "_");
  const attachmentFileName = `rate-comparison-${safeTrunkName}-${Date.now()}.xlsx`;

  const increases = [];
  const decreases = [];
  const noChange = [];
  const newDestinations = [];
  const pendingDeletes = [];
  const upcomingDates = [];

  for (const entry of rows) {
    for (const step of entry.pending) {
      const item = {
        destination: entry.destination,
        areaPrefix: entry.areaPrefix,
        rate: step.row.rate,
        effectiveDate: step.row.effectiveDate,
      };
      if (step.status === "Pending Increase") increases.push(item);
      else if (step.status === "Pending Decrease") decreases.push(item);
      else if (step.status === "No Change") noChange.push(item);
      else if (step.status === "New") newDestinations.push(item);
      else if (step.status === "Pending Delete") pendingDeletes.push(item);
      if (step.row.effectiveDate) upcomingDates.push(step.row.effectiveDate);
    }
  }

  upcomingDates.sort();
  const nextEffectiveDate = upcomingDates[0] || null;

  // ★ Country-wise billing cycle table
  const allPrefixes = rows.map((entry) => entry.areaPrefix);
  const countryByPrefix = await CustomerRateEmailService._resolveCountriesForPrefixes(allPrefixes);

  const stripAllSuffix = (name) => String(name || "").replace(/\s+all\s*$/i, "").trim();

  // ★ FIX: group key normalize karo (lowercase + trim), taaki "China" aur
  // "china " jaise variants ek hi bucket me jaayen. Display ke liye asli
  // (pehli baar dekha gaya) naam alag se rakha.
  const byCountryKey = new Map(); // normalizedKey -> { displayName, prefixRows: [...] }

  for (const entry of rows) {
    const referenceRow = entry.current || entry.pending[0]?.row;
    if (!referenceRow) continue;

    const rawCountry = countryByPrefix.get(entry.areaPrefix) || entry.destination || entry.areaName || "Unknown";
    const displayName = stripAllSuffix(rawCountry);
    const key = displayName.toLowerCase();

    if (!byCountryKey.has(key)) {
      byCountryKey.set(key, { displayName, prefixRows: [] });
    }
    byCountryKey.get(key).prefixRows.push({
      areaPrefix: entry.areaPrefix,
      initial: Number(referenceRow.initialIncrement),
      subsequent: Number(referenceRow.subsequentIncrement),
    });
  }

  // ★ FIX: har country ke groups ko alphabetically sort karo (country
  // name se), phir har group ke andar summary row + uske exceptions ko
  // saath rakho — end me global sort MAT lagao, warna grouping tut jaati
  // hai (prefixes number se alphabetically door chale jaate hain).
  const sortedCountries = [...byCountryKey.values()].sort((a, b) =>
    a.displayName.localeCompare(b.displayName),
  );

  const billingExceptions = [];
  for (const { displayName, prefixRows } of sortedCountries) {
    const counts = new Map();
    for (const r of prefixRows) {
      const key = `${r.initial}/${r.subsequent}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const [majorityKey] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];

    const exceptionRows = prefixRows.filter((r) => `${r.initial}/${r.subsequent}` !== majorityKey);

    // "All" sirf tab jab genuinely koi exception na ho
    const summaryLabel = exceptionRows.length === 0 ? `${displayName} All` : displayName;
    billingExceptions.push({ destination: summaryLabel, increments: majorityKey });

    // exceptions turant iske neeche, areaPrefix* format me
    for (const r of exceptionRows) {
      billingExceptions.push({ destination: `${r.areaPrefix}*`, increments: `${r.initial}/${r.subsequent}` });
    }
  }

  return emailService.sendRatesUpdateEmail(account, {
    trunkName: trunk,
    trunkPrefix: trunkInfo?.prefix,
    changeTracking: {
      increases,
      decreases,
      noChange,
      newDestinations,
      pendingDeletes,
      totalPendingChanges:
        increases.length + decreases.length + noChange.length + newDestinations.length + pendingDeletes.length,
    },
    effectiveDate: nextEffectiveDate,
    billingExceptions,
    attachments: [
      {
        filename: attachmentFileName,
        content: excelBuffer,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    ],
    extraRecipients,
    cc,
    ownerEmail,
  });
}
}

module.exports = CustomerRateEmailService;