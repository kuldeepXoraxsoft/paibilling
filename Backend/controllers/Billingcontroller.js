const fs = require("fs");
const path = require("path");
const { Op, fn, col } = require("sequelize");
const { parsePhoneNumberFromString } = require("libphonenumber-js");
const puppeteer = require("puppeteer");
const moment = require("moment");
const sequelize = require("../config/database");
const H = require("../utils/reportHelper");
const Invoice = require("../models/Invoice");
const InvoiceItem = require("../models/InvoiceItem");
const Payment = require("../models/Payment");
const PaymentAllocation = require("../models/PaymentAllocation");
const CDR = require("../models/CDR");
const Account = require("../models/Account");
const CountryCode = require("../models/CountryCode");
const BillingAutomationService = require("../services/BillingAutomationService");
const EmailService = require("../services/EmailService");
const { getBillingClassProfile, getGlobalSettings } = require("../services/system-settings");
const { createNotification } = require("../services/notification-service");
const {
  addDays,
  calculateNextBillingDate,
  calculatePrevBillingDate,
  getInitialLastBillingDate,
  normalizeDateOnly,
} = require("../utils/CalendarBillingCalculator");

let hasLoggedPuppeteerExecutablePath = false;

/* ===================== HELPER: FORMAT TIME ===================== */
const formatTime = (date, hour = 0, isEnd = false) => {
  if (!date) return null;

  // Handle numeric strings (Unix timestamps)
  const numericDate = Number(date);
  const d = !isNaN(numericDate) ? new Date(numericDate) : new Date(date);

  if (isNaN(d.getTime())) return null;

  d.setUTCHours(hour, isEnd ? 59 : 0, isEnd ? 59 : 0, isEnd ? 999 : 0);
  return d.getTime().toString();
};

const addDaysAsDateOnly = (dateValue, days) => {
  return addDays(dateValue, days);
};

const syncInvoiceBillingDates = async (account, invoiceType, invoicePeriodEnd, transaction) => {
  if (!account || !invoicePeriodEnd) return;

  const updates = BillingAutomationService.buildStreamUpdates(
    account,
    invoiceType,
    invoicePeriodEnd,
  );

  if (Object.keys(updates).length > 0) {
    await account.update(updates, { transaction });
  }
};

const getBillingDateSnapshot = (account) => {
  if (!account) return null;

  const data = account.toJSON ? account.toJSON() : account;
  return {
    accountId: data.id,
    accountCode: data.customerCode || data.vendorCode || data.gatewayId || null,
    accountRole: data.accountRole || null,
    customerLastBillingDate: data.customerLastBillingDate || null,
    customerNextBillingDate: data.customerNextBillingDate || null,
  };
};

const recalculateCustomerBillingDatesAfterDelete = async (account, deletedInvoice, transaction) => {
  if (!account) return;

  const customerLookupConditions = [];
  if (account.customerCode) {
    customerLookupConditions.push({ customerCode: account.customerCode });
  }
  if (account.gatewayId) {
    customerLookupConditions.push({ customerCode: account.gatewayId });
    customerLookupConditions.push({ customerGatewayId: account.gatewayId });
  }
  if (account.accountId) {
    customerLookupConditions.push({ customerGatewayId: account.accountId });
  }

  // Always anchor to the latest remaining invoice after deletion.
  // This prevents deleting an older invoice from rewinding billing dates
  // when newer invoices still exist.
  const latestRemainingInvoice = await Invoice.findOne({
    where: customerLookupConditions.length > 0 ? { [Op.or]: customerLookupConditions } : { customerCode: account.customerCode },
    order: [["billingPeriodEnd", "DESC"], ["createdAt", "DESC"]],
    transaction,
  });

  const latestRemainingInvoiceStart = latestRemainingInvoice?.billingPeriodStart
    ? addDaysAsDateOnly(latestRemainingInvoice.billingPeriodStart, 0)
    : null;
  const deletedInvoiceEnd = addDaysAsDateOnly(deletedInvoice?.billingPeriodEnd, 0);
  let lastBillingDate = latestRemainingInvoiceStart
    || (deletedInvoiceEnd
      ? calculatePrevBillingDate(deletedInvoiceEnd, account.billingCycle || 'monthly')
      : null)
    || getInitialLastBillingDate(account.billingCycle || 'monthly', account.billingStartDate || account.createdAt || new Date());

  // If any invoice remains, the last billing date should be that invoice's period end.
    if (latestRemainingInvoiceStart) {
      lastBillingDate = latestRemainingInvoiceStart;
    }

  // Safety: deleting an invoice must never move billing cursors forward.
  const currentLast = normalizeDateOnly(account.customerLastBillingDate);
  let wasClampedToCurrentLast = false;
  if (lastBillingDate && currentLast && lastBillingDate > currentLast) {
    lastBillingDate = currentLast;
    wasClampedToCurrentLast = true;
  }

  if (!lastBillingDate) return;

  const nextBillingDate = calculateNextBillingDate(lastBillingDate, account.billingCycle || 'monthly');
    const updates = latestRemainingInvoiceStart && !wasClampedToCurrentLast
        ? BillingAutomationService.buildStreamUpdates(account, "customer", latestRemainingInvoice?.billingPeriodEnd)
    : {
        customerLastBillingDate: lastBillingDate,
        customerNextBillingDate: nextBillingDate,
        lastbillingdate: lastBillingDate,
        nextbillingdate: nextBillingDate,
      };

  await account.update(updates, { transaction });
};

const deleteInvoiceWithBillingRestore = async (invoiceId) => {
  const transaction = await sequelize.transaction();

  try {
    const isNumeric = /^\d+$/.test(String(invoiceId));
    if (!isNumeric) {
      await transaction.rollback();
      return {
        success: false,
        status: 404,
        body: {
          success: false,
          error: "Invoice not found",
        },
      };
    }

    const invoice = await Invoice.findByPk(invoiceId, { transaction });
    if (!invoice) {
      await transaction.rollback();
      return {
        success: false,
        status: 404,
        body: {
          success: false,
          error: "Invoice not found",
        },
      };
    }

    if (!["draft", "pending", "cancelled"].includes(invoice.status)) {
      await transaction.rollback();
      return {
        success: false,
        status: 400,
        body: {
          success: false,
          error: "Only draft, cancelled, or pending invoices can be deleted",
        },
      };
    }

    await InvoiceItem.destroy({
      where: { invoiceId: invoice.id },
      transaction,
    });

    const account = await resolveInvoiceAccount(invoice, transaction);
    if (!account) {
      await transaction.rollback();
      return {
        success: false,
        status: 409,
        body: {
          success: false,
          error: "Unable to resolve account for this invoice. Billing dates were not updated.",
          invoiceRef: {
            id: invoice.id,
            customerCode: invoice.customerCode || null,
            customerGatewayId: invoice.customerGatewayId || null,
            customerName: invoice.customerName || null,
          },
        },
      };
    }

    const billingDatesBefore = getBillingDateSnapshot(account);

    await invoice.destroy({ transaction });
    await recalculateCustomerBillingDatesAfterDelete(account, invoice, transaction);

    let billingDatesAfter = null;
    if (account) {
      await account.reload({ transaction });
      billingDatesAfter = getBillingDateSnapshot(account);
    }

    await transaction.commit();

    return {
      success: true,
      status: 200,
      body: {
        success: true,
        message: "Invoice deleted successfully",
        billingDateRestore: {
          accountFound: Boolean(account),
          stream: "customer",
          before: billingDatesBefore,
          after: billingDatesAfter,
        },
      },
    };
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
};

/* ===================== HELPER: GET COUNTRY FROM NUMBER ===================== */
const getCountryFromNumber = (number, countryCodes) => {
  if (!number) return "Unknown";

  // remove + or 00
  let cleaned = number.toString().replace(/^(\+|00)/, "");

  // sort country codes by length (longest first)
  const sortedCodes = [...countryCodes].sort(
    (a, b) => b.code.length - a.code.length,
  );

  for (const cc of sortedCodes) {
    if (cleaned.startsWith(cc.code)) {
      return cc.country_name;
    }
  }

  return "Unknown";
};

const getCountryCallingCodeFromNumber = (number, countryCodes) => {
  if (!number) return "";

  const cleaned = number.toString().replace(/^(\+|00)/, "");
  const sortedCodes = [...countryCodes].sort((a, b) => b.code.length - a.code.length);

  for (const cc of sortedCodes) {
    if (cleaned.startsWith(cc.code)) {
      return `+${cc.code}`;
    }
  }

  return "";
};

/* ===================== HELPER: GET TRUNK NAME ===================== */
const getTrunkName = (number) => {
  if (!number) return "Unknown";
  const trunkPrefix = number.toString().substring(0, 5);
  if (trunkPrefix.startsWith("10")) return "NCLI";
  if (trunkPrefix.startsWith("20")) return "CLI";
  if (trunkPrefix.startsWith("30")) return "ORTP/TDM";
  if (trunkPrefix.startsWith("40")) return "CC";
  return "Unknown";
};

const normalizeAuthValues = (value) => {
  if (Array.isArray(value)) {
    return [
      ...new Set(value.map((v) => String(v || "").trim()).filter(Boolean)),
    ];
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return [
            ...new Set(
              parsed.map((v) => String(v || "").trim()).filter(Boolean),
            ),
          ];
        }
      } catch (_error) {
        // Fall through to comma-delimited parsing.
      }
    }

    return [
      ...new Set(
        trimmed
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    ];
  }

  if (value == null) return [];

  const single = String(value).trim();
  return single ? [single] : [];
};

/* ===================== HELPER: BUILD ACCOUNT CONDITIONS ===================== */
const buildAccountConditions = (account, vendorReport = false) => {
  const or = [];

  
  let authType, authValue;

  if (vendorReport) {
    // For vendors: ONLY use vendor auth fields, do NOT fall back to customer fields
    authType = account.vendorauthenticationType;
    authValue = account.vendorauthenticationValue;
  } else {
    // For customers: use customer auth fields only
    authType = account.customerauthenticationType;
    authValue = account.customerauthenticationValue;
  }

  const authValues = normalizeAuthValues(authValue);

  if (authType === "ip" && authValues.length > 0) {
    authValues.forEach((value) => {
      if (vendorReport) {
        // For vendor reports, we check calleeip (where we send calls to the vendor)
        or.push({ calleeip: value });
      } else {
        // For customer reports, we check callerip (where calls come from)
        or.push({ callerip: value });
      }
    });
  }

  if (authType === "custom" && authValues.length > 0) {
    authValues.forEach((value) => {
      const v = `${value}`;
      if (vendorReport) {
        or.push({ agentaccount: { [Op.like]: v } });
        or.push({ agentname: { [Op.like]: v } });
      } else {
        or.push({ customeraccount: { [Op.like]: v } });
        or.push({ customername: { [Op.like]: v } });
      }
    });
  }

  if (or.length === 0) {
    if (vendorReport) {
      const vCode = account.vendorCode || account.gatewayId;
      if (vCode) or.push({ agentaccount: vCode });
    } else {
      const cCode = account.customerCode || account.gatewayId;
      if (cCode) or.push({ customeraccount: cCode });
    }
  }

  return or;
};

/* ===================== HELPER: GENERATE INVOICE NUMBER ===================== */
const generateInvoiceNumber = async () => {
  const year = new Date().getFullYear();
  const month = String(new Date().getMonth() + 1).padStart(2, "0");

  const lastInvoice = await Invoice.findOne({
    where: {
      invoiceNumber: {
        [Op.like]: `INV-${year}-${month}-%`,
      },
    },
    order: [["createdAt", "DESC"]],
  });

  let sequence = 1;
  if (lastInvoice) {
    const lastNumber = lastInvoice.invoiceNumber.split("-").pop();
    sequence = parseInt(lastNumber) + 1;
  }

  return `INV-${year}-${month}-${String(sequence).padStart(4, "0")}`;
};

/* ===================== HELPER: GENERATE PAYMENT NUMBER ===================== */
const generatePaymentNumber = async () => {
  const year = new Date().getFullYear();
  const month = String(new Date().getMonth() + 1).padStart(2, "0");

  const lastPayment = await Payment.findOne({
    where: {
      paymentNumber: {
        [Op.like]: `PAY-${year}-${month}-%`,
      },
    },
    order: [["createdAt", "DESC"]],
  });

  let sequence = 1;
  if (lastPayment) {
    const lastNumber = lastPayment.paymentNumber.split("-").pop();
    sequence = parseInt(lastNumber) + 1;
  }

  return `PAY-${year}-${month}-${String(sequence).padStart(4, "0")}`;
};

const resolveInvoiceAccount = async (invoice, transaction = null) => {
  const tx = transaction ? { transaction } : {};

  // Prefer exact customer-code match first to avoid ambiguous OR lookups.
  if (invoice.customerCode) {
    const byCustomerCode = await Account.findOne({
      where: { customerCode: invoice.customerCode },
      ...tx,
    });
    if (byCustomerCode) return byCustomerCode;
  }

  // Backward compatibility: older invoices may use gatewayId or accountId in this field.
  if (invoice.customerGatewayId) {
    const byGatewayOrCodeOrAccountId = await Account.findOne({
      where: {
        [Op.or]: [
          { gatewayId: invoice.customerGatewayId },
          { customerCode: invoice.customerGatewayId },
          { accountId: invoice.customerGatewayId },
        ],
      },
      ...tx,
    });
    if (byGatewayOrCodeOrAccountId) return byGatewayOrCodeOrAccountId;
  }

  // Final fallback for legacy/dirty records.
  if (invoice.customerName) {
    return Account.findOne({
      where: { accountName: invoice.customerName },
      ...tx,
    });
  }

  return null;
};

const adjustAccountForInvoice = async (
  account,
  amount,
  transaction,
  direction,
) => {
  const normalizedAmount = Number(amount || 0);
  if (!account || normalizedAmount <= 0) return;

  if (account.billingType === "postpaid") {
    const currentBalance = Number(account.balance || 0);
    const nextBalance =
      direction === "consume"
        ? currentBalance - normalizedAmount
        : currentBalance + normalizedAmount;

    await account.update(
      {
        balance: parseFloat(nextBalance.toFixed(2)),
      },
      { transaction },
    );
    return;
  }

  const currentBalance = Number(account.balance || 0);
  const nextBalance =
    direction === "consume"
      ? currentBalance - normalizedAmount
      : currentBalance + normalizedAmount;

  await account.update(
    {
      balance: parseFloat(nextBalance.toFixed(2)),
    },
    { transaction },
  );
};

/* ===================== GENERATE INVOICE FROM CDRs ===================== */
exports.generateInvoice = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const {
      customerId,
      billingPeriodStart,
      billingPeriodEnd,
      taxRate = 0,
      discountAmount = 0,
      dueInDays = 7,
      notes,
      customerNotes,
    } = req.body;

    // Validate required fields
    if (!customerId || !billingPeriodStart || !billingPeriodEnd) {
      return res.status(400).json({
        success: false,
        error: "customerId, billingPeriodStart, and billingPeriodEnd are required",
      });
    }

    // Get account details - find by gatewayId, customerCode, or accountId
    const isNumeric = /^\d+$/.test(customerId);
    const accountWhere = {
      [Op.or]: [
        { gatewayId: customerId },
        { customerCode: customerId },
      ],
    };
    if (isNumeric) accountWhere[Op.or].push({ accountId: customerId });

    const account = await Account.findOne({
      where: accountWhere,
    });

    if (!account) {
      return res.status(404).json({
        success: false,
        error: "Customer not found",
      });
    }

    
    let adjustedBillingPeriodEnd = billingPeriodEnd;
    try {
      const accNext = normalizeDateOnly(account.customerNextBillingDate || account.nextbillingdate);
      const suppliedEnd = normalizeDateOnly(adjustedBillingPeriodEnd);
      if (accNext && suppliedEnd && suppliedEnd === accNext) {
        console.warn(`[Billing] Adjusting billingPeriodEnd from account.nextBillingDate to previous day for account ${account.id}`);
        adjustedBillingPeriodEnd = addDays(suppliedEnd, -1);
      }
    } catch (err) {
      // If addDays fails for any reason, continue with the original value
      console.warn('[Billing] Failed to apply defensive billingPeriodEnd adjustment:', err && err.message);
    }

    const normalizedBillingPeriodStart = formatTime(billingPeriodStart);
    const normalizedBillingPeriodEnd = formatTime(adjustedBillingPeriodEnd, 23, true);

    const duplicateInvoice = await Invoice.findOne({
      where: {
        customerCode: account.customerCode,
        billingPeriodStart: normalizedBillingPeriodStart,
        billingPeriodEnd: normalizedBillingPeriodEnd,
      },
      transaction,
    });

    if (duplicateInvoice) {
      await transaction.rollback();
      return res.status(409).json({
        success: false,
        error: "An invoice already exists for this customer and billing period",
      });
    }

    // Get country codes for mapping
    const countryCodes = await CountryCode.findAll({ raw: true });

    const authConditions = buildAccountConditions(account, false);

    if (authConditions.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Unable to build authentication conditions for this customer",
      });
    }

    const cdrWhere = {
      starttime: {
        [Op.between]: [
          normalizedBillingPeriodStart,
          normalizedBillingPeriodEnd,
        ],
      },
      [Op.or]: authConditions,
    };

    // Fetch CDR data for the billing period using authentication conditions (customer view)
    const cdrs = await CDR.findAll({
      attributes: [
        "customeraccount",
        "customername",
        "callere164",
        "calleee164",
        "calleegatewayid",
        [fn("COUNT", col("*")), "totalCalls"],
        [fn("SUM", H.completedCall), "completedCalls"],
        [fn("SUM", H.failedCall), "failedCalls"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
      ],
      where: cdrWhere,
      group: [
        "customeraccount",
        "customername",
        "callere164",
        "calleee164",
        "calleegatewayid",
      ],
      raw: true,
    });

    if (cdrs.length === 0) {
      return res.status(404).json({
        success: false,
        error: "No CDR records found for this customer in the billing period",
      });
    }

    // Group CDRs by destination country, prefix and trunk
    const groupedData = {};
    cdrs.forEach((cdr) => {
      let destination = "Unknown";
      let prefix = "";

      // Clean calleee164 and remove 5-digit trunk prefix
      const fullCalleee = cdr.calleee164
        ? cdr.calleee164.toString().replace(/^\+/, "")
        : "";
      const actualCalleee =
        fullCalleee.length > 5 ? fullCalleee.substring(5) : fullCalleee;

      const phoneNumber = parsePhoneNumberFromString("+" + actualCalleee);

      if (phoneNumber) {
        destination = getCountryFromNumber(actualCalleee, countryCodes);
        prefix = `+${phoneNumber.countryCallingCode}`;

        const national = phoneNumber.nationalNumber;

        if (!destination) {
          console.warn(
            "Failed to detect country for:",
            actualCalleee,
            phoneNumber,
          );
        }
      } else {
        console.warn("libphonenumber parsing failed for:", actualCalleee);
        destination = getCountryFromNumber(actualCalleee, countryCodes);
        prefix = getCountryCallingCodeFromNumber(actualCalleee, countryCodes)
          || (actualCalleee.length >= 6 ? `+${actualCalleee.substring(0, 3)}` : actualCalleee);
      }

      const trunk = getTrunkName(cdr.calleee164);
      const key = `${destination}|${prefix}|${trunk}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          destination,
          trunk,
          prefix,
          totalCalls: 0,
          completedCalls: 0,
          failedCalls: 0,
          duration: 0,
          revenue: 0,
        };
      }

      groupedData[key].totalCalls += Number(cdr.totalCalls);
      groupedData[key].completedCalls += Number(cdr.completedCalls);
      groupedData[key].failedCalls += Number(cdr.failedCalls);
      groupedData[key].duration += Number(cdr.duration);
      groupedData[key].revenue += Number(cdr.revenue);
    });

    // Generate invoice number
    const invoiceNumber = await generateInvoiceNumber();
    const invoiceDate = Date.now();
    const dueDate = Date.now() + dueInDays * 24 * 60 * 60 * 1000;

    // Calculate subtotal
    let subtotal = 0;
    let totalCallsCount = 0;
    const invoiceItems = Object.values(groupedData)
      .filter((item) => item.completedCalls > 0)
      .map((item, index) => {
        const amount = Number(item.revenue);
        subtotal += amount;
        totalCallsCount += Number(item.totalCalls);

        return {
          itemType: "call_charges",
          description: "",
          destination: item.destination,
          trunk: item.trunk,
          prefix: item.prefix,
          quantity: item.completedCalls,
          duration: item.duration,

          unitPrice: item.duration > 0 ? amount / (item.duration / 60): 0,
          amount: parseFloat(amount.toFixed(4)),
          totalCalls: item.completedCalls,
          completedCalls: item.completedCalls,
          failedCalls: item.failedCalls,
          asr:
            item.totalCalls > 0
              ? parseFloat(
                  ((item.completedCalls / item.totalCalls) * 100).toFixed(2),
                )
              : 0,
          acd:
            item.completedCalls > 0
              ? parseFloat((item.duration / item.completedCalls).toFixed(2))
              : 0,
          taxable: true,
          periodStart: normalizedBillingPeriodStart,
          periodEnd: normalizedBillingPeriodEnd,
          sortOrder: index,
        };
      });

    if (invoiceItems.length === 0) {
      return res.status(404).json({
        success: false,
        error:
          "No successful calls found for this customer in the billing period",
      });
    }

    // Calculate tax and total
    const taxAmount = subtotal * (taxRate / 100);
    const totalAmount = subtotal + taxAmount - discountAmount;

    // Platform linkage should use customer code
    const linkedCustomerCode = account.customerCode;

    const invoice = await Invoice.create(
      {
        invoiceNumber,
        customerGatewayId: linkedCustomerCode,
        customerName: account.accountName,
        customerCode: account.customerCode,
        customerEmail: account.email,
        customerAddress:
          account.addressLine1 +
          (account.addressLine2 ? ", " + account.addressLine2 : ""),
        customerPhone: account.phone,
        billingPeriodStart: normalizedBillingPeriodStart,
        billingPeriodEnd: normalizedBillingPeriodEnd,
        invoiceDate,
        dueDate,
        subtotal: parseFloat(subtotal.toFixed(4)),
        taxRate,
        taxAmount: parseFloat(taxAmount.toFixed(4)),
        discountAmount: parseFloat(discountAmount),
        totalAmount: parseFloat(totalAmount.toFixed(4)),
        balanceAmount: parseFloat(totalAmount.toFixed(4)),
        totalCalls: totalCallsCount,
        status: "pending",
        notes,
        customerNotes,
        generatedBy: req.user?.id || null,
      },
      { transaction },
    );

    // Create invoice items
    for (const item of invoiceItems) {
      await InvoiceItem.create(
        {
          invoiceId: invoice.id,
          ...item,
        },
        { transaction },
      );
    }

    await syncInvoiceBillingDates(account, "customer", adjustedBillingPeriodEnd, transaction);

    await transaction.commit();

    // Fetch complete invoice with items
    const completeInvoice = await Invoice.findByPk(invoice.id, {
      include: [
        {
          model: InvoiceItem,
          as: "items",
        },
      ],
    });

    // Do not auto-send invoice emails on generation.
    // Invoices are sent explicitly via the dedicated send-email endpoint.

    createNotification({
      title: "Invoice generated",
      message: `${completeInvoice.invoiceNumber} generated for ${completeInvoice.customerName}.`,
      type: "success",
      category: "invoice",
      metadata: {
        invoiceId: completeInvoice.id,
        settingGate: "notifyInvoiceGenerated",
      },
    }).catch((err) => {
      console.error("Failed to create invoice notification:", err);
    });

    res.json({
      success: true,
      message: "Invoice generated successfully",
      invoice: completeInvoice,
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Generate Invoice Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET ALL INVOICES ===================== */
exports.getAllInvoices = async (req, res) => {
  try {
    const {
      customerId,
      status,
      startDate,
      endDate,
      page = 1,
      limit = 50,
    } = req.query;

    const where = {};

    if (customerId) {
      const isNumeric = /^\d+$/.test(customerId);

      const accountWhere = {
        [Op.or]: [
          { gatewayId: customerId },
          { customerCode: customerId },
        ],
      };

      // Only add accountId to search if customerId is numeric
      if (isNumeric) {
        accountWhere[Op.or].push({ accountId: customerId });
      }

      const account = await Account.findOne({
        where: accountWhere,
      });
      if (account) {
        where.customerCode = account.customerCode;
      } else {
        // Fallback: search by customerId directly in the invoice's customerCode column
        where.customerCode = customerId;
      }
    }

    if (status) {
      where.status = status;
    }

    if (startDate && endDate) {
      where.invoiceDate = {
        [Op.between]: [formatTime(startDate), formatTime(endDate, 23, true)],
      };
    }

    const offset = (page - 1) * limit;

    const { count, rows } = await Invoice.findAndCountAll({
      where,
      order: [["invoiceDate", "DESC"]],
      limit: parseInt(limit),
      offset: parseInt(offset),
    });

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / limit),
      },
    });
  } catch (error) {
    console.error("Get All Invoices Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== SEARCH INVOICES BY ACCOUNT NAME ===================== */
exports.searchInvoicesByAccountName = async (req, res) => {
  try {
    const {
      accountName,
      accountname,
      search,
      status,
      startDate,
      endDate,
      page = 1,
      limit = 50,
    } = req.query;

    const rawSearch = (accountName || accountname || search || "").trim();

    if (!rawSearch) {
      return res.status(400).json({
        success: false,
        error: "accountName or search query is required",
      });
    }

    const where = {};

    if (status) {
      where.status = status;
    }

    if (startDate && endDate) {
      where.invoiceDate = {
        [Op.between]: [formatTime(startDate), formatTime(endDate, 23, true)],
      };
    }

    const matchedAccounts = await Account.findAll({
      where: {
        accountName: {
          [Op.iLike]: `%${rawSearch}%`,
        },
      },
      attributes: ["customerCode", "vendorCode", "gatewayId"],
      raw: true,
    });

    const candidateCodes = new Set();
    matchedAccounts.forEach((account) => {
      if (account.customerCode) candidateCodes.add(account.customerCode);
      if (account.vendorCode) candidateCodes.add(account.vendorCode);
      if (account.gatewayId) candidateCodes.add(account.gatewayId);
    });

    const orConditions = [
      { customerName: { [Op.iLike]: `%${rawSearch}%` } },
      { invoiceNumber: { [Op.iLike]: `%${rawSearch}%` } },
    ];

    if (candidateCodes.size > 0) {
      orConditions.push({
        customerCode: {
          [Op.in]: Array.from(candidateCodes),
        },
      });
    }

    where[Op.or] = orConditions;

    const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);

    const { count, rows } = await Invoice.findAndCountAll({
      where,
      order: [["invoiceDate", "DESC"]],
      limit: parseInt(limit, 10),
      offset,
    });

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: count,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        totalPages: Math.ceil(count / parseInt(limit, 10)),
      },
    });
  } catch (error) {
    console.error("Search Invoices By Account Name Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET INVOICE BY ID ===================== */
exports.getInvoiceById = async (req, res) => {
  try {
    const { id } = req.params;

    // Use specific where clause to avoid casting error if id is not numeric
    const isNumeric = /^\d+$/.test(id);
    const whereClause = isNumeric
      ? { [Op.or]: [{ id: parseInt(id) }, { invoiceNumber: id }] }
      : { invoiceNumber: id };

    const invoice = await Invoice.findOne({
      where: whereClause,
    });

    if (!invoice) {
      return res.status(404).json({
        success: false,
        error: "Invoice not found",
      });
    }

    res.json({
      success: true,
      invoice,
    });
  } catch (error) {
    console.error("Get Invoice By ID Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET INVOICE ITEMS ===================== */
exports.getInvoiceItems = async (req, res) => {
  try {
    const { id } = req.params;

    const items = await InvoiceItem.findAll({
      where: { invoiceId: id },
      order: [["sortOrder", "ASC"]],
    });

    res.json({
      success: true,
      items,
    });
  } catch (error) {
    console.error("Get Invoice Items Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== DOWNLOAD INVOICE PDF ===================== */
exports.downloadInvoice = async (req, res) => {
  try {
    const { id } = req.params;

    // Find invoice with items
    const invoice = await Invoice.findByPk(id, {
      include: [
        {
          model: InvoiceItem,
          as: "items",
        },
      ],
    });

    if (!invoice) {
      // Also try to find by invoice number if id is not numeric
      const isNumeric = /^\d+$/.test(id);
      if (!isNumeric) {
        const invoiceByNum = await Invoice.findOne({
          where: { invoiceNumber: id },
          include: [
            {
              model: InvoiceItem,
              as: "items",
            },
          ],
        });
        if (invoiceByNum) return exports.generatePdf(invoiceByNum, res);
      }
      return res
        .status(404)
        .json({ success: false, error: "Invoice not found" });
    }

    return exports.generatePdf(invoice, res);
  } catch (error) {
    console.error("Download Invoice Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== SEND INVOICE EMAIL ===================== */
exports.sendInvoiceEmail = async (req, res) => {
  try {
    const { id } = req.params;
    if (!/^\d+$/.test(id)) return res.status(404).json({ success: false, error: "Invoice not found" });

    const { recipients: recipientsOverride, cc: ccOverride } = req.body || {};

    // Parallel: settings + invoice fetch
    const [globalSettings, invoice] = await Promise.all([
      getGlobalSettings(),
      Invoice.findByPk(id, { include: [{ model: InvoiceItem, as: "items" }] }),
    ]);

    if (!invoice) return res.status(404).json({ success: false, error: "Invoice not found" });

    const billingEmailRaw = String(globalSettings.billingSmtpEmail || "").trim();

    // Parallel: PDF generation + account lookup (both need invoice, neither needs each other)
    const [pdfBuffer, account] = await Promise.all([
      generateInvoicePDFBuffer(invoice),
      Account.findOne({
        where: {
          [Op.or]: [
            { gatewayId: invoice.customerGatewayId },
            { customerCode: invoice.customerCode },
            { accountName: invoice.customerName },
          ],
        },
      }),
    ]);

    const recipients =
      Array.isArray(recipientsOverride) && recipientsOverride.length > 0
        ? recipientsOverride
        : EmailService.getBillingRecipients(account || {}, invoice);

    if (recipients.length === 0)
      return res.status(400).json({ success: false, error: "No recipient email address provided" });

    const cc = Array.isArray(ccOverride) && ccOverride.length > 0 ? [...ccOverride] : [];
    cc.push(billingEmailRaw);

    await EmailService.sendInvoiceWithAttachment(recipients, invoice, pdfBuffer, cc);

    if (String(invoice.status || "").toLowerCase() !== "paid") {
      await invoice.update({ status: "sent" });
    }

    res.json({
      success: true,
      message: `Invoice email sent to ${recipients.join(", ")}${cc.length ? ` (CC: ${cc.join(", ")})` : ""}`,
    });
  } catch (error) {
    console.error("Send Invoice Email Error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/* ===================== BULK SEND INVOICE EMAILS ===================== */
exports.bulkSendInvoiceEmails = async (req, res) => {
  const { invoiceIds } = req.body || {};

  if (!Array.isArray(invoiceIds) || invoiceIds.length === 0)
    return res.status(400).json({ success: false, error: "invoiceIds array is required" });

  const validIds = invoiceIds.filter((id) => /^\d+$/.test(String(id)));
  if (validIds.length === 0)
    return res.status(400).json({ success: false, error: "No valid invoice IDs provided" });

  // Parallel: settings + all invoices in one query
  const [globalSettings, invoices] = await Promise.all([
    getGlobalSettings(),
    Invoice.findAll({
      where: { id: validIds },
      include: [{ model: InvoiceItem, as: "items" }],
    }),
  ]);

  const billingEmailRaw = String(globalSettings.billingSmtpEmail || "").trim();

  // Build a map for quick lookup
  const invoiceMap = new Map(invoices.map((inv) => [String(inv.id), inv]));

  // Batch fetch all accounts needed — one query instead of N queries
  const customerCodes = invoices.map((inv) => inv.customerCode).filter(Boolean);
  const accountNames  = invoices.map((inv) => inv.customerName).filter(Boolean);

  const accounts = await Account.findAll({
    where: {
      [Op.or]: [
        ...(customerCodes.length ? [{ customerCode: { [Op.in]: customerCodes } }] : []),
        ...(accountNames.length  ? [{ accountName:  { [Op.in]: accountNames  } }] : []),
      ],
    },
  });

  // Index accounts by customerCode and accountName for O(1) lookup
  const accountByCode = new Map(accounts.map((a) => [a.customerCode, a]));
  const accountByName = new Map(accounts.map((a) => [a.accountName,  a]));

  // Now process all invoices in parallel — only PDF gen + send remain per invoice
  const results = await Promise.all(
    validIds.map(async (id) => {
      try {
        const invoice = invoiceMap.get(String(id));
        if (!invoice) return { id, success: false, error: "Invoice not found" };

        const account = accountByCode.get(invoice.customerCode)
          || accountByName.get(invoice.customerName)
          || null;

        const recipients = EmailService.getBillingRecipients(account || {}, invoice);
        if (recipients.length === 0)
          return { id, success: false, error: "No billing email configured for this account" };

        const cc = [billingEmailRaw];
        const contactPersonEmail = String(account?.contactPersonEmail || "").trim();
        if (
          contactPersonEmail &&
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactPersonEmail) &&
          !recipients.map((e) => e.toLowerCase()).includes(contactPersonEmail.toLowerCase())
        ) {
          cc.push(contactPersonEmail);
        }

        // PDF gen + send are the only async ops left per invoice
        const pdfBuffer = await generateInvoicePDFBuffer(invoice);
        await EmailService.sendInvoiceWithAttachment(recipients, invoice, pdfBuffer, cc);

        if (String(invoice.status || "").toLowerCase() !== "paid") {
          await invoice.update({ status: "sent" });
        }

        return { id, success: true, invoiceNumber: invoice.invoiceNumber, sentTo: recipients, cc };
      } catch (error) {
        console.error(`[bulkSendInvoiceEmails] Failed for invoice ${id}:`, error.message);
        return { id, success: false, error: error.message };
      }
    }),
  );

  const succeeded = results.filter((r) => r.success).length;
  const failed    = results.length - succeeded;

  return res.json({
    success: true,
    message: `Sent ${succeeded} invoice email${succeeded !== 1 ? "s" : ""}${failed > 0 ? `, ${failed} failed` : ""}`,
    results,
    summary: { requested: validIds.length, succeeded, failed },
  });
};
/* ===================== HELPER: GENERATE PDF BUFFER ===================== */
const generateInvoicePDFBuffer = async (invoice) => {
  let browser;
  try {
    const invoiceData = invoice.toJSON();

    const escapeHtml = (value) =>
      String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#39;");

    const logoCandidates = [
      process.env.INVOICE_LOGO_PATH,
      path.resolve(process.cwd(), "frontend/public/Cyvora.png"),
      path.resolve(__dirname, "../../frontend/public/Cyvora.png"),
      path.resolve(__dirname, "../../../frontend/public/Cyvora.png"),
    ].filter(Boolean);
    const logoPath = logoCandidates.find((candidate) =>
      fs.existsSync(candidate),
    );

    let logoSrc = "";
    if (logoPath) {
      const ext = path.extname(logoPath).toLowerCase();
      const mime =
        ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
      const logoBase64 = fs.readFileSync(logoPath).toString("base64");
      logoSrc = `data:${mime};base64,${logoBase64}`;
    } else {
      console.warn(
        "[Invoice PDF] Cyvora logo not found. Checked paths:",
        logoCandidates.join(", "),
      );
    }

    // Format dates for the template
    const formattedInvoiceDate = moment(
      parseInt(invoiceData.invoiceDate),
    ).utc().format("DD-MM-YYYY");
    const formattedDueDate = moment(parseInt(invoiceData.dueDate)).utc().format(
      "DD-MM-YYYY",
    );
    const formattedPeriodStart = moment(
      parseInt(invoiceData.billingPeriodStart),
    ).utc().format("DD MMM");
    const formattedPeriodEnd = moment(
      parseInt(invoiceData.billingPeriodEnd),
    ).utc().format("DD MMM YYYY");

    const accountForInvoice = await resolveInvoiceAccount(invoice);
    const billingClassTag = String(accountForInvoice?.billingClass || "")
      .trim()
      .toLowerCase();
    if (!billingClassTag) {
      throw new Error("Invoice account billing class is missing");
    }
    const billingProfile = await getBillingClassProfile(billingClassTag);
    if (!billingProfile) {
      throw new Error(`Billing class profile not configured for tag: ${billingClassTag}`);
    }

    const fromCompanyName = escapeHtml(
      billingProfile.companyName || "Cyvora LLC",
    );
    const fromAddressHtml = (Array.isArray(billingProfile.addressLines)
      ? billingProfile.addressLines
      : [])
      .filter(Boolean)
      .map((line) => escapeHtml(line))
      .join("<br>");
    const fromEmail = escapeHtml(billingProfile.email || "");
    const fromPhone = escapeHtml(billingProfile.phone || "");

    const paymentInfo = billingProfile.paymentInfo || {};
    const beneficiaryName = escapeHtml(paymentInfo.beneficiaryName || "");
    const bankName = escapeHtml(paymentInfo.bankName || "");
    const swiftCode = escapeHtml(paymentInfo.swiftCode || "");
    const accountNo = escapeHtml(paymentInfo.accountNo || "");
    const iban = escapeHtml(paymentInfo.iban || "");
    const bankAddress = escapeHtml(paymentInfo.bankAddress || "");
    const accountCurrency = escapeHtml(paymentInfo.accountCurrency || "USD");
    // Footer text is hardcoded server-side. Inject the system billing email into the message.
    const globalSettings = await getGlobalSettings();
    const billingEmailRaw = String(globalSettings.billingSmtpEmail || "").trim();
    const billingEmail = escapeHtml(billingEmailRaw);
    const footerText = billingEmail
      ? `Thank you for your business. For billing enquiries, email ${billingEmail}.`
      : "Thank you for your business.";

    const invoiceHtml = `
      <html>
        <head>
          <title>Invoice ${invoiceData.invoiceNumber}</title>
          <style>
            @page {
              size: A4;
              margin: 15mm 15mm;
            }

            * {
              box-sizing: border-box;
            }

            body { 
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
              margin: 0; 
              padding: 0;
              color: #333;
              background-color: #fff;
            }

            .invoice-container {
              padding: 30px;
              max-width: 800px;
              margin: 0 auto;
            }

            /* ── Header ── */
            .invoice-header {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              margin-bottom: 30px;
              border-bottom: 3px solid #1a365d;
              padding-bottom: 20px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .company-logo {
              height: 65px;
              width: auto;
              display: block;
              object-fit: contain;
            }

            .invoice-title {
              font-size: 20px;
              font-weight: bold;
              color: #2d3748;
              text-align: right;
            }

            /* ── Address Section ── */
            .address-section {
              display: flex;
              justify-content: space-between;
              margin-bottom: 30px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .address-box {
              width: 45%;
            }

            .address-label {
              font-weight: bold;
              color: #4a5568;
              text-transform: uppercase;
              font-size: 12px;
              margin-bottom: 8px;
              border-bottom: 1px solid #e2e8f0;
              padding-bottom: 4px;
            }

            .address-content {
              font-size: 14px;
              line-height: 1.6;
            }

            /* ── Details Grid ── */
            .details-grid {
              display: grid;
              grid-template-columns: repeat(4, 1fr);
              gap: 20px;
              background-color: #f7fafc;
              padding: 20px;
              border-radius: 8px;
              margin-bottom: 30px;
              border: 1px solid #e2e8f0;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .detail-item {
              display: flex;
              flex-direction: column;
            }

            .detail-label {
              font-size: 11px;
              color: #718096;
              text-transform: uppercase;
              font-weight: bold;
            }

            .detail-value {
              font-size: 14px;
              color: #2d3748;
              font-weight: 600;
            }

            /* ── Table ── */
            .table-section {
              margin-bottom: 30px;
              /* Allow section itself to span pages */
              page-break-inside: auto;
              break-inside: auto;
            }

            .invoice-table {
              width: 100%;
              border-collapse: collapse;
              font-size: 12px;
              table-layout: fixed;
              /* Allow table to flow across pages, but control row breaks */
              page-break-inside: auto;
              break-inside: auto;
            }

            /* Repeat header row on every new page */
            .invoice-table thead {
              display: table-header-group;
            }

            /* Keep footer pinned to bottom of table */
            .invoice-table tfoot {
              display: table-footer-group;
            }

            .invoice-table th {
              background-color: #1a365d;
              color: white;
              text-align: left;
              padding: 12px 8px;
              text-transform: uppercase;
              font-weight: 600;
            }

            .invoice-table td {
              padding: 10px 8px;
              border-bottom: 1px solid #e2e8f0;
              word-break: break-word;
            }

            /* Never split a single row across pages */
            .invoice-table tbody tr {
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .invoice-table tr:nth-child(even) {
              background-color: #f8fafc;
            }

            .text-right { text-align: right; }

            .invoice-table th:nth-child(4),
            .invoice-table th:nth-child(5),
            .invoice-table th:nth-child(6),
            .invoice-table th:nth-child(7),
            .invoice-table td:nth-child(4),
            .invoice-table td:nth-child(5),
            .invoice-table td:nth-child(6),
            .invoice-table td:nth-child(7) {
              text-align: right;
            }

            /* ── Totals ── */
            .totals-section {
              display: flex;
              justify-content: flex-end;
              margin-bottom: 30px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .totals-box {
              width: 250px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .total-row {
              display: flex;
              justify-content: space-between;
              padding: 8px 0;
              font-size: 14px;
            }

            .total-grand {
              border-top: 2px solid #1a365d;
              margin-top: 8px;
              padding-top: 12px;
              font-weight: bold;
              font-size: 18px;
              color: #1a365d;
            }

            /* ── Bank / Payment ── */
            .bank-section {
              background-color: #f8fafc;
              padding: 20px;
              border-radius: 8px;
              border-left: 4px solid #1a365d;
              font-size: 12px;
              margin-bottom: 20px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .bank-title {
              font-weight: bold;
              margin-bottom: 10px;
              color: #1a365d;
              text-transform: uppercase;
            }

            /* ── Footer ── */
            .footer {
              margin-top: 40px;
              text-align: center;
              font-size: 11px;
              color: #3c3c3d;
              border-top: 1px solid #e2e8f0;
              padding-top: 20px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            /* ── Print overrides ── */
            @media print {
              body {
                margin: 0;
                padding: 0;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }

              .invoice-container {
                padding: 0;
                max-width: 100%;
              }

              /* Tighten spacing slightly for print */
              .invoice-header,
              .address-section,
              .details-grid,
              .table-section,
              .totals-section,
              .bank-section {
                margin-bottom: 20px;
              }
            }
          </style>
        </head>
        <body>
          <div class="invoice-container">

            <!-- Header -->
            <div class="invoice-header">
              <div>
                ${
                  logoSrc
                    ? `<img class="company-logo" src="${logoSrc}" alt="Cyvora Logo" />`
                    : `<h2 style="color: #1a365d; margin: 0;">${fromCompanyName}</h2>`
                }
              </div>
              <div class="invoice-title">${invoiceData.invoiceNumber || "INVOICE"}</div>
            </div>

            <!-- Addresses -->
            <div class="address-section">
              <div class="address-box">
                <div class="address-label">From</div>
                <div class="address-content">
                  <strong>${fromCompanyName}</strong><br>
                  ${fromAddressHtml}
                  ${fromEmail ? `<br>Email: ${fromEmail}` : ''}
                  ${fromPhone ? `<br>Phone: ${fromPhone}` : ''}
                </div>
              </div>
              <div class="address-box">
                <div class="address-label">Bill To</div>
                <div class="address-content">
                  <strong>${invoiceData.customerName || "Customer"}</strong><br>
                  ${invoiceData.customerAddress || ""}<br>
                  ${invoiceData.customerEmail || ""}<br>
                  ${invoiceData.customerPhone || ""}
                </div>
              </div>
            </div>

            <!-- Invoice Meta -->
            <div class="details-grid">
              <div class="detail-item">
                <span class="detail-label">Invoice Number</span>
                <span class="detail-value">${invoiceData.invoiceNumber}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Invoice Date</span>
                <span class="detail-value">${formattedInvoiceDate}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Due Date</span>
                <span class="detail-value">${formattedDueDate}</span>
              </div>
              <div class="detail-item">
                <span class="detail-label">Billing Period</span>
                <span class="detail-value">${formattedPeriodStart} - ${formattedPeriodEnd}</span>
              </div>
            </div>

            <!-- Line Items Table -->
            <div class="table-section">
              <table class="invoice-table">
                <colgroup>
                  <col style="width: 14%;" />
                  <col style="width: 10%;" />
                  <col style="width: 26%;" />
                  <col style="width: 10%;" />
                  <col style="width: 20%;" />
                  <col style="width: 12%;" />
                  <col style="width: 14%;" />
                </colgroup>
                <thead>
                  <tr>
                    <th>Trunk</th>
                    <th>Prefix</th>
                    <th>Destination</th>
                    <th class="text-right">Calls</th>
                    <th class="text-right">Duration (Min)</th>
                    <th class="text-right">Rate</th>
                    <th class="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  ${invoiceData.items
                    ?.map(
                      (item) => `
                    <tr>
                      <td>${item.trunk || "-"}</td>
                      <td>${item.prefix || "-"}</td>
                      <td>${item.destination || "-"}</td>
                      <td class="text-right">${item.totalCalls}</td>
                      <td class="text-right">${(item.duration / 60).toFixed(2)}</td>
                      <td class="text-right">$${parseFloat(item.unitPrice).toFixed(4)}</td>
                      <td class="text-right">$${parseFloat(item.amount).toFixed(4)}</td>
                    </tr>
                  `,
                    )
                    .join("")}
                </tbody>
              </table>
            </div>

            <!-- Totals -->
            <div class="totals-section">
              <div class="totals-box">
                <div class="total-row">
                  <span>Subtotal</span>
                  <span>$${parseFloat(invoiceData.subtotal).toFixed(4)}</span>
                </div>
                <div class="total-row total-grand">
                  <span>Total Amount</span>
                  <span>$${parseFloat(invoiceData.totalAmount).toFixed(4)}</span>
                </div>
              </div>
            </div>

            <!-- Payment Info -->
            <div class="bank-section">
              <div class="bank-title">Payment Information</div>
              <strong>Beneficiary Name:</strong> ${beneficiaryName}<br>
              <strong>Bank Name:</strong> ${bankName}<br>
              <strong>SWIFT Code:</strong> ${swiftCode}<br>
              <strong>Account No:</strong> ${accountNo}<br>
              <strong>IBAN:</strong> ${iban}<br>
              <strong>Bank Address:</strong> ${bankAddress}<br>
              <strong>Account Currency:</strong> ${accountCurrency}
            </div>

            <!-- Footer -->
            <div class="footer">
              ${footerText}
            </div>

          </div>
        </body>
      </html>
    `;
    const envChromiumPath = process.env.PUPPETEER_EXECUTABLE_PATH;
    let puppeteerDefaultPath = null;
    try {
      puppeteerDefaultPath = puppeteer.executablePath();
    } catch (_error) {
      // Keep null and continue with system candidates.
    }

    const chromiumCandidates = [
      envChromiumPath,
      "/usr/bin/chromium-browser",
      "/usr/bin/chromium",
      "/snap/bin/chromium",
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      puppeteerDefaultPath,
    ].filter(Boolean);

    const checkedPaths = [...new Set(chromiumCandidates)];
    let executablePath = checkedPaths.find((candidate) =>
      fs.existsSync(candidate),
    );

    if (executablePath) {
      // Check if executable has execute permissions.
      try {
        fs.accessSync(executablePath, fs.constants.X_OK);
      } catch (permError) {
        console.error(
          "[Puppeteer] ERROR: File exists but not executable:",
          executablePath,
        );
        throw new Error(
          `Chromium executable found at "${executablePath}" but it's not executable. Try: chmod +x "${executablePath}"`,
        );
      }

      if (!hasLoggedPuppeteerExecutablePath) {
        console.log("[Puppeteer] Using executablePath:", executablePath);
        hasLoggedPuppeteerExecutablePath = true;
      }
    } else {
      console.warn(
        "[Puppeteer] No local Chromium executable found in known paths. Will attempt Puppeteer-managed default. Checked:",
        checkedPaths.join(", "),
      );
    }

    const launchArgs = [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-zygote",
      "--single-process",
    ];

    const launchOptions = {
      headless: true,
      args: launchArgs,
    };

    if (executablePath) {
      launchOptions.executablePath = executablePath;
    }

    let launchError = null;
    try {
      browser = await puppeteer.launch(launchOptions);
    } catch (firstLaunchError) {
      launchError = firstLaunchError;

      // Retry without forcing executablePath in case system chrome exists but is broken.
      if (launchOptions.executablePath) {
        console.warn(
          "[Puppeteer] Launch with explicit executablePath failed, retrying with Puppeteer default executable.",
        );
        try {
          browser = await puppeteer.launch({
            headless: true,
            args: launchArgs,
          });
          launchError = null;
          executablePath = null;
        } catch (secondLaunchError) {
          launchError = secondLaunchError;
        }
      }
    }

    if (launchError || !browser) {
      const launchMsg =
        launchError && launchError.message
          ? launchError.message
          : String(launchError || "Unknown launch error");
      console.error("[Puppeteer] ERROR launching browser:", launchMsg);
      // Check if it's a common system dependency issue.
      const errorLower = launchMsg.toLowerCase();
      let suggestion =
        "See https://pptr.dev/troubleshooting for detailed troubleshooting.";

      if (
        errorLower.includes("libnss3") ||
        errorLower.includes("libxss") ||
        errorLower.includes("missing") ||
        errorLower.includes("library")
      ) {
        suggestion =
          "Missing system dependencies. Try: sudo apt-get install -y libnss3 libxss1 libasound2 libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 libexpat1 libfontconfig1 libgcc1 libgconf-2-4 libgdk-pixbuf2.0-0 libglib2.0-0 libgtk-3-0 libharfbuzz0b libpango-1.0-0 libpangocairo-1.0-0 libstdc++6 libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxcursor1 libxdamage1 libxext6 libxfixes3 libxi6 libxinerama1 libxrandr2 libxrender1 libxss1 libxtst6";
      } else if (
        errorLower.includes("permission") ||
        errorLower.includes("denied")
      ) {
        suggestion = executablePath
          ? `Permission denied. Try: chmod +x "${executablePath}"`
          : "Permission denied while launching Chromium. Ensure browser binary is executable.";
      }

      throw new Error(`Failed to launch browser: ${launchMsg}. ${suggestion}`);
    }

    const page = await browser.newPage();

    try {
      await page.setContent(invoiceHtml, {
        waitUntil: "networkidle0",
        timeout: 30000,
      });
    } catch (contentError) {
      console.warn(
        "[Puppeteer] Page content warning (will continue):",
        contentError.message,
      );
      // Continue anyway - networkidle0 might fail but HTML can still render
    }

    try {
      const pdf = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: {
          top: "20px",
          right: "20px",
          bottom: "20px",
          left: "20px",
        },
      });
      await browser.close();
      return pdf;
    } catch (pdfError) {
      await browser.close();
      throw new Error(`PDF rendering failed: ${pdfError.message}`);
    }
  } catch (error) {
    if (browser) await browser.close();
    throw error;
  }
};

/* ===================== HELPER: GENERATE PDF AND SEND ===================== */
exports.generatePdf = async (invoice, res) => {
  try {
    const pdf = await generateInvoicePDFBuffer(invoice);
    const invoiceNumber = invoice.invoiceNumber;

    res.contentType("application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=Invoice_${invoiceNumber}.pdf`,
    );
    res.send(pdf);
  } catch (error) {
    console.error("PDF Generation Error:", error);
    const errorMessage = error.message || "Failed to generate PDF";
    res.status(500).json({ success: false, error: errorMessage });
  }
};

/* ===================== UPDATE INVOICE ===================== */
exports.updateInvoice = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const { id } = req.params;
    const updateData = req.body;
    const isNumeric = /^\d+$/.test(id);
    if (!isNumeric) {
      return res.status(404).json({
        success: false,
        error: "Invoice not found",
      });
    }

    const invoice = await Invoice.findByPk(id);

    if (!invoice) {
      return res.status(404).json({
        success: false,
        error: "Invoice not found",
      });
    }

    if (Object.prototype.hasOwnProperty.call(updateData, "status")) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        error: "Manual invoice status updates are disabled. Status is updated by send-email and payment events.",
      });
    }

    // Prevent updating certain fields if invoice is paid
    if (
      invoice.status === "paid" &&
      (updateData.totalAmount || updateData.items)
    ) {
      return res.status(400).json({
        success: false,
        error: "Cannot modify amount of a paid invoice",
      });
    }

    // Convert dates to timestamps if present
    if (updateData.invoiceDate)
      updateData.invoiceDate = formatTime(updateData.invoiceDate);
    if (updateData.dueDate) updateData.dueDate = formatTime(updateData.dueDate);
    if (updateData.billingPeriodStart)
      updateData.billingPeriodStart = formatTime(updateData.billingPeriodStart);
    if (updateData.billingPeriodEnd)
      updateData.billingPeriodEnd = formatTime(
        updateData.billingPeriodEnd,
        23,
        true,
      );
    if (updateData.paymentDate)
      updateData.paymentDate = formatTime(updateData.paymentDate);

    await invoice.update(updateData, { transaction });

    await transaction.commit();

    res.json({
      success: true,
      message: "Invoice updated successfully",
      data: invoice,
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Update Invoice Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== DELETE INVOICE ===================== */
exports.deleteInvoice = async (req, res) => {
  try {
    const result = await deleteInvoiceWithBillingRestore(req.params.id);
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error("Delete Invoice Error:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

exports.deleteInvoices = async (req, res) => {
  try {
    const invoiceIds = Array.isArray(req.body?.invoiceIds) ? req.body.invoiceIds : [];
    if (invoiceIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: "invoiceIds array is required",
      });
    }

    const invoices = await Invoice.findAll({
      where: {
        id: { [Op.in]: invoiceIds },
      },
      order: [["billingPeriodEnd", "DESC"], ["createdAt", "DESC"]],
    });

    const invoiceMap = new Map(invoices.map((invoice) => [String(invoice.id), invoice]));
    const sortedInvoiceIds = [...invoiceIds]
      .map((value) => String(value))
      .sort((leftId, rightId) => {
        const leftInvoice = invoiceMap.get(leftId);
        const rightInvoice = invoiceMap.get(rightId);

        const leftEnd = leftInvoice?.billingPeriodEnd ? addDaysAsDateOnly(leftInvoice.billingPeriodEnd, 0) : null;
        const rightEnd = rightInvoice?.billingPeriodEnd ? addDaysAsDateOnly(rightInvoice.billingPeriodEnd, 0) : null;

        if (leftEnd && rightEnd && leftEnd !== rightEnd) {
          return rightEnd.localeCompare(leftEnd);
        }
        if (leftEnd && !rightEnd) return -1;
        if (!leftEnd && rightEnd) return 1;

        const leftCreated = leftInvoice?.createdAt ? new Date(leftInvoice.createdAt).getTime() : 0;
        const rightCreated = rightInvoice?.createdAt ? new Date(rightInvoice.createdAt).getTime() : 0;
        if (leftCreated !== rightCreated) {
          return rightCreated - leftCreated;
        }

        return Number(rightId) - Number(leftId);
      });

    const results = [];
    for (const invoiceId of sortedInvoiceIds) {
      const result = await deleteInvoiceWithBillingRestore(invoiceId);
      results.push({ invoiceId, ...result });
    }

    const succeeded = results.filter((item) => item.success).length;
    const failed = results.length - succeeded;

    return res.status(200).json({
      success: true,
      message: `Deleted ${succeeded} invoice${succeeded !== 1 ? 's' : ''}`,
      results,
      summary: {
        requested: invoiceIds.length,
        succeeded,
        failed,
      },
    });
  } catch (error) {
    console.error("Delete Invoices Error:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== RECORD PAYMENT ===================== */
exports.recordPayment = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const {
      customerId,
      amount,
      paymentDate,
      paymentMethod,
      transactionId,
      referenceNumber,
      notes,
      paymentSource = "new_payment",
      invoiceId,
      invoiceAllocations = [], // Array of { invoiceId, amount }
    } = req.body;

    // Handle single invoiceId if provided
    let allocations = [...invoiceAllocations];
    if (invoiceId && allocations.length === 0) {
      allocations.push({ invoiceId, amount });
    }

    // Validate
    if (!customerId || !amount || !paymentDate) {
      return res.status(400).json({
        success: false,
        error: "customerId, amount, and paymentDate are required",
      });
    }

    if (!["new_payment", "account_funds"].includes(paymentSource)) {
      return res.status(400).json({
        success: false,
        error: "paymentSource must be either new_payment or account_funds",
      });
    }

    if (paymentSource === "new_payment" && !paymentMethod) {
      return res.status(400).json({
        success: false,
        error: "paymentMethod is required for new payments",
      });
    }

    if (paymentSource === "account_funds" && allocations.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Invoice allocation is required when paying from account funds",
      });
    }

    // Resolve customer with customerCode as primary identifier.
    const isNumeric = /^\d+$/.test(customerId);
    let customer = await Account.findOne({
      where: { customerCode: customerId },
    });

    if (!customer) {
      const fallbackWhere = {
        [Op.or]: [{ gatewayId: customerId }],
      };
      if (isNumeric) {
        fallbackWhere[Op.or].push({ accountId: parseInt(customerId, 10) });
      }

      customer = await Account.findOne({ where: fallbackWhere });
    }

    if (!customer) {
      return res.status(404).json({
        success: false,
        error: "Customer not found",
      });
    }

    // Generate payment number
    const paymentNumber = await generatePaymentNumber();
    const receiptNumber = `RCP-${paymentNumber.split("-").slice(1).join("-")}`;

    // Calculate allocated and unapplied amounts
    let totalAllocated = 0;
    if (allocations.length > 0) {
      totalAllocated = allocations.reduce(
        (sum, alloc) => sum + Number(alloc.amount),
        0,
      );
    }

    if (totalAllocated > amount) {
      return res.status(400).json({
        success: false,
        error: "Total allocated amount cannot exceed payment amount",
      });
    }

    if (paymentSource === "account_funds") {
      if (Math.abs(Number(amount) - totalAllocated) > 0.0001) {
        return res.status(400).json({
          success: false,
          error: "When paying from account funds, amount must match the allocated invoice amount",
        });
      }

      const postpaidLimit = Number(customer.originalCreditLimit ?? 0);
      const availableFunds =
        customer.billingType === "postpaid"
          ? postpaidLimit + Number(customer.balance || 0)
          : Number(customer.balance || 0);

      if (availableFunds < totalAllocated) {
        return res.status(400).json({
          success: false,
          error:
            customer.billingType === "postpaid"
              ? "Insufficient available funds for this payment"
              : "Insufficient balance for this payment",
        });
      }
    }

    // Create payment using customerCode
    const payment = await Payment.create(
      {
        paymentNumber,
        receiptNumber,
        customerGatewayId: customer.gatewayId,
        customerCode: customer.customerCode,
        customerName: customer.accountName,
        partyType: "customer",
        paymentDirection: "inbound",
        amount: parseFloat(amount),
        paymentDate: formatTime(paymentDate),
        paymentMethod:
          paymentSource === "account_funds" ? "other" : paymentMethod,
        transactionId,
        referenceNumber,
        allocatedAmount: parseFloat(totalAllocated),
        unappliedAmount: parseFloat(amount - totalAllocated),
        creditNoteAmount: 0,
        notes:
          paymentSource === "account_funds"
            ? notes
              ? `${notes} | Paid using account funds`
              : "Paid using account funds"
            : notes,
        recordedBy: req.user?.id || null,
        recordedDate: Date.now(),
      },
      { transaction },
    );

    // Create allocations and update invoices
    for (const allocation of allocations) {
      const invoice = await Invoice.findByPk(allocation.invoiceId, {
        transaction,
      });

      if (!invoice) {
        throw new Error(`Invoice ${allocation.invoiceId} not found`);
      }

      // Verify invoice belongs to this customer using customerCode only.
      const invoiceCode = String(invoice.customerCode || "").trim();
      const customerCode = String(customer.customerCode || "").trim();
      const requestedCode = String(customerId || "").trim();

      const codeMatches =
        (invoiceCode && customerCode && invoiceCode === customerCode) ||
        (invoiceCode && requestedCode && invoiceCode === requestedCode);

      if (!codeMatches) {
        throw new Error(
          `Invoice ${allocation.invoiceId} does not belong to selected customer (${requestedCode || customerCode})`,
        );
      }

      // Create allocation
      await PaymentAllocation.create(
        {
          paymentId: payment.id,
          invoiceId: allocation.invoiceId,
          allocatedAmount: parseFloat(allocation.amount),
          allocationDate: formatTime(paymentDate),
          allocatedBy: req.user?.id || null,
        },
        { transaction },
      );

      // Update invoice
      const newPaidAmount =
        Number(invoice.paidAmount) + Number(allocation.amount);
      const newBalance = Number(invoice.totalAmount) - newPaidAmount;

      let newStatus = invoice.status;
      if (newBalance <= 0) {
        newStatus = "paid";
      } else if (newPaidAmount > 0) {
        newStatus = "partial";
      }

      await invoice.update(
        {
          paidAmount: parseFloat(newPaidAmount.toFixed(4)),
          balanceAmount: parseFloat(newBalance.toFixed(4)),
          status: newStatus,
          paymentDate:
            newStatus === "paid"
              ? formatTime(paymentDate)
              : invoice.paymentDate,
        },
        { transaction },
      );

    }

    if (paymentSource === "account_funds" && totalAllocated > 0) {
      await adjustAccountForInvoice(
        customer,
        totalAllocated,
        transaction,
        "consume",
      );
      await customer.reload({ transaction });
    }

    await transaction.commit();

    // Fetch complete payment with allocations
    const completePayment = await Payment.findByPk(payment.id, {
      include: [
        {
          model: PaymentAllocation,
          as: "allocations",
          include: [
            {
              model: Invoice,
              as: "invoice",
            },
          ],
        },
      ],
    });

    // Send payment confirmation email
    if (completePayment.allocations && completePayment.allocations.length > 0) {
      const firstInvoice = completePayment.allocations[0].invoice;
      EmailService.sendPaymentConfirmation(
        completePayment,
        firstInvoice,
        customer,
      ).catch((err) => {
        console.error("Failed to send payment confirmation email:", err);
      });
    }

    createNotification({
      title: "Payment received",
      message: `${completePayment.paymentNumber} received from ${completePayment.customerName}.`,
      type: "success",
      category: "payment_received",
      metadata: {
        paymentId: completePayment.id,
        settingGate: "notifyPaymentReceived",
      },
    }).catch((err) => {
      console.error("Failed to create payment notification:", err);
    });

    res.json({
      success: true,
      message: "Payment recorded successfully",
      payment: completePayment,
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Record Payment Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET ALL PAYMENTS ===================== */
exports.getAllPayments = async (req, res) => {
  try {
    const {
      customerId,
      partyType,
      paymentDirection,
      paymentMethod,
      search,
      startDate,
      endDate,
      page = 1,
      limit = 50,
    } = req.query;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (parsedPage - 1) * parsedLimit;

    const where = {};

    if (customerId) {
      const isNumeric = /^\d+$/.test(customerId);
      const customerWhere = {
        [Op.or]: [{ gatewayId: customerId }, { customerCode: customerId }],
      };

      // Only add accountId to search if customerId is numeric
      if (isNumeric) {
        customerWhere[Op.or].push({ accountId: customerId });
      }

      const customer = await Account.findOne({
        where: customerWhere,
      });
      if (customer) {
        where.customerCode = customer.customerCode;
      } else {
        // Fallback to direct code/gateway search to avoid returning all rows for unknown customerId
        where[Op.or] = [
          { customerCode: customerId },
          { customerGatewayId: customerId },
        ];
      }
    }

    if (search && String(search).trim()) {
      const searchTerm = `%${String(search).trim()}%`;
      const searchConditions = [
        { paymentNumber: { [Op.iLike]: searchTerm } },
        { customerName: { [Op.iLike]: searchTerm } },
        { customerCode: { [Op.iLike]: searchTerm } },
        { customerGatewayId: { [Op.iLike]: searchTerm } },
        { transactionId: { [Op.iLike]: searchTerm } },
        { referenceNumber: { [Op.iLike]: searchTerm } },
      ];

      if (where[Op.or]) {
        where[Op.and] = [
          { [Op.or]: where[Op.or] },
          { [Op.or]: searchConditions },
        ];
        delete where[Op.or];
      } else {
        where[Op.or] = searchConditions;
      }
    }

    if (partyType) {
      where.partyType = String(partyType).trim().toLowerCase();
    }

    if (paymentDirection) {
      where.paymentDirection = String(paymentDirection).trim().toLowerCase();
    }

    if (paymentMethod) {
      where.paymentMethod = String(paymentMethod).trim().toLowerCase();
    }

    if (startDate && endDate) {
      where.paymentDate = {
        [Op.between]: [formatTime(startDate), formatTime(endDate, 23, true)],
      };
    }

    const { count, rows } = await Payment.findAndCountAll({
      where,
      include: [
        {
          model: PaymentAllocation,
          as: "allocations",
          include: [
            {
              model: Invoice,
              as: "invoice",
              attributes: ["invoiceNumber", "totalAmount", "balanceAmount"],
            },
          ],
        },
      ],
      order: [["paymentDate", "DESC"]],
      distinct: true,
      limit: parsedLimit,
      offset,
    });

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: count,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.ceil(count / parsedLimit),
      },
    });
  } catch (error) {
    console.error("Get All Payments Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET CUSTOMER OUTSTANDING ===================== */
exports.getCustomerOutstanding = async (req, res) => {
  try {
    const { customerId } = req.params;
    const isNumeric = /^\d+$/.test(customerId);
    const customerWhere = {
      [Op.or]: [{ gatewayId: customerId }, { customerCode: customerId }],
    };
    if (isNumeric) customerWhere[Op.or].push({ accountId: customerId });

    const customer = await Account.findOne({
      where: customerWhere,
    });

    if (!customer) {
      return res.status(404).json({
        success: false,
        error: "Customer not found",
      });
    }

    const invoices = await Invoice.findAll({
      where: {
        customerGatewayId: customer.gatewayId,
        status: {
          [Op.in]: ["pending", "sent", "partial", "overdue"],
        },
      },
      order: [["dueDate", "ASC"]],
    });

    const totalOutstanding = invoices.reduce(
      (sum, inv) => sum + Number(inv.balanceAmount),
      0,
    );
    const overdueInvoices = invoices.filter(
      (inv) => Number(inv.dueDate) < Date.now(),
    );
    const totalOverdue = overdueInvoices.reduce(
      (sum, inv) => sum + Number(inv.balanceAmount),
      0,
    );

    res.json({
      success: true,
      customer: {
        gatewayId: customer.gatewayId,
        name: customer.accountName,
        code: customer.customerCode,
      },
      summary: {
        totalOutstanding: parseFloat(totalOutstanding.toFixed(2)),
        totalOverdue: parseFloat(totalOverdue.toFixed(2)),
        invoiceCount: invoices.length,
        overdueCount: overdueInvoices.length,
      },
      invoices,
    });
  } catch (error) {
    console.error("Get Customer Outstanding Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET AGING REPORT ===================== */
exports.getAgingReport = async (req, res) => {
  try {
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    const sixtyDaysAgo = now - 60 * 24 * 60 * 60 * 1000;
    const ninetyDaysAgo = now - 90 * 24 * 60 * 60 * 1000;

    const invoices = await Invoice.findAll({
      where: {
        status: {
          [Op.in]: ["pending", "sent", "partial", "overdue"],
        },
      },
      order: [
        ["customerGatewayId", "ASC"],
        ["dueDate", "ASC"],
      ],
    });

    const customerAging = {};

    invoices.forEach((invoice) => {
      const balance = Number(invoice.balanceAmount);
      const dueDate = Number(invoice.dueDate);

      if (!customerAging[invoice.customerGatewayId]) {
        customerAging[invoice.customerGatewayId] = {
          customerGatewayId: invoice.customerGatewayId,
          customerName: invoice.customerName,
          customerCode: invoice.customerCode,
          current: 0,
          days1_30: 0,
          days31_60: 0,
          days61_90: 0,
          days90Plus: 0,
          total: 0,
        };
      }

      if (dueDate >= now) {
        customerAging[invoice.customerGatewayId].current += balance;
      } else if (dueDate >= thirtyDaysAgo) {
        customerAging[invoice.customerGatewayId].days1_30 += balance;
      } else if (dueDate >= sixtyDaysAgo) {
        customerAging[invoice.customerGatewayId].days31_60 += balance;
      } else if (dueDate >= ninetyDaysAgo) {
        customerAging[invoice.customerGatewayId].days61_90 += balance;
      } else {
        customerAging[invoice.customerGatewayId].days90Plus += balance;
      }

      customerAging[invoice.customerGatewayId].total += balance;
    });

    const agingData = Object.values(customerAging).map((customer) => ({
      ...customer,
      current: parseFloat(customer.current.toFixed(2)),
      days1_30: parseFloat(customer.days1_30.toFixed(2)),
      days31_60: parseFloat(customer.days31_60.toFixed(2)),
      days61_90: parseFloat(customer.days61_90.toFixed(2)),
      days90Plus: parseFloat(customer.days90Plus.toFixed(2)),
      total: parseFloat(customer.total.toFixed(2)),
    }));

    const totals = {
      current: agingData.reduce((sum, c) => sum + c.current, 0),
      days1_30: agingData.reduce((sum, c) => sum + c.days1_30, 0),
      days31_60: agingData.reduce((sum, c) => sum + c.days31_60, 0),
      days61_90: agingData.reduce((sum, c) => sum + c.days61_90, 0),
      days90Plus: agingData.reduce((sum, c) => sum + c.days90Plus, 0),
      total: agingData.reduce((sum, c) => sum + c.total, 0),
    };

    res.json({
      success: true,
      data: agingData,
      totals,
    });
  } catch (error) {
    console.error("Get Aging Report Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET LITE INVOICES (FOR DROPDOWNS) ===================== */
exports.getLiteInvoices = async (req, res) => {
  try {
    const { customerId, status, startDate, endDate, includePaid } = req.query;
    const where = {};

    if (customerId) {
      const isNumeric = /^\d+$/.test(customerId);
      let account = await Account.findOne({
        where: { customerCode: customerId },
      });

      if (!account) {
        const fallbackWhere = {
          [Op.or]: [{ gatewayId: customerId }],
        };
        if (isNumeric) {
          fallbackWhere[Op.or].push({ accountId: customerId });
        }
        account = await Account.findOne({ where: fallbackWhere });
      }

      where.customerCode = (account?.customerCode || customerId)
        .toString()
        .trim();
    }

    const shouldIncludePaid = ["true", "1", "yes"].includes(
      String(includePaid || "").trim().toLowerCase(),
    );

    // Default behavior for payment dropdown: show all invoices except paid.
    if (status) {
      where.status = status;
    } else if (!shouldIncludePaid) {
      where.status = { [Op.ne]: "paid" };
    }

    if (startDate && endDate) {
      where.billingPeriodStart = { [Op.gte]: formatTime(startDate) };
      where.billingPeriodEnd = { [Op.lte]: formatTime(endDate, 23, true) };
    } else if (startDate) {
      where.billingPeriodStart = { [Op.gte]: formatTime(startDate) };
    } else if (endDate) {
      where.billingPeriodEnd = { [Op.lte]: formatTime(endDate, 23, true) };
    }

    const invoices = await Invoice.findAll({
      where,
      attributes: [
        "id",
        "invoiceNumber",
        "customerName",
        "customerCode",
        "status",
        "totalAmount",
        "balanceAmount",
        "invoiceDate",
        "dueDate",
        "billingPeriodStart",
        "billingPeriodEnd",
      ],
      order: [["createdAt", "DESC"]],
    });

    res.json({
      success: true,
      data: invoices,
    });
  } catch (error) {
    console.error("Get Lite Invoices Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* ===================== GET VENDOR USAGE FOR PERIODS ===================== */
exports.getVendorUsage = async (req, res) => {
  try {
    const { vendorCode, periods } = req.body;

    if (!vendorCode || !periods || !Array.isArray(periods)) {
      return res
        .status(400)
        .json({
          success: false,
          error: "vendorCode and periods (array) are required",
        });
    }

    const isNumeric = /^\d+$/.test(vendorCode);
    const vendorWhere = {
      [Op.or]: [{ gatewayId: vendorCode }, { vendorCode: vendorCode }],
    };
    if (isNumeric) vendorWhere[Op.or].push({ accountId: vendorCode });

    const vendor = await Account.findOne({ where: vendorWhere });
    if (!vendor)
      return res
        .status(404)
        .json({ success: false, error: "Vendor not found" });

    const authConditions = buildAccountConditions(vendor, true);

    console.log(
      "[getVendorUsage] Auth conditions for vendor",
      vendorCode,
      ":",
      JSON.stringify(authConditions),
    );

    if (authConditions.length === 0) {
      return res
        .status(400)
        .json({
          success: false,
          error: "Unable to build authentication conditions for this vendor",
        });
    }

    const results = [];
    for (const period of periods) {
      const { startDate, endDate } = period;
      const cdrWhere = {
        starttime: {
          [Op.between]: [formatTime(startDate), formatTime(endDate, 23, true)],
        },
        [Op.or]: authConditions,
      };

     
      const usage = await CDR.findOne({
        attributes: [
          [fn("COUNT", col("*")), "totalCalls"],
          [fn("SUM", H.completedCall), "completedCalls"],
          [fn("SUM", H.durationSec), "duration"],
        
          [fn("SUM", H.cost), "totalAmount"],
        ],
        where: cdrWhere,
        raw: true,
      });

      const totalCalls = parseInt(usage?.totalCalls || 0);
      const completedCalls = parseInt(usage?.completedCalls || 0);
      const duration = parseFloat(usage?.duration || 0);
      const totalAmount = parseFloat(usage?.totalAmount || 0); // null-safe

      results.push({
        id: `usage_${startDate}_${endDate}`,
        invoiceNumber: "USAGE-ONLY",
        invoiceType: "vendor",
        customerGatewayId:
          vendor.vendorauthenticationType === "gateway" &&
          vendor.vendorauthenticationValue
            ? vendor.vendorauthenticationValue
            : vendor.gatewayId,
        customerName: vendor.accountName,
        customerCode: vendor.vendorCode,
        customerEmail: vendor.email,
        customerAddress:
          vendor.addressLine1 +
          (vendor.addressLine2 ? ", " + vendor.addressLine2 : ""),
        customerPhone: vendor.phone,
        invoiceDate: Date.now(),
        billingPeriodStart: formatTime(startDate),
        billingPeriodEnd: formatTime(endDate, 23, true),
        dueDate: Date.now(),
        subtotal: totalAmount,
        taxRate: 0,
        taxAmount: 0,
        discountAmount: 0,
        totalAmount,
        balanceAmount: totalAmount,
        totalCalls,
        completedCalls,
        duration,
        status: "unpaid",
      });
    }

    console.log("[getVendorUsage] Results:", results);
    res.json({ success: true, data: results });
  } catch (error) {
    console.error("Error fetching vendor usage:", error);
    res
      .status(500)
      .json({ success: false, error: "Failed to fetch vendor usage" });
  }
};

/* ===================== RUN BILLING AUTOMATION ===================== */
exports.runBillingAutomation = async (req, res) => {
  try {
    const results = await BillingAutomationService.runAutomation();
    res.json({
      success: true,
      message: "Billing automation process completed",
      results,
    });
  } catch (error) {
    console.error("Billing Automation Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/* Dispute functionality removed: disputes are now represented by vendor invoices (disputeDetails/status).
   The Dispute model and related endpoints were deprecated and removed. */

/* ===================== ACCOUNT TOPUP FOR PREPAID ===================== */
exports.topupAccount = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const {
      customerId,
      amount,
      paymentMethod,
      paymentReference,
      paymentProof,
      notes,
      topupDate,
    } = req.body;

    // Validate required fields
    if (
      !customerId ||
      amount === undefined ||
      amount === null ||
      !paymentMethod
    ) {
      return res.status(400).json({
        success: false,
        error: "customerId, amount, and paymentMethod are required",
      });
    }

    if (!paymentReference || !String(paymentReference).trim()) {
      return res.status(400).json({
        success: false,
        error: "paymentReference is required",
      });
    }

    // Validate amount is positive
    const normalizedAmount = Number(amount);
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({
        success: false,
        error: "Amount must be greater than zero",
      });
    }

    const normalizedTopupDate = topupDate ? Number(topupDate) : Date.now();
    if (!Number.isFinite(normalizedTopupDate)) {
      return res.status(400).json({
        success: false,
        error: "Invalid topupDate",
      });
    }

    // Get customer
    const isNumeric = /^\d+$/.test(customerId);
    const customerWhere = {
      [Op.or]: [{ customerCode: customerId }, { gatewayId: customerId }],
    };
    if (isNumeric) {
      customerWhere[Op.or].push({ accountId: parseInt(customerId) });
    }

    const customer = await Account.findOne({
      where: customerWhere,
      transaction,
    });

    if (!customer) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        error: "Customer not found",
      });
    }

    // Update balance
    const newBalance = Number(customer.balance) + normalizedAmount;
    await customer.update(
      {
        balance: parseFloat(newBalance.toFixed(2)),
      },
      { transaction },
    );

    // Record topup as a payment
    const paymentNumber = await generatePaymentNumber();
    const receiptNumber = `RCP-${paymentNumber.split("-").slice(1).join("-")}`;

    const topupPayment = await Payment.create(
      {
        paymentNumber,
        receiptNumber,
        customerGatewayId: customer.gatewayId,
        customerCode: customer.customerCode,
        customerName: customer.accountName,
        partyType: "customer",
        paymentDirection: "inbound",
        amount: parseFloat(normalizedAmount),
        paymentDate: formatTime(normalizedTopupDate),
        paymentMethod,
        transactionId: String(paymentReference).trim(),
        referenceNumber: String(paymentReference).trim(),
        allocatedAmount: 0,
        unappliedAmount: parseFloat(normalizedAmount),
        notes: `Prepaid Topup - ${notes || ""}`,
        recordedBy: req.user?.id || null,
        recordedDate: Date.now(),
      },
      { transaction },
    );

    await transaction.commit();

    const completePayment = await Payment.findByPk(topupPayment.id);

    res.json({
      success: true,
      message: "Account topup successful",
      newBalance: parseFloat(newBalance.toFixed(2)),
      payment: completePayment,
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Topup Account Error:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

module.exports = exports;
