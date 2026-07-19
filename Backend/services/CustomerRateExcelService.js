"use strict";

const ExcelJS = require("exceljs");
const CustomerRateDiffService = require("./CustomerRateDiffService");

const STATUS_FILL = {
  Added: "FFDFF5DF",
  Removed: "FFFCE0E0",
  Changed: "FFFFF6D9",
  Unchanged: null,
};

const STATUS_LABEL = { added: "Added", removed: "Removed", changed: "Changed", unchanged: "Unchanged" };

class CustomerRateExcelService {
  static async buildComparisonWorkbookBuffer(previousRate, currentRate) {
    const previousRows = previousRate?.rates?.map((r) => r.get({ plain: true })) ?? [];
    const currentRows = currentRate?.rates?.map((r) => r.get({ plain: true })) ?? [];

    const { all } = CustomerRateDiffService.compare(previousRows, currentRows);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Rate Comparison");

    sheet.columns = [
      { header: "Country", key: "country", width: 20 },
      { header: "Area Prefix", key: "areaPrefix", width: 14 },
      { header: "Area Name", key: "areaName", width: 26 },
      { header: "Old Billing Plan", key: "oldBilling", width: 16 },
      { header: "New Billing Plan", key: "newBilling", width: 16 },
      { header: "Old Rate", key: "oldRate", width: 12 },
      { header: "New Rate", key: "newRate", width: 12 },
      { header: "Difference", key: "difference", width: 12 },
      { header: "Status", key: "status", width: 12 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFEEEEEE" },
    };

    for (const entry of all) {
      const statusLabel = STATUS_LABEL[entry.status] || "Unchanged";
      const oldRate = entry.previous ? Number(entry.previous.rate) : null;
      const newRate = entry.current ? Number(entry.current.rate) : null;
      const oldBilling = entry.previous?.billingCycle || "-";
      const newBilling = entry.current?.billingCycle || "-";
      const difference = oldRate != null && newRate != null ? +(newRate - oldRate).toFixed(6) : null;

      const row = sheet.addRow({
        country: entry.destination || "-",
        areaPrefix: entry.areaPrefix || "-",
        areaName: entry.areaName || "-",
        oldBilling,
        newBilling,
        oldRate: oldRate ?? "-",
        newRate: newRate ?? "-",
        difference: difference ?? "-",
        status: statusLabel,
      });

      const fill = STATUS_FILL[statusLabel];
      if (fill) {
        row.eachCell((cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
        });
      }

      if (statusLabel === "Changed") {
        row.getCell("newRate").font = { bold: true };
        row.getCell("newBilling").font = { bold: true };
        row.getCell("difference").font = { bold: true };
      }
    }

    sheet.getColumn("oldRate").numFmt = "#,##0.0000";
    sheet.getColumn("newRate").numFmt = "#,##0.0000";
    sheet.getColumn("difference").numFmt = "+#,##0.0000;-#,##0.0000;0";

    return workbook.xlsx.writeBuffer();
  }
}

module.exports = CustomerRateExcelService;