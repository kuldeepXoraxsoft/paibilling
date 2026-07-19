"use strict";

const emailService = require("./EmailService");
const CustomerRateExcelService = require("./CustomerRateExcelService");
const CustomerRateDiffService = require("./CustomerRateDiffService");

class CustomerRateEmailService {
  static async sendRatesChangeEmail({ account, trunk, trunkInfo, currentRate, previousRate }) {
    const previousRows = previousRate?.rates?.map((r) => r.get({ plain: true })) ?? [];
    const currentRows = currentRate?.rates?.map((r) => r.get({ plain: true })) ?? [];
    const { summary } = CustomerRateDiffService.compare(previousRows, currentRows);

    const excelBuffer = await CustomerRateExcelService.buildComparisonWorkbookBuffer(previousRate, currentRate);
    const safeTrunkName = String(trunk).replace(/[^a-zA-Z0-9_-]/g, "_");
    const attachmentFileName = `rate-comparison-${safeTrunkName}-${Date.now()}.xlsx`;

    return emailService.sendRatesUpdateEmail(account, {
      trunkName: trunk,
      trunkPrefix: trunkInfo?.prefix,
      currentRate,
      previousRate,
      changeTracking: summary,
      effectiveDate: currentRate?.effectiveDate || null,
      attachments: [
        {
          filename: attachmentFileName,
          content: excelBuffer,
          contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      ],
    });
  }
}

module.exports = CustomerRateEmailService;