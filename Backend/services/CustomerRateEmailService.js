"use strict";

const emailService = require("./EmailService");
const CustomerRateExcelService = require("./CustomerRateExcelService");

class CustomerRateEmailService {
  /**
   * @param {Array} comparison — CustomerRateService.getRateComparisonView()
   *   output.
   */
  static async sendRatesChangeEmail({ account, trunk, trunkInfo, comparison, extraRecipients = [], cc = [], ownerEmail = null }) {
    const rows = comparison || [];

    const excelBuffer = await CustomerRateExcelService.buildComparisonWorkbookBuffer(rows);
    const safeTrunkName = String(trunk).replace(/[^a-zA-Z0-9_-]/g, "_");
    const attachmentFileName = `rate-comparison-${safeTrunkName}-${Date.now()}.xlsx`;

    let increases = 0;
    let decreases = 0;
    let noChange = 0;
    let newDestinations = 0;
    let pendingDeletes = 0;
    const upcomingDates = [];

  for (const entry of rows) {
    for (const step of entry.pending) {
      if (step.status === "Pending Increase") increases++;
      else if (step.status === "Pending Decrease") decreases++;
      else if (step.status === "No Change") noChange++;
      else if (step.status === "New") newDestinations++;
      else if (step.status === "Pending Delete") pendingDeletes++;   // 👈 naya add karo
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
        totalPendingChanges: increases + decreases + noChange + newDestinations + pendingDeletes,
      },
      effectiveDate: nextEffectiveDate,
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