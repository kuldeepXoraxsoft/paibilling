const { Op, fn, col } = require("sequelize");
const sequelize = require("../models/db");
const CDR = require("../models/CDR");
const Account = require("../models/Account");
const User = require("../models/User");
const Invoice = require("../models/Invoice");
const Payment = require("../models/Payment");
const VendorInvoice = require("../models/Vendorinvoice");
const H = require("../utils/reportHelper");
const {
  getCountryCodes,
  getCountryFromNumber,
  getCountryLookupFromCdrRow,
  UNMAPPED_TRUNK_LABEL,
} = require("../utils/countryUtils");
const ExcelJS = require("exceljs");
const { Parser } = require("json2csv");
const EmailService = require("../services/EmailService");
const logger = require("../utils/logger");
const {
  buildAccountTrunkMap,
  buildGlobalTrunkMap,
  getTrunkWhereCondition,
  getTrunkName,
  stripTrunkPrefix,
  normalizeTrunkFilter,
} = require("../utils/trunkUtils");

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
      } catch (_error) {}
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

/* ===================== HELPER: FORMAT TIME ===================== */
const formatTime = (date, hour, minute = 0, isEnd = false) => {
  if (!date) return null;
  const parsedHour = Number(hour);
  const parsedMinute = Number(minute);
  const safeHour = Number.isFinite(parsedHour) ? parsedHour : 0;
  const safeMinute = Number.isFinite(parsedMinute) ? parsedMinute : 0;
  const numericDate = Number(date);

  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [year, month, day] = date.split("-").map((v) => Number(v));
    return Date.UTC(
      year,
      month - 1,
      day,
      safeHour,
      safeMinute,
      isEnd ? 59 : 0,
      isEnd ? 999 : 0,
    );
  }

  let d;
  if (!isNaN(numericDate) && numericDate > 0) {
    d = new Date(numericDate);
  } else {
    d = new Date(date);
  }
  if (isNaN(d.getTime())) return null;

  if (isEnd) {
    d.setUTCHours(safeHour, safeMinute, 59, 999);
  } else {
    d.setUTCHours(safeHour, safeMinute, 0, 0);
  }
  return d.getTime();
};

/* ===================== HELPER: BUILD ACCOUNT CONDITIONS ===================== */
const buildAccountConditions = (account, vendorReport) => {
  const or = [];

  const authType = vendorReport
    ? account.vendorauthenticationType || account.customerauthenticationType
    : account.customerauthenticationType;
  const authValue = vendorReport
    ? account.vendorauthenticationValue || account.customerauthenticationValue
    : account.customerauthenticationValue;
  const authValues = normalizeAuthValues(authValue);

  if (authType === "ip" && authValues.length > 0) {
    authValues.forEach((value) => {
      if (vendorReport) {
        or.push({ calleeip: value });
      } else {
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

  if (or.length === 0 && authType !== "ip" && authType !== "custom") {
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

/* ===================== HELPER: GET UNMATCHED CDRS ===================== */
const getUnmatchedCDRs = async (startTs, endTs, vendorReport) => {
  try {
    const accounts = await Account.findAll({
      where: { active: true },
      attributes: [
        "customerCode",
        "vendorCode",
        "gatewayId",
        "customerauthenticationType",
        "customerauthenticationValue",
        "vendorauthenticationType",
        "vendorauthenticationValue",
        "accountRole",
      ],
      raw: true,
    });

    const exclusionConditions = [];

    accounts.forEach((account) => {
      const shouldCheck = vendorReport
        ? ["vendor", "both"].includes(account.accountRole)
        : ["customer", "both"].includes(account.accountRole);
      if (!shouldCheck) return;

      const authType = vendorReport
        ? account.vendorauthenticationType || account.customerauthenticationType
        : account.customerauthenticationType;
      const authValue = vendorReport
        ? account.vendorauthenticationValue ||
          account.customerauthenticationValue
        : account.customerauthenticationValue;
      const authValues = normalizeAuthValues(authValue);

      if (authType === "ip" && authValues.length > 0) {
        authValues.forEach((value) => {
          exclusionConditions.push(
            vendorReport ? { calleeip: value } : { callerip: value },
          );
        });
      } else if (authType === "custom" && authValues.length > 0) {
        const field = vendorReport ? "agentaccount" : "customeraccount";
        authValues.forEach((value) => {
          exclusionConditions.push({ [field]: { [Op.like]: `%${value}%` } });
        });
      }

      const code = vendorReport ? account.vendorCode : account.customerCode;
      const codeField = vendorReport ? "agentaccount" : "customeraccount";
      if (code) exclusionConditions.push({ [codeField]: code });
    });

    const where = {
      [Op.and]: [
        sequelize.literal(
          `CASE WHEN "CDR"."starttime"::text ~ '^[0-9]+$' THEN "CDR"."starttime"::bigint ELSE NULL END BETWEEN ${startTs} AND ${endTs}`,
        ),
      ],
    };

    if (exclusionConditions.length > 0) {
      where[Op.and].push({ [Op.not]: { [Op.or]: exclusionConditions } });
    }

    const unmatched = await CDR.findAll({
      attributes: [
        vendorReport ? "agentaccount" : "customeraccount",
        vendorReport ? "agentname" : "customername",
        vendorReport ? "calleeip" : "callerip",
        [fn("COUNT", col("*")), "count"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      where,
      group: [
        vendorReport ? "agentaccount" : "customeraccount",
        vendorReport ? "agentname" : "customername",
        vendorReport ? "calleeip" : "callerip",
      ],
      limit: 100,
      raw: true,
    });

    logger.debug(
      ` Found ${unmatched.length} unmatched CDR groups (missing gate)`,
    );
    return unmatched;
  } catch (error) {
    logger.error("!! Error fetching unmatched CDRs:", error);
    return [];
  }
};

const normalizeCountrySelection = (country) =>
  String(country || "")
    .trim()
    .toLowerCase();

const matchesSelectedCountry = (value, countryCodes, selectedCountry) => {
  const normalizedSelectedCountry = normalizeCountrySelection(selectedCountry);
  if (!normalizedSelectedCountry || normalizedSelectedCountry === "all")
    return true;
  const resolvedCountry = getCountryFromNumber(
    value.value ?? value,
    countryCodes,
  );
  return (
    String(resolvedCountry || "")
      .trim()
      .toLowerCase() === normalizedSelectedCountry
  );
};

const filterRowsByCountry = (
  rows,
  countryCodes,
  selectedCountry,
  countryValueGetter = (row) => row.calleeareacode,
) => {
  if (!selectedCountry || normalizeCountrySelection(selectedCountry) === "all")
    return rows;
  return (rows || []).filter((row) =>
    matchesSelectedCountry(
      countryValueGetter(row),
      countryCodes,
      selectedCountry,
    ),
  );
};


const resolveDestination = (countryLookup, countryCodes) => {
  if (!countryLookup.trunkResolved) return UNMAPPED_TRUNK_LABEL;
  return getAreacodeCountry(countryLookup.value, countryCodes);
};

const getAreacodeCountry = (value, countryCodes) =>
  getCountryFromNumber(value, countryCodes);

/* ===================== CORE: FETCH CDRs PER ACCOUNT ===================== */
const fetchCDRsForAccounts = async ({
  startDate,
  endDate,
  startHour = 0,
  endHour = 23,
  startMinute = 0,
  endMinute = 59,
  accountId = "all",
  vendorReport = false,
  accountOwner = "",
  getDailyReport = false,
  trunk = "all",
  attributes,
  group,
}) => {
  const startTs = Number(formatTime(startDate, startHour, startMinute));
  const endTs = Number(formatTime(endDate, endHour, endMinute, true));

  const timerangeLiteral = sequelize.literal(
    `CASE WHEN "CDR"."starttime"::text ~ '^[0-9]+$' THEN "CDR"."starttime"::bigint ELSE NULL END BETWEEN ${startTs} AND ${endTs}`,
  );

  // --- Resolve account list ---
  let accounts = [];

  if (!accountId || accountId === "all") {
    const roleFilter = vendorReport
      ? { accountRole: { [Op.in]: ["vendor", "both"] } }
      : { accountRole: { [Op.in]: ["customer", "both"] } };

    const ownerFilter =
      accountOwner && accountOwner !== "" ? { accountOwner } : {};

    accounts = await Account.findAll({
      where: { active: true, ...roleFilter, ...ownerFilter },
      attributes: [
        "id",
        "accountId",
        "accountName",
        "accountRole",
        "accountOwner",
        "customerCode",
        "vendorCode",
        "gatewayId",
        "customerauthenticationType",
        "customerauthenticationValue",
        "vendorauthenticationType",
        "vendorauthenticationValue",
        "customerTrunks",
        "vendorTrunks",
      ],
      raw: true,
    });
  } else {
    let acct = null;
    if (!isNaN(accountId) && accountId !== "") {
      acct = await Account.findByPk(parseInt(accountId), { raw: true });
    }
    if (!acct) {
      acct = await Account.findOne({
        where: {
          [Op.or]: [
            { customerCode: String(accountId) },
            { vendorCode: String(accountId) },
            { accountId: String(accountId) },
          ],
        },
        raw: true,
      });
    }
    if (acct) accounts = [acct];
  }

  if (accounts.length === 0) {
    logger.warn("fetchCDRsForAccounts: no matching accounts found");
    return [];
  }

  // ── Global trunk map — used ONLY for the SQL WHERE trunk filter condition ──
  // Merges all accounts so CDRs from any account using the selected trunk name
  // are included in the query results.
  const globalTrunkMap = buildGlobalTrunkMap(accounts, vendorReport);
  logger.debug("[fetchCDRsForAccounts] globalTrunkMap:", globalTrunkMap);

  const trunkCondition = getTrunkWhereCondition(trunk, globalTrunkMap, vendorReport);

  // ── Pre-resolve owner names in one query ──────────────────────────────────
  const ownerIds = [
    ...new Set(
      accounts.filter((a) => a.accountOwner).map((a) => a.accountOwner),
    ),
  ];
  const ownerMap = {};
  if (ownerIds.length > 0) {
    const owners = await User.findAll({
      where: { id: { [Op.in]: ownerIds } },
      attributes: ["id", "first_name", "last_name"],
      raw: true,
    });
    owners.forEach((o) => {
      ownerMap[o.id] = `${o.first_name} ${o.last_name}`;
    });
  }

  // ── Query CDRs per account in sequential batches of 5 ────────────────────
  const BATCH = 5;
  const allRows = [];

  for (let i = 0; i < accounts.length; i += BATCH) {
    const batch = accounts.slice(i, i + BATCH);

    const batchResults = await Promise.all(
      batch.map(async (account) => {
        const conditions = buildAccountConditions(account, vendorReport);
        if (conditions.length === 0) return [];

        const where = {
          [Op.and]: [
            timerangeLiteral,
            { [Op.or]: conditions },
            ...(trunkCondition ? [trunkCondition] : []),
          ],
        };

        try {
          const rows = await CDR.findAll({
            attributes,
            where,
            group,
            raw: true,
          });

          const accountTrunkMap = buildAccountTrunkMap(account, vendorReport);

          const tagged = [];
          const meta = {
            id: account.id,
            accountId: account.accountId,
            accountName: account.accountName,
            accountRole: account.accountRole,
            ownerName: account.accountOwner
              ? ownerMap[account.accountOwner] || ""
              : "",
            trunkPrefixMap: accountTrunkMap, // per-account — correct isolation
          };
          for (let j = 0; j < rows.length; j++) {
            tagged.push({ ...rows[j], _account: meta });
          }
          return tagged;
        } catch (err) {
          logger.error(
            `CDR query failed for account ${account.accountName}:`,
            err.message,
          );
          return [];
        }
      }),
    );

    for (let b = 0; b < batchResults.length; b++) {
      const rows = batchResults[b];
      for (let r = 0; r < rows.length; r++) {
        allRows.push(rows[r]);
      }
    }
  }

  logger.debug(
    `fetchCDRsForAccounts: ${accounts.length} accounts → ${allRows.length} CDR rows`,
  );
  return allRows;
};

/* ===================== HOURLY REPORT ===================== */
exports.hourlyReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      vendorReport = false,
      trunk = "all",
      accountOwner = "",
    } = req.body;

    const countryCodes = await getCountryCodes();
    const selectedStartHour = Number.isInteger(Number(startHour))
      ? Number(startHour)
      : 0;
    const selectedEndHour = Number.isInteger(Number(endHour))
      ? Number(endHour)
      : 23;

    const rows = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport,
      trunk,
      accountOwner,
      attributes: [
        [H.hour, "hour"],
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.failedCall), "failed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: ["hour", "calleee164"],
    });

    const filteredRows = filterRowsByCountry(
      rows,
      countryCodes,
      country,
      (row) => getCountryLookupFromCdrRow(row, vendorReport),
    );

    const utcTodayYmd = new Date().toISOString().slice(0, 10);
    const startDateYmd = String(startDate || "").slice(0, 10);
    const endDateYmd = String(endDate || "").slice(0, 10);
    const isSingleUtcToday =
      startDateYmd === utcTodayYmd && endDateYmd === utcTodayYmd;
    const maxHour = isSingleUtcToday
      ? Math.min(selectedEndHour, new Date().getUTCHours())
      : selectedEndHour;

    const hourlyMap = new Map();
    for (let h = selectedStartHour; h <= maxHour; h++) {
      hourlyMap.set(h, {
        hour: h,
        attempts: 0,
        completed: 0,
        failed: 0,
        duration: 0,
        revenue: 0,
        cost: 0,
      });
    }

    for (let i = 0; i < filteredRows.length; i++) {
      const r = filteredRows[i];
      const h = Number.parseInt(String(r.hour ?? "").trim(), 10);
      if (Number.isNaN(h) || !hourlyMap.has(h)) continue;
      const agg = hourlyMap.get(h);
      agg.attempts += Number(r.attempts || 0);
      agg.completed += Number(r.completed || 0);
      agg.failed += Number(r.failed || 0);
      agg.duration += Number(r.duration || 0);
      agg.revenue += Number(r.revenue || 0);
      agg.cost += Number(r.cost || 0);
    }

    const resolvedOwnerName =
      accountId !== "all" && rows.length > 0
        ? rows[0]._account?.ownerName || ""
        : "";

    const data = [];
    const hourKeys = Array.from(hourlyMap.keys()).sort((a, b) => a - b);
    for (let i = 0; i < hourKeys.length; i++) {
      const r = hourlyMap.get(hourKeys[i]);
      data.push({
        hour: r.hour,
        accountOwner: resolvedOwnerName,
        attempts: r.attempts,
        completed: r.completed,
        asr:
          r.attempts > 0
            ? parseFloat(((r.completed / r.attempts) * 100).toFixed(4))
            : 0,
        acd:
          r.completed > 0
            ? parseFloat((r.duration / 60 / r.completed).toFixed(4))
            : 0,
        duration: r.duration,
        revenue: parseFloat(r.revenue.toFixed(4)),
        cost: parseFloat(r.cost.toFixed(4)),
        margin: parseFloat((r.revenue - r.cost).toFixed(4)),
      });
    }

    let totalAttempts = 0,
      totalCompleted = 0,
      totalRevenue = 0;
    for (let i = 0; i < data.length; i++) {
      totalAttempts += data[i].attempts;
      totalCompleted += data[i].completed;
      totalRevenue += data[i].revenue;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalAttempts,
        totalCompleted,
        totalRevenue,
        avgASR:
          totalAttempts > 0
            ? parseFloat(((totalCompleted / totalAttempts) * 100).toFixed(4))
            : 0,
      },
    });
  } catch (e) {
    logger.error("Hourly Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* =====================  MARGIN REPORT ===================== */
exports.marginReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      vendorReport = false,
      trunk = "all",
      accountOwner = "",
      getDailyReport = false,
      DestinationBreakdown = false,
    } = req.body;

    const countryCodes = await getCountryCodes();

    const dateLit = sequelize.literal(
      `TO_CHAR(TO_TIMESTAMP("CDR"."starttime"::bigint / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    );

    const cdrs = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport,
      trunk,
      accountOwner,
      getDailyReport,
      DestinationBreakdown,
      attributes: [
        ...(getDailyReport ? [[dateLit, "date"]] : []),
        vendorReport ? "agentaccount" : "customeraccount",
        vendorReport ? "agentname" : "customername",
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        vendorReport ? "agentaccount" : "customeraccount",
        vendorReport ? "agentname" : "customername",
        "calleee164",
        ...(getDailyReport ? [dateLit] : []),
      ],
    });

    const filteredCdrs = filterRowsByCountry(
      cdrs,
      countryCodes,
      country,
     (row) => getCountryLookupFromCdrRow(row, vendorReport)
    );

    if (filteredCdrs.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: {
          totalRevenue: 0,
          totalCost: 0,
          totalMargin: 0,
          avgMarginPercent: 0,
        },
        message: "No CDR records found for the selected criteria",
      });
    }

    const groupedData = {};
    for (let i = 0; i < filteredCdrs.length; i++) {
      const r = filteredCdrs[i];
      const countryLookup = getCountryLookupFromCdrRow(r, vendorReport);
      const destination = resolveDestination(countryLookup, countryCodes);

      const key = getDailyReport
        ? `${r.date}|${r._account.accountId}|${DestinationBreakdown ? destination : ""}`
        : `${r._account.accountId}|${DestinationBreakdown ? destination : ""}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          ...(getDailyReport ? { date: r.date } : {}),
          accountCode: r._account.accountId,
          accountName: r._account.accountName,
          ownerName: r._account.ownerName,
          ...(DestinationBreakdown ? { destination } : {}),
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += Number(r.attempts);
      g.completed += Number(r.completed);
      g.duration += Number(r.duration);
      g.revenue += Number(r.revenue);
      g.cost += Number(r.cost);
    }

    const grouped = Object.values(groupedData);
    if (getDailyReport) {
      grouped.sort((a, b) => (a.date > b.date ? 1 : a.date < b.date ? -1 : 0));
    }
    const data = [];
    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const margin = r.revenue - r.cost;
      data.push({
        ...(getDailyReport ? { date: r.date } : {}),
        accountCode: r.accountCode,
        accountName: r.accountName,
        accountOwner: r.ownerName,
        ...(DestinationBreakdown ? { destination: r.destination } : {}),
        attempts: r.attempts,
        completed: r.completed,
        asr:
          r.attempts > 0
            ? parseFloat(((r.completed / r.attempts) * 100).toFixed(4))
            : 0,
        acd:
          r.completed > 0
            ? parseFloat((r.duration / 60 / r.completed).toFixed(4))
            : 0,
        duration: r.duration,
        revenue: parseFloat(r.revenue.toFixed(6)),
        cost: parseFloat(r.cost.toFixed(6)),
        margin: parseFloat(margin.toFixed(6)),
        marginPercent:
          r.revenue > 0
            ? parseFloat(((margin / r.revenue) * 100).toFixed(4))
            : 0,
      });
    }

    let totalRevenue = 0,
      totalCost = 0,
      totalMargin = 0,
      sumMarginPercent = 0;
    for (let i = 0; i < data.length; i++) {
      totalRevenue += data[i].revenue;
      totalCost += data[i].cost;
      totalMargin += data[i].margin;
      sumMarginPercent += data[i].marginPercent;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalRevenue,
        totalCost,
        totalMargin,
        avgMarginPercent:
          data.length > 0
            ? parseFloat((sumMarginPercent / data.length).toFixed(4))
            : 0,
      },
    });
  } catch (e) {
    logger.error("Margin Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};
/* =====================  NEGATIVE MARGIN REPORT ===================== */
exports.negativeMarginReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      vendorReport = false,
      trunk = "all",
      accountOwner = "",
      getDailyReport = false,
    } = req.body;

    const countryCodes = await getCountryCodes();

    const dateLit = sequelize.literal(
      `TO_CHAR(TO_TIMESTAMP("CDR"."starttime"::bigint / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    );

    const accountField = vendorReport ? "agentaccount" : "customeraccount";
    const nameField = vendorReport ? "agentname" : "customername";

    const cdrs = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport,
      trunk,
      accountOwner,
      getDailyReport,
      attributes: [
        ...(getDailyReport ? [[dateLit, "date"]] : []),
        accountField,
        nameField,
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [dateLit] : []),
        accountField,
        nameField,
        "calleee164",
      ],
    });

    const filteredCdrs = filterRowsByCountry(
      cdrs,
      countryCodes,
      country,
      (row) => getCountryLookupFromCdrRow(row, vendorReport),
    );

    if (filteredCdrs.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: {
          totalLoss: 0,
          negativeMarginCalls: 0,
          affectedCustomers: 0,
          affectedDestinations: 0,
        },
        message: "No CDR records found for the selected criteria",
      });
    }

    const groupedData = {};
    for (let i = 0; i < filteredCdrs.length; i++) {
      const r = filteredCdrs[i];
      const countryLookup = getCountryLookupFromCdrRow(r, vendorReport);
      const destination = resolveDestination(countryLookup, countryCodes);
      const key = getDailyReport
        ? `${r.date}|${r._account.accountId}|${destination}`
        : `${r._account.accountId}|${destination}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          ...(getDailyReport ? { date: r.date } : {}),
          accountCode: r._account.accountId,
          accountName: r._account.accountName,
          ownerName: r._account.ownerName,
          destination,
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += Number(r.attempts || 0);
      g.completed += Number(r.completed || 0);
      g.duration += Number(r.duration || 0);
      g.revenue += Number(r.revenue || 0);
      g.cost += Number(r.cost || 0);
    }

    const grouped = Object.values(groupedData);

    // ── Sort by date asc, then accountName ───────────────────────────────────
    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : a.accountName.localeCompare(b.accountName),
      );
    }

    const data = [];
    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const margin = r.revenue - r.cost;
      if (margin >= 0) continue;
      data.push({
        ...(getDailyReport ? { date: r.date } : {}),
        accountCode: r.accountCode,
        accountName: r.accountName,
        accountOwner: r.ownerName,
        destination: r.destination,
        attempts: r.attempts,
        completed: r.completed,
        asr:
          r.attempts > 0
            ? parseFloat(((r.completed / r.attempts) * 100).toFixed(2))
            : 0,
        acd:
          r.completed > 0
            ? parseFloat((r.duration / 60 / r.completed).toFixed(4))
            : 0,
        duration: r.duration,
        revenue: parseFloat(r.revenue.toFixed(6)),
        cost: parseFloat(r.cost.toFixed(6)),
        margin: parseFloat(margin.toFixed(6)),
        marginPercent:
          r.revenue > 0
            ? parseFloat(((margin / r.revenue) * 100).toFixed(4))
            : 0,
      });
    }

    const accountSet = new Set();
    const destinationSet = new Set();
    let totalLoss = 0,
      negativeMarginCalls = 0;
    let unresolvedTrunkCount = 0;
    const unresolvedAccounts = new Set();

    for (let i = 0; i < data.length; i++) {
      totalLoss += data[i].margin;
      negativeMarginCalls += data[i].attempts;
      accountSet.add(data[i].accountCode);
      destinationSet.add(data[i].destination);
      if (data[i].destination === UNMAPPED_TRUNK_LABEL) {
        unresolvedTrunkCount += data[i].attempts;
        unresolvedAccounts.add(data[i].accountName);
      }
    }

    res.json({
      success: true,
      data,
      summary: {
        totalLoss,
        negativeMarginCalls,
        affectedCustomers: accountSet.size,
        affectedDestinations: destinationSet.size,
        dataQuality:
          unresolvedTrunkCount > 0
            ? {
                unresolvedTrunkCdrs: unresolvedTrunkCount,
                affectedAccounts: [...unresolvedAccounts],
              }
            : undefined,
      },
    });
  } catch (e) {
    logger.error("Negative Margin Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* =====================  CUSTOMER TRAFFIC REPORT ===================== */
exports.customerTrafficReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      vendorReport = false,
      trunk = "all",
      accountOwner = "",
      getDailyReport = false,
    } = req.body;

    const countryCodes = await getCountryCodes();

    const dateLit = sequelize.literal(
      `TO_CHAR(TO_TIMESTAMP("CDR"."starttime"::bigint / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    );

    const cdrs = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport,
      trunk,
      accountOwner,
      getDailyReport,
      attributes: [
        ...(getDailyReport ? [[dateLit, "date"]] : []),
        "customeraccount",
        "customername",
        "agentaccount",
        "agentname",
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [dateLit] : []),
        "customeraccount",
        "customername",
        "agentaccount",
        "agentname",
        "calleee164",
      ],
    });

    const filteredCdrs = filterRowsByCountry(
      cdrs,
      countryCodes,
      country,
      (row) => getCountryLookupFromCdrRow(row, vendorReport),
    );

    if (filteredCdrs.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: {
          totalCustomers: 0,
          totalAttempts: 0,
          totalRevenue: 0,
          totalCost: 0,
          avgASR: 0,
        },
        message: "No CDR records found for the selected criteria",
      });
    }

    const groupedData = {};
    for (let i = 0; i < filteredCdrs.length; i++) {
      const r = filteredCdrs[i];
      const customerLookup = getCountryLookupFromCdrRow(r, false);
      const vendorLookup = getCountryLookupFromCdrRow(r, true);
      const customerDestination = resolveDestination(
        customerLookup,
        countryCodes,
      );
      const vendorDestination = resolveDestination(vendorLookup, countryCodes);
      const destination = vendorReport
        ? vendorDestination
        : customerDestination;
      const key = getDailyReport
        ? `${r.date}|${r.customeraccount}|${r.agentaccount}|${destination}`
        : `${r.customeraccount}|${r.agentaccount}|${destination}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          ...(getDailyReport ? { date: r.date } : {}),
          customeraccount: r.customeraccount,
          customername: vendorReport ? r.customername : r._account.accountName,
          agentaccount: r.agentaccount,
          agentname: vendorReport ? r._account.accountName : r.agentname,
          ownerName: r._account.ownerName,
          destination,
          custDestination: customerDestination,
          vendDestination: destination,
          vendorDestination,
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += Number(r.attempts || 0);
      g.completed += Number(r.completed || 0);
      g.duration += Number(r.duration || 0);
      g.revenue += Number(r.revenue || 0);
      g.cost += Number(r.cost || 0);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : a.customername.localeCompare(b.customername),
      );
    }

    const data = [];
    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const cst = r.cost;
      const margin = rev - cst;
      const dur = r.duration / 60;
      const comp = r.completed;
      data.push({
        ...(getDailyReport ? { date: r.date } : {}),
        custAccountCode: r.customeraccount,
        vendAccountCode: r.agentaccount,
        accountOwner: r.ownerName,
        customer: r.customername,
        custDestination: r.destination,
        vendor: r.agentname,
        vendDestination: r.destination,
        attempts: r.attempts,
        completed: comp,
        asr:
          r.attempts > 0
            ? parseFloat(((comp / r.attempts) * 100).toFixed(4))
            : 0,
        acd: comp > 0 ? parseFloat((dur / comp).toFixed(4)) : 0,
        rawDuration: dur,
        custRoundedDuration: comp > 0 ? parseFloat((dur / comp).toFixed(4)) : 0,
        vendRoundedDuration: comp > 0 ? parseFloat((dur / comp).toFixed(4)) : 0,
        revenue: parseFloat(rev.toFixed(6)),
        revenuePerMin: dur > 0 ? parseFloat((rev / (dur / 60)).toFixed(4)) : 0,
        cost: parseFloat(cst.toFixed(6)),
        costPerMin: dur > 0 ? parseFloat((cst / (dur / 60)).toFixed(4)) : 0,
        margin: parseFloat(margin.toFixed(6)),
        marginPerMin:
          dur > 0 ? parseFloat((margin / (dur / 60)).toFixed(4)) : 0,
        marginPercent:
          rev > 0 ? parseFloat(((margin / rev) * 100).toFixed(4)) : 0,
        failedCalls: r.attempts - comp,
      });
    }

    const customerSet = new Set();
    let totalAttempts = 0,
      totalRevenue = 0,
      totalCost = 0,
      sumASR = 0;
    for (let i = 0; i < data.length; i++) {
      customerSet.add(data[i].customer);
      totalAttempts += data[i].attempts;
      totalRevenue += data[i].revenue;
      totalCost += data[i].cost;
      sumASR += data[i].asr;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalCustomers: customerSet.size,
        totalAttempts,
        totalRevenue,
        totalCost,
        avgASR:
          data.length > 0 ? parseFloat((sumASR / data.length).toFixed(6)) : 0,
      },
    });
  } catch (e) {
    logger.error("Customer Traffic Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* =====================  CUSTOMER-ONLY TRAFFIC REPORT ===================== */
exports.customerOnlyTrafficReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      trunk = "all",
      accountOwner = "",
      getDailyReport = false,
    } = req.body;

    const countryCodes = await getCountryCodes();

    const dateLit = sequelize.literal(
      `TO_CHAR(TO_TIMESTAMP("CDR"."starttime"::bigint / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    );

    const cdrs = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport: false,
      trunk,
      accountOwner,
      getDailyReport,
      attributes: [
        ...(getDailyReport ? [[dateLit, "date"]] : []),
        "customeraccount",
        "customername",
        "calleee164",

        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [dateLit] : []),
        "customeraccount",
        "customername",
        "calleee164",
      ],
    });

    const filteredCdrs = filterRowsByCountry(
      cdrs,
      countryCodes,
      country,
      (row) => getCountryLookupFromCdrRow(row, false),
    );

    if (filteredCdrs.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: {
          totalCustomers: 0,
          totalAttempts: 0,
          totalRevenue: 0,
          avgASR: 0,
        },
        message: "No CDR records found for the selected criteria",
      });
    }

    const groupedData = {};
    for (let i = 0; i < filteredCdrs.length; i++) {
      const r = filteredCdrs[i];
      const customerLookup = getCountryLookupFromCdrRow(r, false);
      const vendDestination = resolveDestination(customerLookup, countryCodes);
      const key = getDailyReport
        ? `${r.date}|${r._account.accountId}|${vendDestination}`
        : `${r._account.accountId}|${vendDestination}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          ...(getDailyReport ? { date: r.date } : {}),
          customeraccount: r.customeraccount,
          customername: r._account.accountName,
          ownerName: r._account.ownerName,
          vendDestination,
          destination: vendDestination,
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += Number(r.attempts || 0);
      g.completed += Number(r.completed || 0);
      g.duration += Number(r.duration || 0);
      g.revenue += Number(r.revenue || 0);
      g.cost += Number(r.cost || 0);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : a.customername.localeCompare(b.customername),
      );
    }

    const data = [];
    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const cst = r.cost;
      const margin = rev - cst;
      const dur = r.duration / 60;
      const comp = r.completed;
      data.push({
        ...(getDailyReport ? { date: r.date } : {}),
        custAccountCode: r.customeraccount,
        accountOwner: r.ownerName,
        customer: r.customername,
        vendDestination: r.vendDestination,
        attempts: r.attempts,
        completed: comp,
        asr:
          r.attempts > 0
            ? parseFloat(((comp / r.attempts) * 100).toFixed(4))
            : 0,
        acd: comp > 0 ? parseFloat((dur / comp).toFixed(4)) : 0,
        revenue: parseFloat(rev.toFixed(6)),
        cost: parseFloat(cst.toFixed(6)),
        margin: parseFloat(margin.toFixed(6)),
        marginPercent:
          rev > 0 ? parseFloat(((margin / rev) * 100).toFixed(4)) : 0,
      });
    }

    const customerSet = new Set();
    let totalAttempts = 0,
      totalRevenue = 0,
      sumASR = 0;
    for (let i = 0; i < data.length; i++) {
      customerSet.add(data[i].customer);
      totalAttempts += data[i].attempts;
      totalRevenue += data[i].revenue;
      sumASR += data[i].asr;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalCustomers: customerSet.size,
        totalAttempts,
        totalRevenue,
        avgASR:
          data.length > 0 ? parseFloat((sumASR / data.length).toFixed(6)) : 0,
      },
    });
  } catch (e) {
    logger.error("Customer-only Traffic Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* =====================  VENDOR-ONLY TRAFFIC REPORT ===================== */
exports.vendorTrafficReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountId = "all",
      country = "all",
      startHour = 0,
      startMinute = 0,
      endHour = 23,
      endMinute = 59,
      trunk = "all",
      accountOwner = "",
      getDailyReport = false,
    } = req.body;

    const countryCodes = await getCountryCodes();

    const dateLit = sequelize.literal(
      `TO_CHAR(TO_TIMESTAMP("CDR"."starttime"::bigint / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    );

    const cdrs = await fetchCDRsForAccounts({
      startDate,
      endDate,
      startHour,
      endHour,
      startMinute,
      endMinute,
      accountId,
      vendorReport: true,
      trunk,
      accountOwner,
      getDailyReport,
      attributes: [
        ...(getDailyReport ? [[dateLit, "date"]] : []),
        "agentaccount",
        "agentname",
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [dateLit] : []),
        "agentaccount",
        "agentname",
        "calleee164",
      ],
    });

    const filteredCdrs = filterRowsByCountry(
      cdrs,
      countryCodes,
      country,
      (row) => getCountryLookupFromCdrRow(row, true),
    );

    if (filteredCdrs.length === 0) {
      return res.json({
        success: true,
        data: [],
        summary: {
          totalVendors: 0,
          totalAttempts: 0,
          totalRevenue: 0,
          totalCost: 0,
          avgASR: 0,
        },
        message: "No CDR records found for the selected criteria",
      });
    }

    const groupedData = {};
    for (let i = 0; i < filteredCdrs.length; i++) {
      const r = filteredCdrs[i];
      const vendorLookup = getCountryLookupFromCdrRow(r, true);
      const vendCountry = resolveDestination(vendorLookup, countryCodes);
      const key = getDailyReport
        ? `${r.date}|${r._account.accountId}|${vendCountry}`
        : `${r._account.accountId}|${vendCountry}`;

      if (!groupedData[key]) {
        groupedData[key] = {
          ...(getDailyReport ? { date: r.date } : {}),
          agentaccount: r.agentaccount,
          agentname: r._account.accountName,
          ownerName: r._account.ownerName,
          vendDestination: vendCountry,
          destination: vendCountry,
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += Number(r.attempts || 0);
      g.completed += Number(r.completed || 0);
      g.duration += Number(r.duration || 0);
      g.revenue += Number(r.revenue || 0);
      g.cost += Number(r.cost || 0);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? a.date.localeCompare(b.date)
          : a.agentname.localeCompare(b.agentname),
      );
    }

    const data = [];
    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const cst = r.cost;
      const margin = rev - cst;
      const dur = r.duration / 60;
      const comp = r.completed;
      data.push({
        ...(getDailyReport ? { date: r.date } : {}),
        vendAccountCode: r.agentaccount,
        accountOwner: r.ownerName,
        vendor: r.agentname,
        vendDestination: r.vendDestination,
        attempts: r.attempts,
        completed: comp,
        asr:
          r.attempts > 0
            ? parseFloat(((comp / r.attempts) * 100).toFixed(4))
            : 0,
        acd: comp > 0 ? parseFloat((dur / comp).toFixed(4)) : 0,
        revenue: parseFloat(rev.toFixed(6)),
        cost: parseFloat(cst.toFixed(6)),
        costPerMin: dur > 0 ? parseFloat((cst / (dur / 60)).toFixed(6)) : 0,
        margin: parseFloat(margin.toFixed(6)),
        marginPercent:
          rev > 0 ? parseFloat(((margin / rev) * 100).toFixed(4)) : 0,
      });
    }

    const vendorSet = new Set();
    let totalAttempts = 0,
      totalRevenue = 0,
      totalCost = 0,
      sumASR = 0;
    for (let i = 0; i < data.length; i++) {
      vendorSet.add(data[i].vendor);
      totalAttempts += data[i].attempts;
      totalRevenue += data[i].revenue;
      totalCost += data[i].cost;
      sumASR += data[i].asr;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalVendors: vendorSet.size,
        totalAttempts,
        totalRevenue,
        totalCost,
        avgASR:
          data.length > 0 ? parseFloat((sumASR / data.length).toFixed(6)) : 0,
      },
    });
  } catch (e) {
    logger.error("Vendor-only Traffic Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== DEBUG ENDPOINT ===================== */
exports.debugMapping = async (req, res) => {
  try {
    const { accountId, vendorReport = false, accountOwner = "" } = req.body;

    if (!accountId || accountId === "all") {
      return res.json({
        success: true,
        message: "No specific account selected",
        sampleCdrs: await CDR.findAll({
          limit: 5,
          attributes: [
            "customeraccount",
            "agentaccount",
            "customername",
            "agentname",
            "starttime",
          ],
          raw: true,
        }),
      });
    }

    let account = null;
    if (!isNaN(accountId) && accountId !== "") {
      account = await Account.findByPk(parseInt(accountId));
    }
    if (!account) {
      account = await Account.findOne({
        where: {
          [Op.or]: [
            {
              [vendorReport ? "vendorCode" : "customerCode"]: String(accountId),
            },
            { accountId: String(accountId) },
          ],
        },
      });
    }

    if (!account) {
      return res.json({
        success: false,
        message: `Account not found for ID: ${accountId}`,
      });
    }

    const conditions = buildAccountConditions(account, vendorReport);
    let cdrs = [];
    if (conditions.length > 0) {
      cdrs = await CDR.findAll({
        where: { [Op.or]: conditions },
        limit: 5,
        attributes: [
          "customeraccount",
          "agentaccount",
          "customername",
          "agentname",
          "callerip",
          "agentip",
          "starttime",
        ],
        raw: true,
      });
    }

    res.json({
      success: true,
      account: {
        id: account.id,
        accountId: account.accountId,
        accountName: account.accountName,
        customerCode: account.customerCode,
        vendorCode: account.vendorCode,
        gatewayId: account.gatewayId,
        customerauthenticationType: account.customerauthenticationType,
        customerauthenticationValue: account.customerauthenticationValue,
        accountRole: account.accountRole,
        accountOwner: account.accountOwner,
      },
      conditions,
      sampleCdrs: cdrs,
      message:
        conditions.length > 0
          ? `Found ${cdrs.length} sample CDRs using ${account.customerauthenticationType} authentication`
          : "No valid authentication conditions found",
    });
  } catch (e) {
    logger.error("Debug Mapping Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== REPORT ACCOUNTS ===================== */
exports.getReportAccounts = async (req, res) => {
  try {
    const accounts = await Account.findAll({
      attributes: [
        "id",
        "accountId",
        "accountName",
        "accountRole",
        "gatewayId",
        "customerCode",
        "vendorCode",
        "billingCycle",
        "billingStartDate",
        "customerLastBillingDate",
        "customerNextBillingDate",
        "accountOwner",
        "customerauthenticationType",
        "customerauthenticationValue",
        "billingType",
        "balance",
        "originalCreditLimit",
        "createdAt",
        "customerTrunks",
        "vendorTrunks",
        "billingEmails",
      ],
      where: { active: true },
      order: [["accountName", "ASC"]],
      raw: true,
    });

    const ownerIds = [
      ...new Set(
        accounts.filter((a) => a.accountOwner).map((a) => a.accountOwner),
      ),
    ];
    const owners =
      ownerIds.length > 0
        ? await User.findAll({
            where: { id: { [Op.in]: ownerIds } },
            attributes: ["id", "first_name", "last_name"],
            raw: true,
          })
        : [];

    const ownerMapByUserId = {};
    owners.forEach((o) => {
      ownerMapByUserId[o.id] = `${o.first_name} ${o.last_name}`;
    });

    const accountsWithOwners = accounts.map((a) => ({
      ...a,
      ownerName: a.accountOwner ? ownerMapByUserId[a.accountOwner] || "" : "",
    }));

    res.json({
      success: true,
      customers: accountsWithOwners.filter((a) =>
        ["customer", "both"].includes(a.accountRole),
      ),
      vendors: accountsWithOwners.filter((a) =>
        ["vendor", "both"].includes(a.accountRole),
      ),
    });
  } catch (e) {
    logger.error("Get Report Accounts Error:", e);
    res.status(500).json({ success: false, error: e.message });
  }
};

/* ===================== ACCOUNT EXPOSURE (CDR BASED) ===================== */
exports.getAccountExposure = async (req, res) => {
  try {
    const { accountId, account, startDate, endDate } = req.body || {};

    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res
        .status(400)
        .json({ success: false, error: "Start date cannot be after end date" });
    }

    const startTs = startDate ? Number(formatTime(startDate, 0, 0)) : 0;
    const endTs = endDate
      ? Number(formatTime(endDate, 23, 59, true))
      : Date.now();

    if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) {
      return res
        .status(400)
        .json({ success: false, error: "Invalid date range" });
    }

    const timeRangeLiteral = sequelize.literal(
      `CASE WHEN "CDR"."starttime"::text ~ '^[0-9]+$' THEN "CDR"."starttime"::bigint ELSE NULL END BETWEEN ${startTs} AND ${endTs}`,
    );

    const lookupCandidates = [
      accountId,
      account?.id,
      account?.accountId,
      account?.accountName,
      account?.customerCode,
      account?.vendorCode,
    ].filter((v) => v !== undefined && v !== null && String(v).trim() !== "");

    if (lookupCandidates.length === 0) {
      return res
        .status(400)
        .json({ success: false, error: "Account identifier is required" });
    }

    const numericId = lookupCandidates.find((v) => /^\d+$/.test(String(v)));
    let selectedAccount = null;
    if (numericId) selectedAccount = await Account.findByPk(Number(numericId));

    if (!selectedAccount) {
      selectedAccount = await Account.findOne({
        where: {
          [Op.or]: lookupCandidates.map((v) => ({
            [Op.or]: [
              { accountId: String(v) },
              { accountName: String(v) },
              { customerCode: String(v) },
              { vendorCode: String(v) },
            ],
          })),
        },
      });
    }

    if (!selectedAccount) {
      return res
        .status(404)
        .json({ success: false, error: "Account not found" });
    }

    const accountJson = selectedAccount.toJSON();
    const includeCustomer = ["customer", "both"].includes(
      accountJson.accountRole,
    );
    const includeVendor = ["vendor", "both"].includes(accountJson.accountRole);

    const aggregateSide = async (conditions) => {
      if (!conditions || conditions.length === 0) {
        return {
          attempts: 0,
          completed: 0,
          failed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const row = await CDR.findOne({
        attributes: [
          [fn("COUNT", col("*")), "attempts"],
          [fn("SUM", H.completedCall), "completed"],
          [fn("SUM", H.failedCall), "failed"],
          [fn("SUM", H.durationSec), "duration"],
          [fn("SUM", H.revenue), "revenue"],
          [fn("SUM", H.cost), "cost"],
        ],
        where: { [Op.and]: [timeRangeLiteral, { [Op.or]: conditions }] },
        raw: true,
      });
      return {
        attempts: Number(row?.attempts || 0),
        completed: Number(row?.completed || 0),
        failed: Number(row?.failed || 0),
        duration: Number(row?.duration || 0),
        revenue: Number(row?.revenue || 0),
        cost: Number(row?.cost || 0),
      };
    };

    const customerConditions = includeCustomer
      ? buildAccountConditions(accountJson, false)
      : [];
    const vendorConditions = includeVendor
      ? buildAccountConditions(accountJson, true)
      : [];

    const [customerAgg, vendorAgg] = await Promise.all([
      aggregateSide(customerConditions),
      aggregateSide(vendorConditions),
    ]);

    const customerExpense = customerAgg.revenue;
    const vendorExpense = vendorAgg.cost;
    const netAmount = customerExpense - vendorExpense;

    res.json({
      success: true,
      account: {
        id: accountJson.id,
        accountId: accountJson.accountId,
        accountName: accountJson.accountName,
        accountRole: accountJson.accountRole,
        customerCode: accountJson.customerCode,
        vendorCode: accountJson.vendorCode,
      },
      summary: {
        customerExpense,
        vendorExpense,
        netAmount,
        netPosition:
          netAmount > 0 ? "receivable" : netAmount < 0 ? "payable" : "balanced",
      },
      customerMetrics: customerAgg,
      vendorMetrics: vendorAgg,
      dateRange: {
        startDate: startDate || null,
        endDate: endDate || null,
        startTs,
        endTs,
      },
      generatedAt: Date.now(),
    });
  } catch (error) {
    logger.error("Get Account Exposure Error:", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/* ===================== ALL ACCOUNTS EXPOSURE (PAGINATED) ===================== */
exports.getAllAccountExposure = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      accountOwner,
      page = 1,
      limit = 10,
    } = req.query;

    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return res
        .status(400)
        .json({ success: false, error: "Start date cannot be after end date" });
    }

    const startTs = startDate ? Number(formatTime(startDate, 0, 0)) : 0;
    const endTs = endDate
      ? Number(formatTime(endDate, 23, 59, true))
      : Date.now();

    if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) {
      return res
        .status(400)
        .json({ success: false, error: "Invalid date range" });
    }

    const timeRangeLiteral = sequelize.literal(
      `CASE WHEN "CDR"."starttime"::text ~ '^[0-9]+$' THEN "CDR"."starttime"::bigint ELSE NULL END BETWEEN ${startTs} AND ${endTs}`,
    );

    const allAccounts = await Account.findAll({
      where: { active: true, ...(accountOwner && { accountOwner }) },
      attributes: [
        "id",
        "accountId",
        "accountName",
        "accountRole",
        "customerCode",
        "vendorCode",
        "gatewayId",
        "customerauthenticationType",
        "customerauthenticationValue",
        "vendorauthenticationType",
        "vendorauthenticationValue",
        "customerTrunks",
        "vendorTrunks",
      ],
      order: [["accountName", "ASC"]],
      raw: true,
    });

    const total = allAccounts.length;
    const parsedPage = Math.max(1, Number(page));
    const parsedLimit = Math.min(50, Math.max(1, Number(limit)));
    const totalPages = Math.ceil(total / parsedLimit);
    const offset = (parsedPage - 1) * parsedLimit;
    const slice = allAccounts.slice(offset, offset + parsedLimit);

    const aggregateSide = async (conditions) => {
      if (!conditions || conditions.length === 0) {
        return {
          attempts: 0,
          completed: 0,
          failed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const row = await CDR.findOne({
        attributes: [
          [fn("COUNT", col("*")), "attempts"],
          [fn("SUM", H.completedCall), "completed"],
          [fn("SUM", H.failedCall), "failed"],
          [fn("SUM", H.durationSec), "duration"],
          [fn("SUM", H.revenue), "revenue"],
          [fn("SUM", H.cost), "cost"],
        ],
        where: { [Op.and]: [timeRangeLiteral, { [Op.or]: conditions }] },
        raw: true,
      });
      return {
        attempts: Number(row?.attempts || 0),
        completed: Number(row?.completed || 0),
        failed: Number(row?.failed || 0),
        duration: Number(row?.duration || 0),
        revenue: Number(row?.revenue || 0),
        cost: Number(row?.cost || 0),
      };
    };

    const results = await Promise.all(
      slice.map(async (account) => {
        try {
          const includeCustomer = ["customer", "both"].includes(
            account.accountRole,
          );
          const includeVendor = ["vendor", "both"].includes(
            account.accountRole,
          );

          const customerConditions = includeCustomer
            ? buildAccountConditions(account, false)
            : [];
          const vendorConditions = includeVendor
            ? buildAccountConditions(account, true)
            : [];

          const [customerAgg, vendorAgg] = await Promise.all([
            aggregateSide(customerConditions),
            aggregateSide(vendorConditions),
          ]);

          const customerExpense = customerAgg.revenue;
          const vendorExpense = vendorAgg.cost;
          const netAmount = customerExpense - vendorExpense;
          const diff = Math.abs(netAmount);

          return {
            accountName: account.accountName,
            accountRole: account.accountRole,
            netAmount: parseFloat(diff.toFixed(4)),
            netPosition:
              netAmount > 0
                ? "receivable"
                : netAmount < 0
                  ? "payable"
                  : "balanced",
          };
        } catch (err) {
          logger.error(
            `Exposure error for account ${account.accountName}:`,
            err.message,
          );
          return {
            accountName: account.accountName,
            accountRole: account.accountRole,
            customerExpense: 0,
            vendorExpense: 0,
            totalReceivable: 0,
            totalPayable: 0,
            netAmount: 0,
            netPosition: "balanced",
            error: true,
          };
        }
      }),
    );

    return res.json({
      success: true,
      data: results,
      pagination: { total, page: parsedPage, limit: parsedLimit, totalPages },
      dateRange: { startDate: startDate || null, endDate: endDate || null },
      generatedAt: Date.now(),
    });
  } catch (e) {
    logger.error("Get All Account Exposure Error:", e);
    res.status(500).json({ success: false, error: e.message });
  }
};

/* ===================== EXPORT REPORT ===================== */
exports.exportReport = async (req, res) => {
  try {
    const { data, format, fileName, meta = {} } = req.body;

    if (!data || !Array.isArray(data)) {
      return res
        .status(400)
        .json({ error: "Data is required and must be an array" });
    }

    const columns =
      data.length > 0
        ? Array.from(new Set(data.flatMap((d) => Object.keys(d))))
        : [];

    const safeMeta = {
      title: meta.title || "Report",
      account: meta.account || "",
      accountCode: meta.accountCode || "",
      startDate: meta.startDate || "",
      endDate: meta.endDate || "",
      periodLabel: meta.periodLabel || "",
      trunk: meta.trunk || "",
      generatedAt: meta.generatedAt || Date.now(),
      summary: meta.summary || {},
      totalRecords: Number(meta.totalRecords || data.length || 0),
    };

    const columnToLetter = (col) => {
      let temp;
      let letter = "";
      while (col > 0) {
        temp = (col - 1) % 26;
        letter = String.fromCharCode(65 + temp) + letter;
        col = Math.floor((col - temp - 1) / 26);
      }
      return letter;
    };

    const normalize = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");

    if (format === "excel") {
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("Report");
      const colCount = Math.max(columns.length, 1);
      const lastCol = columnToLetter(colCount);

      worksheet.mergeCells(`A1:${lastCol}1`);
      const titleCell = worksheet.getCell("A1");
      titleCell.value = safeMeta.title;
      titleCell.font = { bold: true, size: 14 };
      titleCell.alignment = { horizontal: "center" };

      worksheet.mergeCells(`A2:${lastCol}2`);
      const metaCell = worksheet.getCell("A2");
      metaCell.value = `Account: ${safeMeta.account} (${safeMeta.accountCode}) | Period: ${safeMeta.periodLabel} | Trunk: ${safeMeta.trunk}`;
      metaCell.font = { italic: false, size: 10 };
      metaCell.alignment = { horizontal: "center" };

      worksheet.mergeCells(`A3:${lastCol}3`);
      const genCell = worksheet.getCell("A3");
      genCell.value = `Generated: ${new Date(safeMeta.generatedAt).toLocaleString()}`;
      genCell.font = { size: 9 };
      genCell.alignment = { horizontal: "center" };

      const headerRowIndex = 5;
      const headerRow = worksheet.getRow(headerRowIndex);
      headerRow.height = 20;
      columns.forEach((key, idx) => {
        const colIdx = idx + 1;
        const cell = headerRow.getCell(colIdx);
        cell.value = String(key).toUpperCase();
        cell.font = { bold: true };
        cell.alignment = {
          horizontal: "center",
          vertical: "middle",
          wrapText: true,
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFEEEEEE" },
        };
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
        worksheet.getColumn(colIdx).width = Math.max(
          12,
          Math.min(40, String(key).length + 10),
        );
      });

      let currentRow = headerRowIndex + 1;
      for (let i = 0; i < data.length; i++) {
        const rowObj = data[i];
        const row = worksheet.getRow(currentRow);
        columns.forEach((key, idx) => {
          const val = rowObj[key];
          row.getCell(idx + 1).value =
            val === null || val === undefined ? "" : val;
        });
        currentRow++;
      }

      const totals = {};
      let rowCount = 0;
      for (let i = 0; i < data.length; i++) {
        rowCount++;
        const rowObj = data[i];
        for (let c = 0; c < columns.length; c++) {
          const colName = columns[c];
          const v = rowObj[colName];
          const n = Number(v);
          if (!Number.isNaN(n) && typeof v !== "object") {
            totals[colName] = (totals[colName] || 0) + n;
          }
        }
      }

      currentRow++;
      const summaryRow = worksheet.getRow(currentRow);
      summaryRow.getCell(1).value = "SUMMARY";
      summaryRow.getCell(1).font = { bold: true };
      summaryRow.getCell(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF7FAFC" },
      };

      for (let idx = 0; idx < columns.length; idx++) {
        const colName = columns[idx];
        const colNorm = normalize(colName);
        let rawValue = "";
        let label = "";

        if (
          ["attempts", "calls", "totalcalls", "total_calls"].some(
            (k) => colNorm === k || colNorm.includes(k),
          )
        ) {
          label = "Total Calls :-";
          rawValue = totals[colName] ?? 0;
        } else if (
          ["completed", "comp", "answeredcalls"].some(
            (k) => colNorm === k || colNorm.includes(k),
          )
        ) {
          label = "Completed Calls :-";
          rawValue = totals[colName] ?? 0;
        } else if (
          colNorm.includes("revenue") ||
          colNorm.includes("rev") ||
          colNorm.includes("amount")
        ) {
          label = "Total Revenue :-";
          rawValue = totals[colName] ?? 0;
        } else if (colNorm.includes("cost") && !colNorm.includes("costper")) {
          label = "Total Cost :-";
          rawValue = totals[colName] ?? 0;
        } else if (
          colNorm.includes("margin") &&
          !colNorm.includes("marginpercent")
        ) {
          label = "Total Margin :-";
          rawValue = totals[colName] ?? 0;
        } else if (
          colNorm === "duration" ||
          colNorm.includes("duration") ||
          colNorm.includes("acd")
        ) {
          label = "Total Duration :-";
          rawValue = totals[colName] ?? 0;
        } else if (colNorm === "asr" || colNorm.includes("asr")) {
          label = "Avg ASR :-";
          const attemptsKey = Object.keys(totals).find((k) =>
            normalize(k).includes("attempt"),
          );
          const completedKey = Object.keys(totals).find(
            (k) =>
              normalize(k).includes("completed") ||
              normalize(k).includes("comp"),
          );
          const attemptsSum = attemptsKey ? totals[attemptsKey] : undefined;
          const completedSum = completedKey ? totals[completedKey] : undefined;
          if (attemptsSum > 0 && completedSum >= 0) {
            rawValue = parseFloat(
              ((completedSum / attemptsSum) * 100).toFixed(6),
            );
          } else if (totals[colName] !== undefined) {
            rawValue = parseFloat((totals[colName] / rowCount).toFixed(6));
          }
        } else if (totals[colName] !== undefined) {
          label = "Total :-";
          rawValue = totals[colName];
        }

        if (rawValue !== "" && rawValue !== undefined) {
          const cell = summaryRow.getCell(idx + 1);
          const formatted =
            typeof rawValue === "number"
              ? Number(rawValue).toFixed(4)
              : String(rawValue);
          cell.value = `${label} ${formatted}`.trim();
          cell.font = { bold: true };
          cell.alignment = { horizontal: "right" };
        }
      }

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=${fileName || "report"}.xlsx`,
      );
      await workbook.xlsx.write(res);
      res.end();
    } else {
      const json2csvParser = new Parser({ fields: columns, quote: '"' });
      const topLines = [
        safeMeta.title,
        `Account: ${safeMeta.account} (${safeMeta.accountCode})`,
        `Period: ${safeMeta.periodLabel}`,
        `Trunk: ${safeMeta.trunk}`,
        `Generated: ${new Date(safeMeta.generatedAt).toLocaleString()}`,
        "",
      ];
      const csvBody = json2csvParser.parse(data);

      const totalsCsv = {};
      let csvRowCount = 0;
      for (let i = 0; i < data.length; i++) {
        csvRowCount++;
        const rowObj = data[i];
        for (let c = 0; c < columns.length; c++) {
          const colName = columns[c];
          const v = rowObj[colName];
          const n = Number(v);
          if (!Number.isNaN(n) && typeof v !== "object") {
            totalsCsv[colName] = (totalsCsv[colName] || 0) + n;
          }
        }
      }

      const summaryRowArr = Array(columns.length).fill("");
      summaryRowArr[0] = "SUMMARY";

      for (let i = 0; i < columns.length; i++) {
        const colName = columns[i];
        const colNorm = normalize(colName);
        let rawValue = "";
        let label = "";

        if (
          ["attempts", "calls", "totalcalls", "total_calls"].some(
            (k) => colNorm === k || colNorm.includes(k),
          )
        ) {
          label = "Total Calls :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (
          ["completed", "comp", "answeredcalls"].some(
            (k) => colNorm === k || colNorm.includes(k),
          )
        ) {
          label = "Completed Calls :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (
          colNorm.includes("revenue") ||
          colNorm.includes("rev") ||
          colNorm.includes("amount")
        ) {
          label = "Total Revenue :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (colNorm.includes("cost") && !colNorm.includes("costper")) {
          label = "Total Cost :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (
          colNorm.includes("margin") &&
          !colNorm.includes("marginpercent")
        ) {
          label = "Total Margin :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (
          colNorm === "duration" ||
          colNorm.includes("duration") ||
          colNorm.includes("acd")
        ) {
          label = "Total Duration :-";
          rawValue = totalsCsv[colName] ?? "";
        } else if (colNorm === "asr" || colNorm.includes("asr")) {
          label = "Avg ASR :-";
          const attemptsKey = Object.keys(totalsCsv).find((k) =>
            normalize(k).includes("attempt"),
          );
          const completedKey = Object.keys(totalsCsv).find(
            (k) =>
              normalize(k).includes("completed") ||
              normalize(k).includes("comp"),
          );
          const attemptsSum = attemptsKey ? totalsCsv[attemptsKey] : undefined;
          const completedSum = completedKey
            ? totalsCsv[completedKey]
            : undefined;
          if (attemptsSum > 0 && completedSum >= 0) {
            rawValue = parseFloat(
              ((completedSum / attemptsSum) * 100).toFixed(6),
            );
          } else if (totalsCsv[colName] !== undefined) {
            rawValue = parseFloat(
              (totalsCsv[colName] / csvRowCount).toFixed(6),
            );
          }
        } else if (totalsCsv[colName] !== undefined) {
          label = "Total :-";
          rawValue = totalsCsv[colName];
        }

        if (rawValue !== "" && rawValue !== undefined) {
          const formatted =
            typeof rawValue === "number"
              ? Number(rawValue).toFixed(4)
              : String(rawValue);
          summaryRowArr[i] = `${label} ${formatted}`.trim();
        }
      }

      const csvEscape = (v) => {
        if (v === null || v === undefined) return "";
        const s = String(v).replace(/"/g, '""');
        return `"${s}"`;
      };

      const summaryCsvLine = summaryRowArr.map(csvEscape).join(",");
      const finalCsv = [...topLines, csvBody, "", summaryCsvLine].join("\n");

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=${fileName || "report"}.csv`,
      );
      res.status(200).send(finalCsv);
    }
  } catch (e) {
    logger.error("Export Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

// ─── Shared helper: build the SOA workbook and return a Buffer ────────────────
/**
 * @param {object} params
 * @param {object}   params.account        - { accountName, customerCode, vendorCode, accountRole }
 * @param {string}   params.startDate      - 'YYYY-MM-DD'
 * @param {string}   params.endDate        - 'YYYY-MM-DD'
 * @param {Array}    params.customerInvoices
 * @param {Array}    params.customerPayments  (inbound)
 * @param {Array}    params.vendorInvoices
 * @param {Array}    params.vendorPayments    (outbound)
 * @returns {Promise<Buffer>}
 */
async function generateSOAExcelBuffer({
  account,
  startDate,
  endDate,
  customerInvoices,
  customerPayments,
  vendorInvoices,
  vendorPayments,
}) {
  const { accountName, customerCode, vendorCode } = account;
  const normalizedRole = String(account.accountRole || "").toLowerCase();
  const includeCustomer =
    ["customer", "both"].includes(normalizedRole) || Boolean(customerCode);
  const includeVendor =
    ["vendor", "both"].includes(normalizedRole) || Boolean(vendorCode);

  const normalizedStart = String(startDate || "").trim();
  const normalizedEnd = String(endDate || "").trim();

  // ── UTC-safe date formatter ─────────────────────────────────────────────────
  const fmtDate = (ts) => {
    if (!ts) return "";
    const n = Number(ts);
    const d = new Date(isNaN(n) ? ts : n);
    if (isNaN(d.getTime())) return "";
    const day = String(d.getUTCDate()).padStart(2, "0");
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    const year = d.getUTCFullYear();
    return `${day}/${month}/${year}`;
  };

  // ── SOA calculations ────────────────────────────────────────────────────────
  const totalCustInv = customerInvoices.reduce(
    (s, i) => s + Number(i.totalAmount || 0),
    0,
  );
  const totalInbound = customerPayments.reduce(
    (s, p) => s + Number(p.amount || 0),
    0,
  );
  const custBalance = totalCustInv - totalInbound;

  const totalVendInv = vendorInvoices.reduce((s, i) => {
    return s + (Number(i.grandTotal || 0) - Number(i.creditNoteAmount || 0));
  }, 0);
  const totalOutbound = vendorPayments.reduce(
    (s, p) => s + Number(p.amount || 0),
    0,
  );
  const vendBalance = totalVendInv - totalOutbound;

  const netRaw =
    (includeCustomer ? custBalance : 0) - (includeVendor ? vendBalance : 0);
  const netAmount = Math.abs(netRaw);
  const netPosition =
    netRaw > 0.001 ? "Receivable" : netRaw < -0.001 ? "Payable" : "Balanced";

  // ── Build workbook ──────────────────────────────────────────────────────────
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet("SOA");

  const cellBorder = {
    top: { style: "thin" },
    bottom: { style: "thin" },
    left: { style: "thin" },
    right: { style: "thin" },
  };
  const dblBorder = {
    top: { style: "thin" },
    bottom: { style: "double" },
    left: { style: "thin" },
    right: { style: "thin" },
  };

  const applyHeader = (cell, value) => {
    cell.value = value;
    cell.font = { bold: true, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8F0FE" },
    };
    cell.alignment = { horizontal: "center" };
  };

  const setColHeader = (row, colIdx, value) => {
    const cell = row.getCell(colIdx);
    cell.value = value;
    cell.font = { bold: true, size: 9 };
    cell.alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
    cell.border = cellBorder;
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFEEEEEE" },
    };
  };

  // ── Title block ─────────────────────────────────────────────────────────────
  ws.mergeCells("A1:S1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `Statement of Account — ${accountName}`;
  titleCell.font = { bold: true, size: 14 };
  titleCell.alignment = { horizontal: "center" };

  ws.mergeCells("A2:S2");
  const periodCell = ws.getCell("A2");
  periodCell.value = `Period: ${normalizedStart || "All time"} to ${normalizedEnd || "Present"} | Role: ${getRoleLabel(normalizedRole)}`;
  periodCell.font = { italic: true, size: 10 };
  periodCell.alignment = { horizontal: "center" };

  // ── Section headers row 4 ───────────────────────────────────────────────────
  if (includeCustomer) {
    ws.mergeCells("A4:D4");
    applyHeader(ws.getCell("A4"), `${accountName} — Customer Invoices`);
    ws.mergeCells("F4:I4");
    applyHeader(ws.getCell("F4"), "Inbound Payments (Received)");
  }
  if (includeVendor) {
    ws.mergeCells("K4:N4");
    applyHeader(ws.getCell("K4"), `${accountName} — Vendor Invoices`);
    ws.mergeCells("P4:S4");
    applyHeader(ws.getCell("P4"), "Outbound Payments (Sent)");
  }

  // ── Column headers row 5 ────────────────────────────────────────────────────
  const hRow = ws.getRow(5);
  if (includeCustomer) {
    setColHeader(hRow, 1, "Invoice No.");
    setColHeader(hRow, 2, "Period");
    setColHeader(hRow, 3, "Amount");
    setColHeader(hRow, 4, "Balance");
    // col 5 = spacer
    setColHeader(hRow, 6, "Payment No.");
    setColHeader(hRow, 7, "Date");
    setColHeader(hRow, 8, "Method");
    setColHeader(hRow, 9, "Amount");
    // col 10 = spacer
  }
  if (includeVendor) {
    setColHeader(hRow, 11, "Invoice No.");
    setColHeader(hRow, 12, "Period");
    setColHeader(hRow, 13, "Amount (Net)");
    setColHeader(hRow, 14, "Balance");
    // col 15 = spacer
    setColHeader(hRow, 16, "Payment No.");
    setColHeader(hRow, 17, "Date");
    setColHeader(hRow, 18, "Method");
    setColHeader(hRow, 19, "Amount");
  }

  // ── Data rows ───────────────────────────────────────────────────────────────
  const maxRows = Math.max(
    includeCustomer ? customerInvoices.length : 0,
    includeCustomer ? customerPayments.length : 0,
    includeVendor ? vendorInvoices.length : 0,
    includeVendor ? vendorPayments.length : 0,
  );

  let currentRow = 6;
  for (let i = 0; i < maxRows; i++) {
    const row = ws.getRow(currentRow);

    if (includeCustomer) {
      const inv = customerInvoices[i];
      if (inv) {
        row.getCell(1).value = inv.invoiceNumber;
        row.getCell(2).value =
          `${fmtDate(inv.billingPeriodStart)}–${fmtDate(inv.billingPeriodEnd)}`;

        // numFmt BEFORE value — prevents ExcelJS from locking the default format
        const amtCell = row.getCell(3);
        amtCell.numFmt = "#,##0.0000";
        amtCell.value = Number(inv.totalAmount);

        const balCell = row.getCell(4);
        balCell.numFmt = "#,##0.0000";
        balCell.value = Number(inv.balanceAmount);
        balCell.font = {
          color: {
            argb: Number(inv.balanceAmount) > 0 ? "FFCC0000" : "FF006600",
          },
        };
      }

      const pay = customerPayments[i];
      if (pay) {
        row.getCell(6).value = pay.paymentNumber;
        row.getCell(7).value = fmtDate(pay.paymentDate);
        row.getCell(8).value = pay.paymentMethod || "";

        const payAmtCell = row.getCell(9);
        payAmtCell.numFmt = "#,##0.0000";
        payAmtCell.value = Number(pay.amount);
        payAmtCell.font = { color: { argb: "FF006600" } };
      }
    }

    if (includeVendor) {
      const inv = vendorInvoices[i];
      if (inv) {
        const netInv =
          Number(inv.grandTotal || 0) - Number(inv.creditNoteAmount || 0);
        const bal = netInv - Number(inv.paidAmount || 0);

        row.getCell(11).value = inv.invoiceNumber;
        // fmtDate handles both plain date strings (YYYY-MM-DD) and ms timestamps
        row.getCell(12).value =
          `${fmtDate(inv.startDate || inv.billingPeriodStart)}–${fmtDate(inv.endDate || inv.billingPeriodEnd)}`;

        const netCell = row.getCell(13);
        netCell.numFmt = "#,##0.0000";
        netCell.value = netInv;

        const vendBalCell = row.getCell(14);
        vendBalCell.numFmt = "#,##0.0000";
        vendBalCell.value = bal;
        vendBalCell.font = {
          color: { argb: bal > 0 ? "FFCC0000" : "FF006600" },
        };
      }

      const pay = vendorPayments[i];
      if (pay) {
        row.getCell(16).value = pay.paymentNumber;
        row.getCell(17).value = fmtDate(pay.paymentDate);
        row.getCell(18).value = pay.paymentMethod || "";

        const vendPayCell = row.getCell(19);
        vendPayCell.numFmt = "#,##0.0000";
        vendPayCell.value = Number(pay.amount);
        vendPayCell.font = { color: { argb: "FFCC6600" } };
      }
    }

    // Side borders for all data cells
    [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19].forEach((c) => {
      ws.getRow(currentRow).getCell(c).border = {
        left: { style: "thin" },
        right: { style: "thin" },
      };
    });

    currentRow++;
  }

  // ── Totals row ──────────────────────────────────────────────────────────────
  currentRow++;
  const totRow = ws.getRow(currentRow);

  if (includeCustomer) {
    totRow.getCell(1).value = "TOTALS";
    totRow.getCell(1).font = { bold: true };

    totRow.getCell(3).numFmt = "#,##0.0000";
    totRow.getCell(3).value = totalCustInv;
    totRow.getCell(3).font = { bold: true };

    totRow.getCell(4).numFmt = "#,##0.0000";
    totRow.getCell(4).value = custBalance;
    totRow.getCell(4).font = { bold: true };

    totRow.getCell(9).numFmt = "#,##0.0000";
    totRow.getCell(9).value = totalInbound;
    totRow.getCell(9).font = { bold: true };

    [1, 3, 4, 9].forEach((c) => {
      ws.getRow(currentRow).getCell(c).border = dblBorder;
    });
  }

  if (includeVendor) {
    totRow.getCell(11).value = "TOTALS";
    totRow.getCell(11).font = { bold: true };

    totRow.getCell(13).numFmt = "#,##0.0000";
    totRow.getCell(13).value = totalVendInv;
    totRow.getCell(13).font = { bold: true };

    totRow.getCell(14).numFmt = "#,##0.0000";
    totRow.getCell(14).value = vendBalance;
    totRow.getCell(14).font = { bold: true };

    totRow.getCell(19).numFmt = "#,##0.0000";
    totRow.getCell(19).value = totalOutbound;
    totRow.getCell(19).font = { bold: true };

    [11, 13, 14, 19].forEach((c) => {
      ws.getRow(currentRow).getCell(c).border = dblBorder;
    });
  }

  // ── Net position block ──────────────────────────────────────────────────────
  currentRow += 3;

  ws.mergeCells(`A${currentRow}:B${currentRow}`);
  ws.getCell(`A${currentRow}`).value = "NET POSITION:";
  ws.getCell(`A${currentRow}`).font = { bold: true, size: 11 };
  ws.getCell(`A${currentRow}`).alignment = { horizontal: "right" };

  const netPosCell = ws.getCell(`D${currentRow}`);
  netPosCell.numFmt = "#,##0.0000";
  netPosCell.value = netAmount;
  netPosCell.font = {
    bold: true,
    size: 12,
    color: {
      argb:
        netPosition === "Receivable"
          ? "FF006600"
          : netPosition === "Payable"
            ? "FFCC0000"
            : "FF555555",
    },
  };
  netPosCell.border = { bottom: { style: "double" } };

  currentRow++;

  ws.mergeCells(`A${currentRow}:B${currentRow}`);
  ws.getCell(`A${currentRow}`).value = "STATUS:";
  ws.getCell(`A${currentRow}`).font = { bold: true };
  ws.getCell(`A${currentRow}`).alignment = { horizontal: "right" };
  ws.getCell(`D${currentRow}`).value = netPosition.toUpperCase();
  ws.getCell(`D${currentRow}`).font = {
    bold: true,
    size: 11,
    color: {
      argb:
        netPosition === "Receivable"
          ? "FF006600"
          : netPosition === "Payable"
            ? "FFCC0000"
            : "FF555555",
    },
  };

  // ── Customer summary block ──────────────────────────────────────────────────
  if (includeCustomer) {
    currentRow += 2;

    ws.getCell(`A${currentRow}`).value = "Customer Invoices Total:";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const custInvTotalCell = ws.getCell(`C${currentRow}`);
    custInvTotalCell.numFmt = "#,##0.0000";
    custInvTotalCell.value = totalCustInv;

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Inbound Payments Total:";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const inboundTotalCell = ws.getCell(`C${currentRow}`);
    inboundTotalCell.numFmt = "#,##0.0000";
    inboundTotalCell.value = totalInbound;
    inboundTotalCell.font = { color: { argb: "FF006600" } };

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Customer Balance (Receivable):";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const custBalCell = ws.getCell(`C${currentRow}`);
    custBalCell.numFmt = "#,##0.0000";
    custBalCell.value = custBalance;
    custBalCell.font = {
      bold: true,
      color: { argb: custBalance > 0 ? "FFCC0000" : "FF006600" },
    };
    custBalCell.border = { bottom: { style: "thin" } };
  }

  // ── Vendor summary block ────────────────────────────────────────────────────
  if (includeVendor) {
    currentRow += 2;

    ws.getCell(`A${currentRow}`).value = "Vendor Invoices Total (Net):";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const vendInvTotalCell = ws.getCell(`C${currentRow}`);
    vendInvTotalCell.numFmt = "#,##0.0000";
    vendInvTotalCell.value = totalVendInv;

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Outbound Payments Total:";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const outboundTotalCell = ws.getCell(`C${currentRow}`);
    outboundTotalCell.numFmt = "#,##0.0000";
    outboundTotalCell.value = totalOutbound;
    outboundTotalCell.font = { color: { argb: "FFCC6600" } };

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Vendor Balance (Payable):";
    ws.getCell(`A${currentRow}`).font = { bold: true };
    const vendBalCell = ws.getCell(`C${currentRow}`);
    vendBalCell.numFmt = "#,##0.0000";
    vendBalCell.value = vendBalance;
    vendBalCell.font = {
      bold: true,
      color: { argb: vendBalance > 0 ? "FFCC0000" : "FF006600" },
    };
    vendBalCell.border = { bottom: { style: "thin" } };
  }

  // ── Column widths ───────────────────────────────────────────────────────────
  ws.columns = [
    { width: 18 },
    { width: 22 },
    { width: 14 },
    { width: 14 },
    { width: 3 },
    { width: 18 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 3 },
    { width: 18 },
    { width: 22 },
    { width: 14 },
    { width: 14 },
    { width: 3 },
    { width: 18 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
  ];

  // Return as Buffer (needed for email attachment)
  return workbook.xlsx.writeBuffer();
}

function getRoleLabel(role) {
  const r = String(role || "").toLowerCase();
  if (r === "both") return "Bilateral";
  if (r === "customer") return "Customer";
  if (r === "vendor") return "Vendor";
  return "Account";
}

/* ===================== EXPORT SOA ===================== */
exports.exportSOA = async (req, res) => {
  try {
    const { account, startDate, endDate } = req.body;
    if (!account) return res.status(400).json({ error: "Account is required" });

    const { accountName, customerCode, vendorCode, accountId } = account;
    const normalizedRole = String(account.accountRole || "").toLowerCase();
    const includeCustomer =
      ["customer", "both"].includes(normalizedRole) || Boolean(customerCode);
    const includeVendor =
      ["vendor", "both"].includes(normalizedRole) || Boolean(vendorCode);

    if (!includeCustomer && !includeVendor) {
      return res
        .status(400)
        .json({ error: "Account role does not support SOA generation" });
    }

    const normalizedStart = String(startDate || "").trim();
    const normalizedEnd = String(endDate || "").trim();
    const start = normalizedStart ? new Date(normalizedStart) : new Date(0);
    const end = normalizedEnd ? new Date(normalizedEnd) : new Date();
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ error: "Invalid date range" });
    }
    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(23, 59, 59, 999);
    const startTs = start.getTime();
    const endTs = end.getTime();

    const vendorInvWhere = { vendorCode };
    const vendDateConds = [];
    if (normalizedEnd)
      vendDateConds.push({ startDate: { [Op.lte]: normalizedEnd } });
    if (normalizedStart)
      vendDateConds.push({ endDate: { [Op.gte]: normalizedStart } });
    if (vendDateConds.length) vendorInvWhere[Op.and] = vendDateConds;

    const [customerInvoices, customerPayments, vendorInvoices, vendorPayments] =
      await Promise.all([
        // Customer Invoices
        includeCustomer && customerCode
          ? Invoice.findAll({
              where: {
                customerCode,
                invoiceDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["invoiceDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Inbound Payments
        includeCustomer && accountId
          ? Payment.findAll({
              where: {
                accountId,
                paymentDirection: "inbound",
                paymentDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["paymentDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Vendor Invoices
        includeVendor && vendorCode
          ? VendorInvoice.findAll({
              where: vendorInvWhere,
              order: [["createdAt", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Outbound Payments
        includeVendor && accountId
          ? Payment.findAll({
              where: {
                accountId,
                paymentDirection: "outbound",
                paymentDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["paymentDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),
      ]);

    // Build the Excel using the shared helper
    const buffer = await generateSOAExcelBuffer({
      account,
      startDate: normalizedStart,
      endDate: normalizedEnd,
      customerInvoices,
      customerPayments,
      vendorInvoices,
      vendorPayments,
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=SOA_${accountName}_${normalizedStart}_${normalizedEnd}.xlsx`,
    );
    res.end(buffer);
  } catch (e) {
    logger.error("Export SOA Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== SEND SOA EMAIL ===================== */
exports.sendSOAEmail = async (req, res) => {
  try {
    const { account, startDate, endDate } = req.body;
    if (!account) return res.status(400).json({ error: "Account is required" });

    const { accountName, customerCode, vendorCode, accountId } = account;
    const normalizedRole = String(account.accountRole || "").toLowerCase();
    const includeCustomer =
      ["customer", "both"].includes(normalizedRole) || Boolean(customerCode);
    const includeVendor =
      ["vendor", "both"].includes(normalizedRole) || Boolean(vendorCode);

    if (!includeCustomer && !includeVendor) {
      return res
        .status(400)
        .json({ error: "Account role does not support SOA generation" });
    }

    const normalizedStart = String(startDate || "").trim();
    const normalizedEnd = String(endDate || "").trim();
    const start = normalizedStart ? new Date(normalizedStart) : new Date(0);
    const end = normalizedEnd ? new Date(normalizedEnd) : new Date();
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return res.status(400).json({ error: "Invalid date range" });
    }
    start.setUTCHours(0, 0, 0, 0);
    end.setUTCHours(23, 59, 59, 999);
    const startTs = start.getTime();
    const endTs = end.getTime();

    const vendorInvWhere = { vendorCode };
    const vendDateConds = [];
    if (normalizedEnd)
      vendDateConds.push({ startDate: { [Op.lte]: normalizedEnd } });
    if (normalizedStart)
      vendDateConds.push({ endDate: { [Op.gte]: normalizedStart } });
    if (vendDateConds.length) vendorInvWhere[Op.and] = vendDateConds;

    // Fetch all four data sources
    const [customerInvoices, customerPayments, vendorInvoices, vendorPayments] =
      await Promise.all([
        // Customer Invoices
        includeCustomer && customerCode
          ? Invoice.findAll({
              where: {
                customerCode,
                invoiceDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["invoiceDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Inbound Payments
        includeCustomer && accountId
          ? Payment.findAll({
              where: {
                accountId,
                paymentDirection: "inbound",
                paymentDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["paymentDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Vendor Invoices
        includeVendor && vendorCode
          ? VendorInvoice.findAll({
              where: vendorInvWhere,
              order: [["createdAt", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),

        // Outbound Payments
        includeVendor && accountId
          ? Payment.findAll({
              where: {
                accountId,
                paymentDirection: "outbound",
                paymentDate: {
                  [Op.between]: [startTs, endTs],
                },
              },
              order: [["paymentDate", "ASC"]],
              raw: true,
            })
          : Promise.resolve([]),
      ]);

    // SOA summary figures for the email body
    const totalCustInv = customerInvoices.reduce(
      (s, i) => s + Number(i.totalAmount || 0),
      0,
    );
    const totalInbound = customerPayments.reduce(
      (s, p) => s + Number(p.amount || 0),
      0,
    );
    const custBalance = totalCustInv - totalInbound;

    const totalVendInv = vendorInvoices.reduce((s, i) => {
      return s + (Number(i.grandTotal || 0) - Number(i.creditNoteAmount || 0));
    }, 0);
    const totalOutbound = vendorPayments.reduce(
      (s, p) => s + Number(p.amount || 0),
      0,
    );
    const vendBalance = totalVendInv - totalOutbound;

    const netRaw =
      (includeCustomer ? custBalance : 0) - (includeVendor ? vendBalance : 0);
    const netAmount = Math.abs(netRaw);
    const netPosition =
      netRaw > 0.001 ? "Receivable" : netRaw < -0.001 ? "Payable" : "Balanced";

    // ── Generate the Excel attachment buffer ──────────────────────────────────
    const excelBuffer = await generateSOAExcelBuffer({
      account,
      startDate: normalizedStart,
      endDate: normalizedEnd,
      customerInvoices,
      customerPayments,
      vendorInvoices,
      vendorPayments,
    });

    const attachmentFilename = `SOA_${accountName}_${normalizedStart}_${normalizedEnd}.xlsx`;

    // Resolve account for email recipients
    const accountDetails = await Account.findOne({
      where: {
        [Op.or]: [
          ...(customerCode ? [{ customerCode }] : []),
          ...(vendorCode ? [{ vendorCode }] : []),
          { accountName },
        ],
      },
    });

    if (!accountDetails)
      return res.status(404).json({ error: "Account not found" });

    const soaData = {
      customerInvoices,
      customerPayments,
      vendorInvoices,
      vendorPayments,
      totals: {
        totalCustInv,
        totalInbound,
        custBalance,
        totalVendInv,
        totalOutbound,
        vendBalance,
        netAmount,
        netPosition,
      },
      // Pass the buffer and filename so EmailService can attach it
      attachment: {
        filename: attachmentFilename,
        content: excelBuffer,
        // content-type for xlsx
        contentType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    };

    const fmtDate = (d) =>
      d ? new Date(d).toLocaleDateString("en-GB") : "All time";
    await EmailService.sendSOAEmail(
      accountDetails,
      fmtDate(startDate),
      fmtDate(endDate),
      soaData,
    );

    const recipients = EmailService.getSOARecipients(accountDetails);
    res.json({
      success: true,
      message: `SOA email with Excel attachment sent successfully to ${recipients.join(", ")}`,
    });
  } catch (e) {
    logger.error("Send SOA Email Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== EXPORT EXPOSURE ===================== */
exports.exportExposure = async (req, res) => {
  try {
    const { data, format, filename, startDate, endDate } = req.body;

    if (!data || !Array.isArray(data)) {
      return res
        .status(400)
        .json({ error: "Data is required and must be an array" });
    }

    const safeName = filename || "Account_Exposure";

    const total = data.reduce((sum, row) => sum + Number(row.exposure || 0), 0);

    if (format === "csv") {
      const { Parser } = require("json2csv");
      const fields = ["accountName", "exposure"];
      const parser = new Parser({ fields });
      const csvBody = parser.parse(data);

      const header = [
        "Account Exposure",
        `Filter: date: ${startDate || ""} - ${endDate || ""}`,
        "",
      ].join("\n");

      const footer = `\n"TOTAL","","${total.toFixed(4)}"`;

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=${safeName}.csv`,
      );
      return res.status(200).send(header + csvBody + footer);
    }

    const ExcelJS = require("exceljs");
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Account Exposure");

    // ── Title & filter header ────────────────────────────────────────────────
    worksheet.mergeCells("A1:C1");
    const titleCell = worksheet.getCell("A1");
    titleCell.value = "Account Exposure";
    titleCell.font = { bold: true, size: 14 };
    titleCell.alignment = { horizontal: "center" };

    worksheet.mergeCells("A2:C2");
    const filterCell = worksheet.getCell("A2");
    filterCell.value = `Filter: date: ${startDate || ""} - ${endDate || ""}`;
    filterCell.font = { size: 10, italic: true };
    filterCell.alignment = { horizontal: "center" };

    // ── Column headers ───────────────────────────────────────────────────────
    const headerRow = worksheet.getRow(4);
    const headers = [
      { label: "#", key: null, width: 6 },
      { label: "Account Name", key: "accountName", width: 40 },
      { label: "Account Exposure", key: "exposure", width: 20 },
    ];

    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h.label;
      cell.font = { bold: true };
      cell.alignment = {
        horizontal: i === 2 ? "right" : "center",
        vertical: "middle",
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFEEEEEE" },
      };
      cell.border = {
        top: { style: "thin" },
        bottom: { style: "thin" },
        left: { style: "thin" },
        right: { style: "thin" },
      };
      worksheet.getColumn(i + 1).width = h.width;
    });

    // ── Data rows ────────────────────────────────────────────────────────────
    data.forEach((row, idx) => {
      const excelRow = worksheet.getRow(5 + idx);
      const exposure = Number(row.exposure || 0);
      const isNeg = exposure < 0;

      excelRow.getCell(1).value = idx + 1;
      excelRow.getCell(2).value = row.accountName || "";

      const expCell = excelRow.getCell(3);
      expCell.numFmt = "#,##0.0000";
      expCell.value = parseFloat(exposure.toFixed(4));
      expCell.font = { color: { argb: isNeg ? "FFCC0000" : "FF006600" } };
      expCell.alignment = { horizontal: "right" };

      if (idx % 2 === 0) {
        [1, 2, 3].forEach((c) => {
          excelRow.getCell(c).fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFFAFAFA" },
          };
        });
      }

      [1, 2, 3].forEach((c) => {
        excelRow.getCell(c).border = {
          left: { style: "thin" },
          right: { style: "thin" },
        };
      });
    });

    // ── Total row ────────────────────────────────────────────────────────────
    const totalRowIdx = 5 + data.length;
    const totalRow = worksheet.getRow(totalRowIdx);

    totalRow.getCell(2).value = "TOTAL";
    totalRow.getCell(2).font = { bold: true };

    const totalCell = totalRow.getCell(3);
    totalCell.numFmt = "#,##0.0000";
    totalCell.value = parseFloat(total.toFixed(4));
    totalCell.font = {
      bold: true,
      color: { argb: total < 0 ? "FFCC0000" : "FF006600" },
    };
    totalCell.alignment = { horizontal: "right" };
    totalCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFEEEEEE" },
    };

    [1, 2, 3].forEach((c) => {
      totalRow.getCell(c).border = {
        top: { style: "thin" },
        bottom: { style: "double" },
        left: { style: "thin" },
        right: { style: "thin" },
      };
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=${safeName}.xlsx`,
    );
    await workbook.xlsx.write(res);
    res.end();
  } catch (e) {
    logger.error("Export Exposure Error:", e);
    res.status(500).json({ error: e.message });
  }
};
