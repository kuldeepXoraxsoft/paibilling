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
      { header: "Destination Name", key: "destinationName", width: 26 },
      { header: "Code", key: "code", width: 14 },
      { header: "Effective Date", key: "effectiveDate", width: 14 },
      { header: "Rate", key: "rate", width: 12 },
      { header: "Status", key: "status", width: 16 },
      { header: "Billing Increment", key: "billingIncrement", width: 18 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };

    const addRow = ({
      destinationName, code, effectiveDate, rate, status, billingIncrement,
    }) => {
      const row = sheet.addRow({
        destinationName: destinationName || "-",
        code: code || "-",
        effectiveDate: effectiveDate || "-",
        rate: rate ?? "-",
        status,
        billingIncrement: billingIncrement || "-",
      });

      const fill = STATUS_FILL[status];
      if (fill) {
        row.eachCell((cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
        });
      }
      if (status !== "No Change") {
        row.getCell("rate").font = { bold: true };
        row.getCell("billingIncrement").font = { bold: true };
      }
    };

    const billingOf = (row) => `${row.initialIncrement}/${row.subsequentIncrement}`;

    for (const entry of comparison) {
      const { areaPrefix, destination, current, pending } = entry;

      if (pending.length === 0) {
        // Koi pending change nahi — sirf current rate ko "No Change" dikhao.
        if (current) {
          addRow({
            destinationName: destination,
            code: areaPrefix,
            effectiveDate: current.effectiveDate,
            rate: Number(current.rate),
            status: "No Change",
            billingIncrement: billingOf(current),
          });
        }
        continue;
      }

      for (const step of pending) {
        if (step.status === "Pending Delete") {
          addRow({
            destinationName: destination,
            code: areaPrefix,
            effectiveDate: step.row.effectiveDate,
            rate: Number(step.row.rate),
            status: "Pending Delete",
            billingIncrement: billingOf(step.row),
          });
          continue;
        }

        addRow({
          destinationName: destination,
          code: areaPrefix,
          effectiveDate: step.row.effectiveDate,
          rate: Number(step.row.rate),
          status: step.status,
          billingIncrement: billingOf(step.row),
        });
      }
    }

    sheet.getColumn("rate").numFmt = "#,##0.0000";

    return workbook.xlsx.writeBuffer();
  }
}

module.exports = CustomerRateExcelService;