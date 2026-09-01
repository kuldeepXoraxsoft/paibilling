"use strict";

const emailService = require("./EmailService");
const CustomerRateExcelService = require("./CustomerRateExcelService");

class CustomerRateEmailService {
  static async sendRatesChangeEmail({ account, trunk, trunkInfo, comparison, extraRecipients = [], cc = [], ownerEmail = null }) {
    const rows = comparison || [];

    const excelBuffer = await CustomerRateExcelService.buildComparisonWorkbookBuffer(rows);
    const safeTrunkName = String(trunk).replace(/[^a-zA-Z0-9_-]/g, "_");
    const attachmentFileName = `rate-comparison-${safeTrunkName}-${Date.now()}.xlsx`;

    // ★ arrays, not counts — template me `.forEach` chalta hai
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
      billingExceptions: [],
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