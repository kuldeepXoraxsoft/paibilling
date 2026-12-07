"use strict";

const emailService = require("./EmailService");
const CustomerRateExcelService = require("./CustomerRateExcelService");
const CustomerRate = require("../models/CustomerRate");
const logger = require("../utils/logger")

const DEFAULT_BILLING_EXCEPTIONS = [
  { destination: "BRAZIL ALL", increments: "30/6" },
  { destination: "USA & CANADA ALL", increments: "6/6" },
  { destination: "Afghanistan Mobile AWCC", increments: "60/1" },
  { destination: "Algeria All", increments: "60/1" },
  { destination: "Belarus All", increments: "60/1" },
  { destination: "BRUNEI ALL", increments: "60/1" },
  { destination: "Burkina Faso All", increments: "60/1" },
  { destination: "CAMBODIA ALL", increments: "60/1" },
  { destination: "Cameroon All", increments: "60/1" },
  { destination: "China All", increments: "60/1" },
  { destination: "Colombia All", increments: "60/1" },
  { destination: "DRC of congo All", increments: "60/1" },
  { destination: "ETHIOPIA ALL", increments: "60/1" },
  { destination: "Indonesia  ALL", increments: "60/1" },
  { destination: "Kazakhstan All", increments: "60/1" },
  { destination: "Kyrgyzstan All", increments: "60/1" },
  { destination: "Libya All", increments: "60/1" },
  { destination: "Macao All", increments: "60/1" },
  { destination: "MACAO ALL", increments: "60/1" },
  { destination: "Malaysia ALL", increments: "60/1" },
  { destination: "Morocco Meditel and Orange", increments: "60/1" },
  { destination: "NEW ZEALAND ALL", increments: "60/1" },
  { destination: "Nicaragua All", increments: "60/1" },
  { destination: "Norway All", increments: "60/1" },
  { destination: "Philippines ALL", increments: "60/1" },
  {
    destination: "RUSSIA ALL Expect 7954 Russia Global Mobile",
    increments: "60/1",
  },
  { destination: "SAINT LUCIA ALL", increments: "60/1" },
  { destination: "Sierra Leone", increments: "60/1" },
  { destination: "SINGAPORE ALL", increments: "60/1" },
  { destination: "SOUTH KOREA ALL", increments: "60/1" },
  { destination: "South Sudan All", increments: "60/1" },
  { destination: "SUDAN MOBILE ZAIN & MTN  ALL", increments: "60/1" },
  { destination: "Sweden All", increments: "60/1" },
  { destination: "Tajikistan All", increments: "60/1" },
  { destination: "THAILAND ALL", increments: "60/1" },
  { destination: "Turkmenistan All", increments: "60/1" },
  { destination: "Uruguay ALL", increments: "60/1" },
  { destination: "Uruguay All", increments: "60/1" },
  { destination: "Uzbekistan All", increments: "60/1" },
  { destination: "Venezuela ALL", increments: "60/1" },
  { destination: "VIETNAM ALL", increments: "60/1" },
  { destination: "7954* Russia Global Mobile stat", increments: "60/60" },
  { destination: "AMERICAN SAMOA", increments: "60/60" },
  { destination: "ANGUILLA", increments: "60/60" },
  { destination: "AZERBAIJAN ALL", increments: "60/60" },
  { destination: "Benin All", increments: "60/60" },
  { destination: "COMOROS", increments: "60/60" },
  { destination: "COOK", increments: "60/60" },
  { destination: "DIEGO GARCIA", increments: "60/60" },
  { destination: "FIJI", increments: "60/60" },
  { destination: "FRENCH POLYNESIA", increments: "60/60" },
  { destination: "HAITI", increments: "60/60" },
  { destination: "INDIA", increments: "60/60" },
  { destination: "INMARSAT", increments: "60/60" },
  {
    destination: "INTERNATIONAL PREMIUM RATE SERVICE (979*)",
    increments: "60/60",
  },
  { destination: "IRIDIUM ALL(881*)", increments: "60/60" },
  { destination: "KIRIBATI ALL", increments: "60/60" },
  { destination: "LESOTHO", increments: "60/60" },
  { destination: "MALDIVES", increments: "60/60" },
  { destination: "MALI", increments: "60/60" },
  { destination: "MAURITANIA", increments: "60/60" },
  { destination: "MEXICO", increments: "60/60" },
  { destination: "MICRONESIA ALL", increments: "60/60" },
  { destination: "MYANMAR", increments: "60/60" },
  { destination: "NAURU ALL", increments: "60/60" },
  { destination: "NEPAL", increments: "60/60" },
  { destination: "NEW CALEDONIA", increments: "60/60" },
  {
    destination: "NEW SATELLITE ALL (871*872*873*874*884*885*887*889*)",
    increments: "60/60",
  },
  { destination: "NIUE ISLAND ALL", increments: "60/60" },
  { destination: "NORFOLK ISLAND", increments: "60/60" },
  { destination: "Oman All", increments: "60/60" },
  { destination: "PALAU ALL", increments: "60/60" },
  { destination: "PAPUA NEW GUINEA", increments: "60/60" },
  { destination: "QATAR", increments: "60/60" },
  { destination: "RESERVED GLOBAL SERVICE(999*)", increments: "60/60" },
  { destination: "RESERVED MARITIME(875*876*877*879*)", increments: "60/60" },
  { destination: "SAMOA WEST", increments: "60/60" },
  { destination: "SAO TOME AND PRINCIPE", increments: "60/60" },
  { destination: "SATELLITE ALL(882*)", increments: "60/60" },
  { destination: "SOLOMON ISLANDS", increments: "60/60" },
  { destination: "SRI LANKA", increments: "60/60" },
  { destination: "ST.HELENA", increments: "60/60" },
  { destination: "SUDAN Fixed", increments: "60/60" },
  { destination: "SUDAN MOBILE SUDATEL", increments: "60/60" },
  { destination: "SURINAME", increments: "60/60" },
  { destination: "TOGO ALL", increments: "60/60" },
  { destination: "TOKELAU ALL", increments: "60/60" },
  { destination: "TONG ALL", increments: "60/60" },
  { destination: "Tunisia All", increments: "60/60" },
  { destination: "TUVALU ALL", increments: "60/60" },
  { destination: "VANUATU", increments: "60/60" },
  { destination: "Wallis and Futuma All", increments: "60/60" },
  { destination: "ARMENIA ALL", increments: "60/1" },
  { destination: "Syria All", increments: "60/60" },
];

class CustomerRateEmailService {
  static getDefaultBillingExceptions() {
    return DEFAULT_BILLING_EXCEPTIONS.map((row) => ({ ...row }));
  }

  /**
   * @param {Array} comparison — CustomerRateService.getRateComparisonView() output.
   * @param {Array} [billingExceptions] — explicit list the user edited in the
   */
  static async sendRatesChangeEmail({
    account, trunk, trunkInfo, comparison,
    extraRecipients = [], cc = [], ownerEmail = null,
    billingExceptions,
    customMessage = null,
  }) {
    const rows = comparison || [];

    const excelBuffer = await CustomerRateExcelService.buildComparisonWorkbookBuffer(rows);
    const safeTrunkName = String(trunk).replace(/[^a-zA-Z0-9_-]/g, "_");
    const attachmentFileName = `Rate-notice-${safeTrunkName}-${Date.now()}.xlsx`;

    const buckets = {
      "Immediate Increase": [],
      "Immediate Decrease": [],
      "Pending Increase": [],
      "Pending Decrease": [],
      "No Change": [],
      "New": [],
      "Pending Delete": [],
    };
    const upcomingDates = [];
    const rateIdsToMarkSent = [];
    const processedIds = new Set();

    for (const entry of rows) {
      const processStep = (row, status, { trackUpcoming = true, dateOverride = null } = {}) => {
        if (!row) return;
        if (row.id != null) {
          if (processedIds.has(row.id)) return;
          processedIds.add(row.id);
        }

        // Pending Delete ke liye cutoffDate relevant hai
        const date = dateOverride || row.effectiveDate;

        buckets[status]?.push({
          destination: entry.areaName,
          areaPrefix: entry.areaPrefix,
          rate: row.rate,
          effectiveDate: date,
        });

        // No Change / Immediate wali rows ki date "upcoming" nahi hoti
        if (trackUpcoming && date && status !== "No Change") upcomingDates.push(date);
        if (row.id && !row.sent) rateIdsToMarkSent.push(row.id);
      };

      for (const step of entry.pending) {
        processStep(step.row, step.status, {
          dateOverride: step.status === "Pending Delete" ? step.cutoffDate : null,
        });
      }

      // Current row: sirf tab jab koi unsent change ho (sent => "No Change" aayega)
      if (entry.current && entry.currentStatus && entry.currentStatus !== "No Change") {
        processStep(entry.current, entry.currentStatus, { trackUpcoming: false });
      }
    }

    upcomingDates.sort();
    const nextEffectiveDate = upcomingDates[0] || null;

    const result = await emailService.sendRatesUpdateEmail(account, {
      trunkName: trunk,
      trunkPrefix: trunkInfo?.prefix,
      changeTracking: {
        immediateIncreases: buckets["Immediate Increase"],
        immediateDecreases: buckets["Immediate Decrease"],
        increases: buckets["Pending Increase"],
        decreases: buckets["Pending Decrease"],
        noChange: buckets["No Change"],
        newDestinations: buckets["New"],
        pendingDeletes: buckets["Pending Delete"],
        totalPendingChanges: Object.values(buckets).reduce((n, list) => n + list.length, 0),
      },
      customMessage,
      effectiveDate: nextEffectiveDate,
      billingExceptions:
        Array.isArray(billingExceptions) && billingExceptions.length > 0
          ? billingExceptions
          : DEFAULT_BILLING_EXCEPTIONS,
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

    if (rateIdsToMarkSent.length > 0) {
      try {
        await CustomerRate.update({ sent: true }, { where: { id: rateIdsToMarkSent } });
      } catch (err) {
        logger.error("[RatesEmail] Failed to mark rates as sent", err);
      }
    }

    return result;
  }
}

module.exports = CustomerRateEmailService;