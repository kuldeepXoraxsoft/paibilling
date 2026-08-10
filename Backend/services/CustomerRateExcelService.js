"use strict";

const ExcelJS = require("exceljs");

const STATUS_FILL = {
  New: "FFDFF5DF",
  "Pending Increase": "FFFCE0E0",
  "Pending Decrease": "FFDFF5DF",
  "No Change": null,
  "Pending Delete": "FFFFE0B2", // halka orange — warn ki rate hatne wali hai
};

class CustomerRateExcelService {
  /**
   * @param {Array} comparison — CustomerRateService.getRateComparisonView()
   *   output: [{ areaPrefix, areaName, destination, current, pending: [
   *     { row, status, comparedAgainstEffectiveDate, cutoffDate? }, ...
   *   ] }, ...]
   */
  static async buildComparisonWorkbookBuffer(comparison = []) {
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
      { header: "Effective Date", key: "effectiveDate", width: 14 },
      { header: "Cutoff Date", key: "cutoffDate", width: 14 },
      { header: "Status", key: "status", width: 16 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };

    const addRow = ({
      country, areaPrefix, areaName, oldBilling, newBilling, oldRate, newRate,
      effectiveDate, cutoffDate, status,
    }) => {
      const difference = oldRate != null && newRate != null ? +(newRate - oldRate).toFixed(6) : null;
      const row = sheet.addRow({
        country: country || "-",
        areaPrefix: areaPrefix || "-",
        areaName: areaName || "-",
        oldBilling: oldBilling || "-",
        newBilling: newBilling || "-",
        oldRate: oldRate ?? "-",
        newRate: newRate ?? "-",
        difference: difference ?? "-",
        effectiveDate: effectiveDate || "-",
        cutoffDate: cutoffDate || "-",
        status,
      });

      const fill = STATUS_FILL[status];
      if (fill) {
        row.eachCell((cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
        });
      }
      if (status !== "No Change") {
        row.getCell("newRate").font = { bold: true };
        row.getCell("newBilling").font = { bold: true };
      }
    };

    const billingOf = (row) => `${row.initialIncrement}/${row.subsequentIncrement}`;

    for (const entry of comparison) {
      const { areaPrefix, areaName, destination, current, pending } = entry;

      if (pending.length === 0) {
        // Koi pending change nahi — sirf current rate ko "No Change" dikhao.
        if (current) {
          addRow({
            country: destination,
            areaPrefix,
            areaName,
            oldBilling: billingOf(current),
            newBilling: billingOf(current),
            oldRate: Number(current.rate),
            newRate: Number(current.rate),
            effectiveDate: current.effectiveDate,
            cutoffDate: null,
            status: "No Change",
          });
        }
        continue;
      }

      // "Current" baseline row nahi dikhani — seedha pehle actual change se shuru,
      // uska "old" side khud current se aa jaata hai.
      let previous = current;
      for (const step of pending) {
        if (step.status === "Pending Delete") {
          // Delete-scheduled rate — ek hi line: kuch actually change nahi hua,
          // sirf status aur cutoff date dikhana hai.
          addRow({
            country: destination,
            areaPrefix,
            areaName,
            oldBilling: billingOf(step.row),
            newBilling: billingOf(step.row),
            oldRate: Number(step.row.rate),
            newRate: Number(step.row.rate),
            effectiveDate: step.row.effectiveDate,
            cutoffDate: step.cutoffDate || step.row.cutoffDate || null,
            status: "Pending Delete",
          });
          previous = step.row;
          continue;
        }

        addRow({
          country: destination,
          areaPrefix,
          areaName,
          oldBilling: previous ? billingOf(previous) : "-",
          newBilling: billingOf(step.row),
          oldRate: previous ? Number(previous.rate) : null,
          newRate: Number(step.row.rate),
          effectiveDate: step.row.effectiveDate,
          cutoffDate: null,
          status: step.status,
        });
        previous = step.row;
      }
    }

    sheet.getColumn("oldRate").numFmt = "#,##0.0000";
    sheet.getColumn("newRate").numFmt = "#,##0.0000";
    sheet.getColumn("difference").numFmt = "+#,##0.0000;-#,##0.0000;0";

    return workbook.xlsx.writeBuffer();
  }
}

module.exports = CustomerRateExcelService;