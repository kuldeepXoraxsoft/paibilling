"use strict";

const ExcelJS = require("exceljs");

const INCREASE_FILL = "FFFCE0E0";
const DECREASE_FILL = "FFDFF5DF";

const STATUS_FILL = {
  New: "FFDFF5DF",
  "Pending Increase": INCREASE_FILL,
  "Pending Decrease": DECREASE_FILL,
  "Immediate Increase": "FFF8B4B4", // gehra red
  "Immediate Decrease": "FFB7E4B7", // gehra green
  "No Change": null,
  "Pending Delete": "FFFFE0B2", // halka orange
};

class CustomerRateExcelService {
  /**
   * @param {Array} comparison — CustomerRateService.getRateComparisonView()
   */
  static async buildComparisonWorkbookBuffer(comparison = []) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Rate Comparison");

    sheet.columns = [
      { header: "Destination Name", key: "destinationName", width: 26 },
      { header: "Code", key: "code", width: 14 },
      { header: "Effective Date", key: "effectiveDate", width: 14 },
      { header: "Rate", key: "rate", width: 12 },
      { header: "Status", key: "status", width: 20 },
      { header: "Billing Increment", key: "billingIncrement", width: 18 },
    ];

    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEEEEEE" } };

    const addRow = ({ destinationName, code, effectiveDate, rate, status, billingIncrement }) => {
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
      const { areaPrefix, destination, current, currentStatus, pending } = entry;
      const base = { destinationName: destination, code: areaPrefix };
      const hasDelete = pending.some((s) => s.status === "Pending Delete");

      // Current row: pending na ho to hamesha; pending ho to sirf jab usme unsent change ho.
      // Pending Delete wali row chain mein already aati hai, duplicate nahi.
      if (current && !hasDelete && (pending.length === 0 || (currentStatus && currentStatus !== "No Change"))) {
        addRow({
          ...base,
          effectiveDate: current.effectiveDate,
          rate: Number(current.rate),
          status: currentStatus || "No Change",
          billingIncrement: billingOf(current),
        });
      }

      for (const step of pending) {
        addRow({
          ...base,
          // Pending Delete ke liye cutoffDate dikhao, purani effectiveDate nahi
          effectiveDate: step.status === "Pending Delete" ? step.cutoffDate : step.row.effectiveDate,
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