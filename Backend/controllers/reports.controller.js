const { Op, fn, col, literal } = require("sequelize");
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
} = require("../utils/trunkUtils");

/* ===================== SMALL SHARED HELPERS ===================== */

// Set true only if some accounts are identified by customername/agentname.
// Name columns have no index, so enabling this makes the OR un-indexable.
const MATCH_BY_NAME = false;

// UTC date bucket (YYYY-MM-DD) for daily reports
const DATE_LIT = sequelize.literal(
  `TO_CHAR(TO_TIMESTAMP("CDR"."starttime" / 1000) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
);

const toNum = (v) => Number(v || 0);
const round = (v, digits) => parseFloat(Number(v).toFixed(digits));
const pctOf = (part, whole, digits = 4) =>
  whole > 0 ? round((part / whole) * 100, digits) : 0;
const strCmp = (a, b) => String(a || "").localeCompare(String(b || ""));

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
        /* fall through to comma split */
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

/* ===================== HELPER: ACCOUNT MATCHING (single source of truth) ===================== */
const getReportFields = (vendorReport) => ({
  codeField: vendorReport ? "agentaccount" : "customeraccount",
  nameField: vendorReport ? "agentname" : "customername",
  ipField: vendorReport ? "calleeip" : "callerip",
});

const getAccountMatchers = (account, vendorReport) => {
  const authType = String(
    (vendorReport
      ? account.vendorauthenticationType || account.customerauthenticationType
      : account.customerauthenticationType) || "",
  )
    .trim()
    .toLowerCase();
  const authValues = normalizeAuthValues(
    vendorReport
      ? account.vendorauthenticationValue || account.customerauthenticationValue
      : account.customerauthenticationValue,
  );

  if (authType === "ip" && authValues.length > 0)
    return { codes: [], ips: authValues, names: [] };
  if (authType === "custom" && authValues.length > 0)
    return { codes: authValues, ips: [], names: authValues };

  const code = vendorReport
    ? account.vendorCode || account.gatewayId
    : account.customerCode || account.gatewayId;
  return { codes: code ? [String(code)] : [], ips: [], names: [] };
};

const eqOrIn = (values) =>
  values.length === 1 ? values[0] : { [Op.in]: values };

const buildAccountConditions = (
  account,
  vendorReport,
  { includeNames = MATCH_BY_NAME } = {},
) => {
  const { codeField, nameField, ipField } = getReportFields(vendorReport);
  const { codes, ips, names } = getAccountMatchers(account, vendorReport);
  const or = [];
  if (codes.length) or.push({ [codeField]: eqOrIn(codes) });
  if (ips.length) or.push({ [ipField]: eqOrIn(ips) });
  if (includeNames && names.length) or.push({ [nameField]: eqOrIn(names) });
  return or;
};

/* ===================== HELPER: COUNTRY / DESTINATION ===================== */
const normalizeCountrySelection = (country) =>
  String(country || "")
    .trim()
    .toLowerCase();

const isCountryFiltered = (country) => {
  const sel = normalizeCountrySelection(country);
  return Boolean(sel) && sel !== "all";
};

/**
 * Resolves destination ONCE per row (row._destination) and, when a country is
 * selected, returns only the rows matching it. Requires "calleee164" in the
 * fetched attributes and row._account (set by fetchCDRsForAccounts).
 */
const annotateAndFilterByCountry = (rows, countryCodes, selectedCountry) => {
  const sel = normalizeCountrySelection(selectedCountry);
  const filterOn = Boolean(sel) && sel !== "all";
  const out = filterOn ? [] : rows;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const lookup = getCountryLookupFromCdrRow(row);
    const country = getCountryFromNumber(lookup.value, countryCodes);
    row._destination = lookup.trunkResolved ? country : UNMAPPED_TRUNK_LABEL;
    if (filterOn && String(country || "").trim().toLowerCase() === sel) {
      out.push(row);
    }
  }
  return out;
};

/* ===================== CORE: FETCH CDRs (single-query) ===================== */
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
  trunk = "all",
  attributes,
  group,
}) => {
  const startTs = Number(formatTime(startDate, startHour, startMinute));
  const endTs = Number(formatTime(endDate, endHour, endMinute, true));

  // starttime is BIGINT -> plain BETWEEN, uses the index on starttime
  const timerangeCondition = {
    starttime: { [Op.between]: [startTs, endTs] },
  };

  /* --- Resolve account list --- */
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
      order: [["id", "ASC"]], // deterministic collision handling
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

  // Global trunk map - used ONLY for the SQL WHERE trunk filter
  const globalTrunkMap = buildGlobalTrunkMap(accounts, vendorReport);
  const trunkCondition = getTrunkWhereCondition(
    trunk,
    globalTrunkMap,
    vendorReport,
  );

  // Pre-resolve owner names in one query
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

  const buildMeta = (account) => ({
    id: account.id,
    accountId: account.accountId,
    accountName: account.accountName,
    accountRole: account.accountRole,
    ownerName: account.accountOwner ? ownerMap[account.accountOwner] || "" : "",
    trunkPrefixMap: buildAccountTrunkMap(account, vendorReport),
  });

  /* ── SINGLE-ACCOUNT CASE ── */
  if (accounts.length === 1) {
    const account = accounts[0];
    const conditions = buildAccountConditions(account, vendorReport);
    if (conditions.length === 0) return [];

    const where = {
      [Op.and]: [
        timerangeCondition,
        { [Op.or]: conditions },
        ...(trunkCondition ? [trunkCondition] : []),
      ],
    };

    const t0 = Date.now();
    const rows = await CDR.findAll({
      attributes,
      where,
      group: group && group.length ? group : undefined,
      raw: true,
    });
    logger.info(
      `[report] single account db=${Date.now() - t0}ms rows=${rows.length}`,
    );

    const meta = buildMeta(account);
    for (let i = 0; i < rows.length; i++) rows[i]._account = meta;
    return rows;
  }

  /* ── MULTI-ACCOUNT ("all") CASE: single query + JS-side mapping ── */
  const { codeField, ipField } = getReportFields(vendorReport);

  const codeToAccount = new Map();
  const ipToAccount = new Map();

  const register = (map, key, meta, label) => {
    const existing = map.get(key);
    if (existing && existing.id !== meta.id) {
      logger.warn(
        `[report] ${label} "${key}" is configured on multiple accounts ` +
          `("${existing.accountName}", "${meta.accountName}") - keeping first`,
      );
      return;
    }
    map.set(key, meta);
  };

  for (const account of accounts) {
    const { codes, ips } = getAccountMatchers(account, vendorReport);
    if (codes.length === 0 && ips.length === 0) continue;
    const meta = buildMeta(account);
    codes.forEach((c) => register(codeToAccount, c, meta, codeField));
    ips.forEach((ip) => register(ipToAccount, ip, meta, ipField));
  }

  if (codeToAccount.size === 0 && ipToAccount.size === 0) return [];

  // One IN-list per indexed column instead of hundreds of OR branches
  const orConditions = [];
  if (codeToAccount.size > 0)
    orConditions.push({ [codeField]: { [Op.in]: [...codeToAccount.keys()] } });
  if (ipToAccount.size > 0)
    orConditions.push({ [ipField]: { [Op.in]: [...ipToAccount.keys()] } });

  // Add ONLY the mapping fields that are actually needed (keeps GROUP BY small)
  const attrKey = (a) => (Array.isArray(a) ? a[1] : a);
  const attrNames = attributes.map(attrKey);
  const neededFields = [
    ...(codeToAccount.size > 0 ? [codeField] : []),
    ...(ipToAccount.size > 0 ? [ipField] : []),
  ];
  const finalAttributes = [
    ...attributes,
    ...neededFields.filter((f) => !attrNames.includes(f)),
  ];
  const finalGroup = [
    ...(group || []),
    ...neededFields.filter((f) => !(group || []).includes(f)),
  ];

  const where = {
    [Op.and]: [
      timerangeCondition,
      { [Op.or]: orConditions },
      ...(trunkCondition ? [trunkCondition] : []),
    ],
  };

  const t0 = Date.now();
  const rows = await CDR.findAll({
    attributes: finalAttributes,
    where,
    group: finalGroup,
    raw: true,
  });
  const dbMs = Date.now() - t0;

  const allRows = [];
  let dropped = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const meta =
      ipToAccount.get(row[ipField]) || codeToAccount.get(row[codeField]);
    if (!meta) {
      dropped++;
      continue;
    }
    row._account = meta;
    allRows.push(row);
  }

  logger.info(
    `[report] all accounts=${accounts.length} db=${dbMs}ms rows=${rows.length} mapped=${allRows.length} dropped=${dropped}`,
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

    // calleee164 is needed only to filter by country
    const needCountry = isCountryFiltered(country);
    const countryCodes = needCountry ? await getCountryCodes() : null;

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
        ...(needCountry ? ["calleee164"] : []),
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.failedCall), "failed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: ["hour", ...(needCountry ? ["calleee164"] : [])],
    });

    const filteredRows = needCountry
      ? annotateAndFilterByCountry(rows, countryCodes, country)
      : rows;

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
      agg.attempts += toNum(r.attempts);
      agg.completed += toNum(r.completed);
      agg.failed += toNum(r.failed);
      agg.duration += toNum(r.duration);
      agg.revenue += toNum(r.revenue);
      agg.cost += toNum(r.cost);
    }

    const resolvedOwnerName =
      accountId !== "all" && rows.length > 0
        ? rows[0]._account?.ownerName || ""
        : "";

    const data = [];
    const hourKeys = Array.from(hourlyMap.keys()).sort((a, b) => a - b);
    let totalAttempts = 0,
      totalCompleted = 0,
      totalRevenue = 0;

    for (let i = 0; i < hourKeys.length; i++) {
      const r = hourlyMap.get(hourKeys[i]);
      const row = {
        hour: r.hour,
        accountOwner: resolvedOwnerName,
        attempts: r.attempts,
        completed: r.completed,
        asr: pctOf(r.completed, r.attempts),
        acd: r.completed > 0 ? round(r.duration / 60 / r.completed, 4) : 0,
        duration: r.duration,
        revenue: round(r.revenue, 4),
        cost: round(r.cost, 4),
        margin: round(r.revenue - r.cost, 4),
      };
      data.push(row);
      totalAttempts += row.attempts;
      totalCompleted += row.completed;
      totalRevenue += row.revenue;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalAttempts,
        totalCompleted,
        totalRevenue,
        avgASR: pctOf(totalCompleted, totalAttempts),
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

    const accountField = vendorReport ? "agentaccount" : "customeraccount";
    // calleee164 is fetched only when destination is really needed
    // (keeps the number of GROUP BY rows small)
    const needDestination = DestinationBreakdown || isCountryFiltered(country);
    const countryCodes = needDestination ? await getCountryCodes() : null;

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
      attributes: [
        ...(getDailyReport ? [[DATE_LIT, "date"]] : []),
        accountField,
        ...(needDestination ? ["calleee164"] : []),
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        accountField,
        ...(needDestination ? ["calleee164"] : []),
        ...(getDailyReport ? [DATE_LIT] : []),
      ],
    });

    const filteredCdrs = needDestination
      ? annotateAndFilterByCountry(cdrs, countryCodes, country)
      : cdrs;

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
      const destination = DestinationBreakdown ? r._destination : "";

      const key = getDailyReport
        ? `${r.date}|${r._account.accountId}|${destination}`
        : `${r._account.accountId}|${destination}`;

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
      g.attempts += toNum(r.attempts);
      g.completed += toNum(r.completed);
      g.duration += toNum(r.duration);
      g.revenue += toNum(r.revenue);
      g.cost += toNum(r.cost);
    }

    const grouped = Object.values(groupedData);
    if (getDailyReport) {
      grouped.sort((a, b) => strCmp(a.date, b.date));
    }

    const data = [];
    let totalRevenue = 0,
      totalCost = 0,
      totalMargin = 0;

    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const margin = r.revenue - r.cost;
      const row = {
        ...(getDailyReport ? { date: r.date } : {}),
        accountCode: r.accountCode,
        accountName: r.accountName,
        accountOwner: r.ownerName,
        ...(DestinationBreakdown ? { destination: r.destination } : {}),
        attempts: r.attempts,
        completed: r.completed,
        asr: pctOf(r.completed, r.attempts),
        acd: r.completed > 0 ? round(r.duration / 60 / r.completed, 4) : 0,
        duration: r.duration,
        revenue: round(r.revenue, 6),
        cost: round(r.cost, 6),
        margin: round(margin, 6),
        marginPercent: pctOf(margin, r.revenue),
      };
      data.push(row);
      totalRevenue += row.revenue;
      totalCost += row.cost;
      totalMargin += row.margin;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalRevenue,
        totalCost,
        totalMargin,
        // weighted: overall margin / overall revenue
        avgMarginPercent: pctOf(totalMargin, totalRevenue),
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
    const accountField = vendorReport ? "agentaccount" : "customeraccount";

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
      attributes: [
        ...(getDailyReport ? [[DATE_LIT, "date"]] : []),
        accountField,
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [DATE_LIT] : []),
        accountField,
        "calleee164",
      ],
    });

    const filteredCdrs = annotateAndFilterByCountry(cdrs, countryCodes, country);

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
      const destination = r._destination;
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
      g.attempts += toNum(r.attempts);
      g.completed += toNum(r.completed);
      g.duration += toNum(r.duration);
      g.revenue += toNum(r.revenue);
      g.cost += toNum(r.cost);
    }

    const grouped = Object.values(groupedData);

    // Sort by date asc, then accountName
    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? strCmp(a.date, b.date)
          : strCmp(a.accountName, b.accountName),
      );
    }

    const data = [];
    const accountSet = new Set();
    const destinationSet = new Set();
    const unresolvedAccounts = new Set();
    let totalLoss = 0,
      negativeMarginCalls = 0,
      unresolvedTrunkCount = 0;

    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const margin = r.revenue - r.cost;
      if (margin >= 0) continue;

      const row = {
        ...(getDailyReport ? { date: r.date } : {}),
        accountCode: r.accountCode,
        accountName: r.accountName,
        accountOwner: r.ownerName,
        destination: r.destination,
        attempts: r.attempts,
        completed: r.completed,
        asr: pctOf(r.completed, r.attempts, 2),
        acd: r.completed > 0 ? round(r.duration / 60 / r.completed, 4) : 0,
        duration: r.duration,
        revenue: round(r.revenue, 6),
        cost: round(r.cost, 6),
        margin: round(margin, 6),
        marginPercent: pctOf(margin, r.revenue),
      };
      data.push(row);

      totalLoss += row.margin;
      negativeMarginCalls += row.attempts;
      accountSet.add(row.accountCode);
      destinationSet.add(row.destination);
      if (row.destination === UNMAPPED_TRUNK_LABEL) {
        unresolvedTrunkCount += row.attempts;
        unresolvedAccounts.add(row.accountName);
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

    // Selected side's name comes from the account; only the OTHER side's name is fetched
    const nameCols = vendorReport ? ["customername"] : ["agentname"];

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
      attributes: [
        ...(getDailyReport ? [[DATE_LIT, "date"]] : []),
        "customeraccount",
        "agentaccount",
        ...nameCols,
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [DATE_LIT] : []),
        "customeraccount",
        "agentaccount",
        ...nameCols,
        "calleee164",
      ],
    });

    const filteredCdrs = annotateAndFilterByCountry(cdrs, countryCodes, country);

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
      const destination = r._destination;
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
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += toNum(r.attempts);
      g.completed += toNum(r.completed);
      g.duration += toNum(r.duration);
      g.revenue += toNum(r.revenue);
      g.cost += toNum(r.cost);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? strCmp(a.date, b.date)
          : strCmp(a.customername, b.customername),
      );
    }

    const data = [];
    const customerSet = new Set();
    let totalAttempts = 0,
      totalCompleted = 0,
      totalRevenue = 0,
      totalCost = 0;

    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const cst = r.cost;
      const margin = rev - cst;
      const dur = r.duration / 60; // minutes (duration is in seconds)
      const comp = r.completed;
      const acd = comp > 0 ? round(dur / comp, 4) : 0;

      const row = {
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
        asr: pctOf(comp, r.attempts),
        acd,
        rawDuration: dur,
        custRoundedDuration: acd,
        vendRoundedDuration: acd,
        revenue: round(rev, 6),
        revenuePerMin: dur > 0 ? round(rev / dur, 4) : 0,
        cost: round(cst, 6),
        costPerMin: dur > 0 ? round(cst / dur, 4) : 0,
        margin: round(margin, 6),
        marginPerMin: dur > 0 ? round(margin / dur, 4) : 0,
        marginPercent: pctOf(margin, rev),
        failedCalls: r.attempts - comp,
      };
      data.push(row);

      customerSet.add(row.customer);
      totalAttempts += row.attempts;
      totalCompleted += row.completed;
      totalRevenue += row.revenue;
      totalCost += row.cost;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalCustomers: customerSet.size,
        totalAttempts,
        totalRevenue,
        totalCost,
        // weighted: total completed / total attempts
        avgASR: pctOf(totalCompleted, totalAttempts, 6),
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
      attributes: [
        ...(getDailyReport ? [[DATE_LIT, "date"]] : []),
        "customeraccount",
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [DATE_LIT] : []),
        "customeraccount",
        "calleee164",
      ],
    });

    const filteredCdrs = annotateAndFilterByCountry(cdrs, countryCodes, country);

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
      const vendDestination = r._destination;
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
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += toNum(r.attempts);
      g.completed += toNum(r.completed);
      g.duration += toNum(r.duration);
      g.revenue += toNum(r.revenue);
      g.cost += toNum(r.cost);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? strCmp(a.date, b.date)
          : strCmp(a.customername, b.customername),
      );
    }

    const data = [];
    const customerSet = new Set();
    let totalAttempts = 0,
      totalCompleted = 0,
      totalRevenue = 0;

    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const margin = rev - r.cost;
      const dur = r.duration / 60;
      const comp = r.completed;

      const row = {
        ...(getDailyReport ? { date: r.date } : {}),
        custAccountCode: r.customeraccount,
        accountOwner: r.ownerName,
        customer: r.customername,
        vendDestination: r.vendDestination,
        attempts: r.attempts,
        completed: comp,
        asr: pctOf(comp, r.attempts),
        acd: comp > 0 ? round(dur / comp, 4) : 0,
        revenue: round(rev, 6),
        cost: round(r.cost, 6),
        margin: round(margin, 6),
        marginPercent: pctOf(margin, rev),
      };
      data.push(row);

      customerSet.add(row.customer);
      totalAttempts += row.attempts;
      totalCompleted += row.completed;
      totalRevenue += row.revenue;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalCustomers: customerSet.size,
        totalAttempts,
        totalRevenue,
        avgASR: pctOf(totalCompleted, totalAttempts, 6),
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
      attributes: [
        ...(getDailyReport ? [[DATE_LIT, "date"]] : []),
        "agentaccount",
        "calleee164",
        [fn("COUNT", col("*")), "attempts"],
        [fn("SUM", H.completedCall), "completed"],
        [fn("SUM", H.durationSec), "duration"],
        [fn("SUM", H.revenue), "revenue"],
        [fn("SUM", H.cost), "cost"],
      ],
      group: [
        ...(getDailyReport ? [DATE_LIT] : []),
        "agentaccount",
        "calleee164",
      ],
    });

    const filteredCdrs = annotateAndFilterByCountry(cdrs, countryCodes, country);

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
      const vendCountry = r._destination;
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
          attempts: 0,
          completed: 0,
          duration: 0,
          revenue: 0,
          cost: 0,
        };
      }
      const g = groupedData[key];
      g.attempts += toNum(r.attempts);
      g.completed += toNum(r.completed);
      g.duration += toNum(r.duration);
      g.revenue += toNum(r.revenue);
      g.cost += toNum(r.cost);
    }

    const grouped = Object.values(groupedData);

    if (getDailyReport) {
      grouped.sort((a, b) =>
        a.date !== b.date
          ? strCmp(a.date, b.date)
          : strCmp(a.agentname, b.agentname),
      );
    }

    const data = [];
    const vendorSet = new Set();
    let totalAttempts = 0,
      totalCompleted = 0,
      totalRevenue = 0,
      totalCost = 0;

    for (let i = 0; i < grouped.length; i++) {
      const r = grouped[i];
      const rev = r.revenue;
      const cst = r.cost;
      const margin = rev - cst;
      const dur = r.duration / 60;
      const comp = r.completed;

      const row = {
        ...(getDailyReport ? { date: r.date } : {}),
        vendAccountCode: r.agentaccount,
        accountOwner: r.ownerName,
        vendor: r.agentname,
        vendDestination: r.vendDestination,
        attempts: r.attempts,
        completed: comp,
        asr: pctOf(comp, r.attempts),
        acd: comp > 0 ? round(dur / comp, 4) : 0,
        revenue: round(rev, 6),
        cost: round(cst, 6),
        costPerMin: dur > 0 ? round(cst / dur, 6) : 0,
        margin: round(margin, 6),
        marginPercent: pctOf(margin, rev),
      };
      data.push(row);

      vendorSet.add(row.vendor);
      totalAttempts += row.attempts;
      totalCompleted += row.completed;
      totalRevenue += row.revenue;
      totalCost += row.cost;
    }

    res.json({
      success: true,
      data,
      summary: {
        totalVendors: vendorSet.size,
        totalAttempts,
        totalRevenue,
        totalCost,
        avgASR: pctOf(totalCompleted, totalAttempts, 6),
      },
    });
  } catch (e) {
    logger.error("Vendor-only Traffic Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== MISSING GATEWAY REPORT ===================== */
// "Missing gateway" = CDRs in the time range whose customer/vendor side
// (code, name, or IP) doesn't match ANY known active account. Same shape
// as every other report here: a plain `starttime` range (uses
// idx_cdr_starttime_ms) plus a set-based exclusion built once in JS from
// the account list — no correlated per-row subquery against accounts.
//
// The exclusion set intentionally includes name matches (unlike
// buildAccountConditions elsewhere, which skips names because that field
// isn't indexed and would break GROUP BY-based account attribution). A
// false "missing" flag is worse here — this report's whole point is
// surfacing real anomalies — so we'd rather match by name than mislabel a
// legitimately-known account as a missing gateway.
// SUMs the column across the group — must wrap in SUM() since this is used
// alongside GROUP BY; a bare per-row expression on a non-grouped column
// ("column CDR.feetime must appear in the GROUP BY clause or be used in an
// aggregate function") is exactly what this fixes.
const missingGatewaySafeNum = (column) => `
  COALESCE(SUM(NULLIF(regexp_replace(COALESCE(${column}::text, ''), '[^0-9.\\-]', '', 'g'), '')::numeric), 0)
`;

exports.missingGatewayReport = async (req, res) => {
  try {
    const {
      startDate,
      endDate,
      search = "",
      vendorReport = false,
      page = 1,
      limit = 25,
    } = req.body;

    if (!startDate || !endDate) {
      return res.status(400).json({ error: "startDate and endDate are required" });
    }

    const startTs = Number(formatTime(startDate, 0, 0));
    const endTs = Number(formatTime(endDate, 23, 59, true));
    if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) {
      return res.status(400).json({ error: "Invalid startDate or endDate" });
    }

    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 25));
    const offset = (safePage - 1) * safeLimit;

    const { codeField, nameField, ipField } = getReportFields(vendorReport);

    // Build the known code/name/IP sets across active accounts for this
    // side ONCE, in JS. This replaces a correlated NOT EXISTS subquery
    // (re-parsing every account's auth JSON per CDR row) with a plain
    // NOT IN filter Postgres can evaluate cheaply after the starttime
    // index has already narrowed the row set down.
    const roleFilter = vendorReport
      ? { accountRole: { [Op.in]: ["vendor", "both"] } }
      : { accountRole: { [Op.in]: ["customer", "both"] } };

    const accounts = await Account.findAll({
      where: { active: true, ...roleFilter },
      attributes: [
        "customerCode",
        "vendorCode",
        "gatewayId",
        "customerauthenticationType",
        "customerauthenticationValue",
        "vendorauthenticationType",
        "vendorauthenticationValue",
      ],
      raw: true,
    });

    const knownCodes = new Set();
    const knownNames = new Set();
    const knownIps = new Set();
    for (const account of accounts) {
      const { codes, ips, names } = getAccountMatchers(account, vendorReport);
      codes.forEach((c) => knownCodes.add(c));
      ips.forEach((i) => knownIps.add(i));
      names.forEach((n) => knownNames.add(n));
    }

    // field IS NULL OR field NOT IN (known) — the IS NULL branch matters:
    // plain "NOT IN" is NULL (not true) when the column is NULL, which would
    // silently exclude genuinely-unmatched NULL-code rows from the report.
    const notInOrNull = (field, set) =>
      set.size
        ? { [Op.or]: [{ [field]: null }, { [field]: { [Op.notIn]: [...set] } }] }
        : null;

    const unmatchedConditions = [
      notInOrNull(codeField, knownCodes),
      notInOrNull(nameField, knownNames),
      notInOrNull(ipField, knownIps),
    ].filter(Boolean);

    const searchTerm = String(search || "").trim();
    const searchConditions = searchTerm
      ? {
          [Op.or]: [
            { callerip: { [Op.iLike]: `%${searchTerm}%` } },
            { calleeip: { [Op.iLike]: `%${searchTerm}%` } },
            { customeraccount: { [Op.iLike]: `%${searchTerm}%` } },
            { agentaccount: { [Op.iLike]: `%${searchTerm}%` } },
            { customername: { [Op.iLike]: `%${searchTerm}%` } },
            { agentname: { [Op.iLike]: `%${searchTerm}%` } },
            { callergatewayid: { [Op.iLike]: `%${searchTerm}%` } },
            { callere164: { [Op.iLike]: `%${searchTerm}%` } },
            { calleee164: { [Op.iLike]: `%${searchTerm}%` } },
          ],
        }
      : null;

    // starttime is a plain BIGINT column — a straight BETWEEN here uses
    // idx_cdr_starttime_ms, same as every other report in this file.
    const where = {
      [Op.and]: [
        { starttime: { [Op.between]: [Math.trunc(startTs), Math.trunc(endTs)] } },
        ...unmatchedConditions,
        ...(searchConditions ? [searchConditions] : []),
      ],
    };

    const gatewayExpr = vendorReport
      ? `COALESCE(NULLIF(TRIM("calleeip"::text), ''), 'unknown')`
      : `COALESCE(NULLIF(TRIM("callerip"::text), ''), NULLIF(TRIM("callergatewayid"::text), ''), 'unknown')`;

    // Pagination and the total group count both happen in ONE query via
    // COUNT(*) OVER() — a window function runs after GROUP BY but before
    // LIMIT, so every returned row carries the true total group count.
    // This replaces the old approach of loading every unmatched gateway
    // group for the whole date range into Node and slicing it there.
    const t0 = Date.now();
    const rows = await CDR.findAll({
      where,
      attributes: [
        [literal(gatewayExpr), "gateway"],
        [fn("MIN", col("callerip")), "callerip"],
        [fn("MIN", col("calleeip")), "calleeip"],
        [fn("MIN", col("customeraccount")), "customeraccount"],
        [fn("MIN", col("customername")), "customername"],
        [fn("MIN", col("agentaccount")), "agentaccount"],
        [fn("MIN", col("agentname")), "agentname"],
        [fn("COUNT", col("*")), "occurrences"],
        [literal(missingGatewaySafeNum("feetime")), "duration"],
        [fn("MIN", col("starttime")), "firstSeen"],
        [fn("MAX", col("starttime")), "lastSeen"],
        [literal("COUNT(*) OVER()"), "totalGroups"],
      ],
      group: [literal(gatewayExpr)],
      order: [[literal('MAX("starttime")'), "DESC"]],
      limit: safeLimit,
      offset,
      raw: true,
    });
    logger.info(`[report] missing-gateway db=${Date.now() - t0}ms rows=${rows.length}`);

    let totalCount = rows.length ? Number(rows[0].totalGroups) : 0;

    // Only hit the DB again for a beyond-last-page request (rare) — the
    // window function above has nothing to read from when 0 rows come back.
    if (!rows.length && safePage > 1) {
      const countRow = await CDR.findOne({
        where,
        attributes: [[fn("COUNT", fn("DISTINCT", literal(gatewayExpr))), "total"]],
        raw: true,
      });
      totalCount = Number(countRow?.total || 0);
    }

    const data = rows.map((row) => ({
      id: row.gateway,
      gateway: row.gateway || "unknown",
      callerip: row.callerip || "",
      calleeip: row.calleeip || "",
      customeraccount: row.customeraccount || "",
      customername: row.customername || "",
      agentaccount: row.agentaccount || "",
      agentname: row.agentname || "",
      occurrences: toNum(row.occurrences),
      duration: toNum(row.duration),
      firstSeen: toNum(row.firstSeen),
      lastSeen: toNum(row.lastSeen),
    }));

    res.json({
      success: true,
      data,
      summary: {
        total: totalCount,
        pageCount: data.length,
        uniqueGateways: totalCount,
        totalDuration: data.reduce((s, r) => s + r.duration, 0),
        totalOccurrences: data.reduce((s, r) => s + r.occurrences, 0),
      },
      pagination: {
        total: totalCount,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(totalCount / safeLimit) || 0,
      },
    });
  } catch (e) {
    logger.error("Missing Gateway Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== DEBUG ENDPOINT ===================== */
exports.debugMapping = async (req, res) => {
  try {
    const { accountId, vendorReport = false } = req.body;

    if (!accountId || accountId === "all") {
      return res.json({
        success: true,
        message: "No specific account selected",
        sampleCdrs: await CDR.findAll({
          limit: 5,
          order: [["starttime", "DESC"]],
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

    const conditions = buildAccountConditions(account, vendorReport, {
      includeNames: true,
    });
    let cdrs = [];
    if (conditions.length > 0) {
      // Bounded to the last 7 days so this never turns into a full table scan
      const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
      cdrs = await CDR.findAll({
        where: {
          [Op.and]: [
            { starttime: { [Op.gte]: since } },
            { [Op.or]: conditions },
          ],
        },
        order: [["starttime", "DESC"]],
        limit: 5,
        attributes: [
          "customeraccount",
          "agentaccount",
          "customername",
          "agentname",
          "callerip",
          "calleeip",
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
        vendorauthenticationType: account.vendorauthenticationType,
        vendorauthenticationValue: account.vendorauthenticationValue,
        accountRole: account.accountRole,
        accountOwner: account.accountOwner,
      },
      conditions,
      sampleCdrs: cdrs,
      message:
        conditions.length > 0
          ? `Found ${cdrs.length} sample CDRs (last 7 days) using ${
              vendorReport
                ? account.vendorauthenticationType ||
                  account.customerauthenticationType
                : account.customerauthenticationType
            } authentication`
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
            attributes: ["id", "first_name", "last_name", "email"],
            raw: true,
          })
        : [];

    const ownerMapByUserId = {};
    owners.forEach((o) => {
      ownerMapByUserId[o.id] = {
        name: `${o.first_name} ${o.last_name}`,
        email: o.email,
      };
    });

    const accountsWithOwners = accounts.map((a) => ({
      ...a,
      ownerName: a.accountOwner
        ? ownerMapByUserId[a.accountOwner]?.name || ""
        : "",
      ownerEmail: a.accountOwner
        ? ownerMapByUserId[a.accountOwner]?.email || ""
        : "",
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

/* ===================== EXPORT REPORT ===================== */
const normalizeKey = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const columnToLetter = (colNum) => {
  let temp;
  let letter = "";
  while (colNum > 0) {
    temp = (colNum - 1) % 26;
    letter = String.fromCharCode(65 + temp) + letter;
    colNum = Math.floor((colNum - temp - 1) / 26);
  }
  return letter;
};

const computeColumnTotals = (columns, data) => {
  const totals = {};
  for (let i = 0; i < data.length; i++) {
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
  return totals;
};

const nameHas = (n, list) => list.some((k) => n === k || n.includes(k));

/**
 * Builds the text for one SUMMARY cell. `missing` is what a column with no
 * numeric total falls back to (0 for Excel, "" for CSV).
 */
const summarizeColumn = (colName, totals, rowCount, missing) => {
  const n = normalizeKey(colName);
  const total = totals[colName];
  let label = "";
  let raw = "";

  if (nameHas(n, ["attempts", "calls", "totalcalls", "total_calls"])) {
    label = "Total Calls :-";
    raw = total ?? missing;
  } else if (nameHas(n, ["completed", "comp", "answeredcalls"])) {
    label = "Completed Calls :-";
    raw = total ?? missing;
  } else if (n.includes("revenue") || n.includes("rev") || n.includes("amount")) {
    label = "Total Revenue :-";
    raw = total ?? missing;
  } else if (n.includes("cost") && !n.includes("costper")) {
    label = "Total Cost :-";
    raw = total ?? missing;
  } else if (n.includes("margin") && !n.includes("marginpercent")) {
    label = "Total Margin :-";
    raw = total ?? missing;
  } else if (n === "duration" || n.includes("duration") || n.includes("acd")) {
    label = "Total Duration :-";
    raw = total ?? missing;
  } else if (n === "asr" || n.includes("asr")) {
    label = "Avg ASR :-";
    const attemptsKey = Object.keys(totals).find((k) =>
      normalizeKey(k).includes("attempt"),
    );
    const completedKey = Object.keys(totals).find(
      (k) =>
        normalizeKey(k).includes("completed") || normalizeKey(k).includes("comp"),
    );
    const attemptsSum = attemptsKey ? totals[attemptsKey] : undefined;
    const completedSum = completedKey ? totals[completedKey] : undefined;
    if (attemptsSum > 0 && completedSum >= 0) {
      raw = parseFloat(((completedSum / attemptsSum) * 100).toFixed(6));
    } else if (total !== undefined) {
      raw = parseFloat((total / rowCount).toFixed(6));
    }
  } else if (total !== undefined) {
    label = "Total :-";
    raw = total;
  }

  if (raw === "" || raw === undefined) return "";
  const formatted =
    typeof raw === "number" ? Number(raw).toFixed(4) : String(raw);
  return `${label} ${formatted}`.trim();
};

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

    const totals = computeColumnTotals(columns, data);
    const rowCount = data.length;
    const safeFileName = String(fileName || "report").replace(
      /[^\w.\-]+/g,
      "_",
    );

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
        const text = summarizeColumn(columns[idx], totals, rowCount, 0);
        if (!text) continue;
        const cell = summaryRow.getCell(idx + 1);
        cell.value = text;
        cell.font = { bold: true };
        cell.alignment = { horizontal: "right" };
      }

      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename=${safeFileName}.xlsx`,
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

      const summaryRowArr = Array(columns.length).fill("");
      summaryRowArr[0] = "SUMMARY";
      for (let i = 0; i < columns.length; i++) {
        const text = summarizeColumn(columns[i], totals, rowCount, "");
        if (text) summaryRowArr[i] = text;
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
        `attachment; filename=${safeFileName}.csv`,
      );
      res.status(200).send(finalCsv);
    }
  } catch (e) {
    logger.error("Export Report Error:", e);
    res.status(500).json({ error: e.message });
  }
};

/* ===================== SOA: SHARED HELPERS ===================== */

const getRoleLabel = (role) => {
  const r = String(role || "").toLowerCase();
  if (r === "both") return "Bilateral";
  if (r === "customer") return "Customer";
  if (r === "vendor") return "Vendor";
  return "Account";
};

const sumBy = (arr, getter) => arr.reduce((s, x) => s + getter(x), 0);

const computeSOATotals = ({
  includeCustomer,
  includeVendor,
  customerInvoices,
  customerPayments,
  vendorInvoices,
  vendorPayments,
}) => {
  const totalCustInv = sumBy(customerInvoices, (i) => Number(i.totalAmount || 0));
  const totalInbound = sumBy(customerPayments, (p) => Number(p.amount || 0));
  const custBalance = totalCustInv - totalInbound;

  const totalVendInv = sumBy(
    vendorInvoices,
    (i) => Number(i.grandTotal || 0) - Number(i.creditNoteAmount || 0),
  );
  const totalOutbound = sumBy(vendorPayments, (p) => Number(p.amount || 0));
  const vendBalance = totalVendInv - totalOutbound;

  const netRaw =
    (includeCustomer ? custBalance : 0) - (includeVendor ? vendBalance : 0);
  const netAmount = Math.abs(netRaw);
  const netPosition =
    netRaw > 0.001 ? "Receivable" : netRaw < -0.001 ? "Payable" : "Balanced";

  return {
    totalCustInv,
    totalInbound,
    custBalance,
    totalVendInv,
    totalOutbound,
    vendBalance,
    netAmount,
    netPosition,
  };
};

/**
 * Validates the request and loads the 4 SOA data sets.
 * Returns { error: { status, message } } or the full context.
 */
const loadSOAContext = async ({ account, startDate, endDate }) => {
  if (!account) {
    return { error: { status: 400, message: "Account is required" } };
  }

  const { customerCode, vendorCode, accountId } = account;
  const normalizedRole = String(account.accountRole || "").toLowerCase();
  const includeCustomer =
    ["customer", "both"].includes(normalizedRole) || Boolean(customerCode);
  const includeVendor =
    ["vendor", "both"].includes(normalizedRole) || Boolean(vendorCode);

  if (!includeCustomer && !includeVendor) {
    return {
      error: {
        status: 400,
        message: "Account role does not support SOA generation",
      },
    };
  }

  const normalizedStart = String(startDate || "").trim();
  const normalizedEnd = String(endDate || "").trim();
  const start = normalizedStart ? new Date(normalizedStart) : new Date(0);
  const end = normalizedEnd ? new Date(normalizedEnd) : new Date();
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { error: { status: 400, message: "Invalid date range" } };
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

  const paymentsQuery = (direction) =>
    Payment.findAll({
      where: {
        accountId,
        paymentDirection: direction,
        paymentDate: { [Op.between]: [startTs, endTs] },
      },
      order: [["paymentDate", "ASC"]],
      raw: true,
    });

  const [customerInvoices, customerPayments, vendorInvoices, vendorPayments] =
    await Promise.all([
      includeCustomer && customerCode
        ? Invoice.findAll({
            where: {
              customerCode,
              invoiceDate: { [Op.between]: [startTs, endTs] },
            },
            order: [["invoiceDate", "ASC"]],
            raw: true,
          })
        : Promise.resolve([]),

      includeCustomer && accountId
        ? paymentsQuery("inbound")
        : Promise.resolve([]),

      includeVendor && vendorCode
        ? VendorInvoice.findAll({
            where: vendorInvWhere,
            order: [["createdAt", "ASC"]],
            raw: true,
          })
        : Promise.resolve([]),

      includeVendor && accountId
        ? paymentsQuery("outbound")
        : Promise.resolve([]),
    ]);

  return {
    account,
    includeCustomer,
    includeVendor,
    normalizedStart,
    normalizedEnd,
    customerInvoices,
    customerPayments,
    vendorInvoices,
    vendorPayments,
  };
};

const soaFileName = (accountName, start, end) =>
  `SOA_${String(accountName || "account").replace(/[^\w.\-]+/g, "_")}_${start}_${end}.xlsx`;

/* ===================== SOA: BUILD EXCEL BUFFER ===================== */
/**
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

  // UTC-safe date formatter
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

  const {
    totalCustInv,
    totalInbound,
    custBalance,
    totalVendInv,
    totalOutbound,
    vendBalance,
    netAmount,
    netPosition,
  } = computeSOATotals({
    includeCustomer,
    includeVendor,
    customerInvoices,
    customerPayments,
    vendorInvoices,
    vendorPayments,
  });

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

  // numFmt BEFORE value - prevents ExcelJS from locking the default format
  const setMoney = (cell, value, font) => {
    cell.numFmt = "#,##0.0000";
    cell.value = value;
    if (font) cell.font = font;
  };

  const balanceColor = (v) => (v > 0 ? "FFCC0000" : "FF006600");
  const positionColor =
    netPosition === "Receivable"
      ? "FF006600"
      : netPosition === "Payable"
        ? "FFCC0000"
        : "FF555555";

  // ── Title block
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

  // ── Section headers row 4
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

  // ── Column headers row 5
  const hRow = ws.getRow(5);
  if (includeCustomer) {
    setColHeader(hRow, 1, "Invoice No.");
    setColHeader(hRow, 2, "Period");
    setColHeader(hRow, 3, "Amount");
    setColHeader(hRow, 4, "Balance");
    setColHeader(hRow, 6, "Payment No.");
    setColHeader(hRow, 7, "Date");
    setColHeader(hRow, 8, "Method");
    setColHeader(hRow, 9, "Amount");
  }
  if (includeVendor) {
    setColHeader(hRow, 11, "Invoice No.");
    setColHeader(hRow, 12, "Period");
    setColHeader(hRow, 13, "Amount (Net)");
    setColHeader(hRow, 14, "Balance");
    setColHeader(hRow, 16, "Payment No.");
    setColHeader(hRow, 17, "Date");
    setColHeader(hRow, 18, "Method");
    setColHeader(hRow, 19, "Amount");
  }

  // ── Data rows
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
        setMoney(row.getCell(3), Number(inv.totalAmount));
        const bal = Number(inv.balanceAmount);
        setMoney(row.getCell(4), bal, { color: { argb: balanceColor(bal) } });
      }

      const pay = customerPayments[i];
      if (pay) {
        row.getCell(6).value = pay.paymentNumber;
        row.getCell(7).value = fmtDate(pay.paymentDate);
        row.getCell(8).value = pay.paymentMethod || "";
        setMoney(row.getCell(9), Number(pay.amount), {
          color: { argb: "FF006600" },
        });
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
        setMoney(row.getCell(13), netInv);
        setMoney(row.getCell(14), bal, { color: { argb: balanceColor(bal) } });
      }

      const pay = vendorPayments[i];
      if (pay) {
        row.getCell(16).value = pay.paymentNumber;
        row.getCell(17).value = fmtDate(pay.paymentDate);
        row.getCell(18).value = pay.paymentMethod || "";
        setMoney(row.getCell(19), Number(pay.amount), {
          color: { argb: "FFCC6600" },
        });
      }
    }

    // Side borders for all data cells
    [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19].forEach((c) => {
      row.getCell(c).border = {
        left: { style: "thin" },
        right: { style: "thin" },
      };
    });

    currentRow++;
  }

  // ── Totals row
  currentRow++;
  const totRow = ws.getRow(currentRow);
  const boldFont = { bold: true };

  if (includeCustomer) {
    totRow.getCell(1).value = "TOTALS";
    totRow.getCell(1).font = boldFont;
    setMoney(totRow.getCell(3), totalCustInv, boldFont);
    setMoney(totRow.getCell(4), custBalance, boldFont);
    setMoney(totRow.getCell(9), totalInbound, boldFont);
    [1, 3, 4, 9].forEach((c) => {
      totRow.getCell(c).border = dblBorder;
    });
  }

  if (includeVendor) {
    totRow.getCell(11).value = "TOTALS";
    totRow.getCell(11).font = boldFont;
    setMoney(totRow.getCell(13), totalVendInv, boldFont);
    setMoney(totRow.getCell(14), vendBalance, boldFont);
    setMoney(totRow.getCell(19), totalOutbound, boldFont);
    [11, 13, 14, 19].forEach((c) => {
      totRow.getCell(c).border = dblBorder;
    });
  }

  // ── Net position block
  currentRow += 3;

  ws.mergeCells(`A${currentRow}:B${currentRow}`);
  ws.getCell(`A${currentRow}`).value = "NET POSITION:";
  ws.getCell(`A${currentRow}`).font = { bold: true, size: 11 };
  ws.getCell(`A${currentRow}`).alignment = { horizontal: "right" };

  const netPosCell = ws.getCell(`D${currentRow}`);
  setMoney(netPosCell, netAmount, {
    bold: true,
    size: 12,
    color: { argb: positionColor },
  });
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
    color: { argb: positionColor },
  };

  // ── Customer summary block
  if (includeCustomer) {
    currentRow += 2;

    ws.getCell(`A${currentRow}`).value = "Customer Invoices Total:";
    ws.getCell(`A${currentRow}`).font = boldFont;
    setMoney(ws.getCell(`C${currentRow}`), totalCustInv);

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Inbound Payments Total:";
    ws.getCell(`A${currentRow}`).font = boldFont;
    setMoney(ws.getCell(`C${currentRow}`), totalInbound, {
      color: { argb: "FF006600" },
    });

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Customer Balance (Receivable):";
    ws.getCell(`A${currentRow}`).font = boldFont;
    const custBalCell = ws.getCell(`C${currentRow}`);
    setMoney(custBalCell, custBalance, {
      bold: true,
      color: { argb: balanceColor(custBalance) },
    });
    custBalCell.border = { bottom: { style: "thin" } };
  }

  // ── Vendor summary block
  if (includeVendor) {
    currentRow += 2;

    ws.getCell(`A${currentRow}`).value = "Vendor Invoices Total (Net):";
    ws.getCell(`A${currentRow}`).font = boldFont;
    setMoney(ws.getCell(`C${currentRow}`), totalVendInv);

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Outbound Payments Total:";
    ws.getCell(`A${currentRow}`).font = boldFont;
    setMoney(ws.getCell(`C${currentRow}`), totalOutbound, {
      color: { argb: "FFCC6600" },
    });

    currentRow++;

    ws.getCell(`A${currentRow}`).value = "Vendor Balance (Payable):";
    ws.getCell(`A${currentRow}`).font = boldFont;
    const vendBalCell = ws.getCell(`C${currentRow}`);
    setMoney(vendBalCell, vendBalance, {
      bold: true,
      color: { argb: balanceColor(vendBalance) },
    });
    vendBalCell.border = { bottom: { style: "thin" } };
  }

  // ── Column widths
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

  // Buffer (also needed for the email attachment)
  return workbook.xlsx.writeBuffer();
}

/* ===================== EXPORT SOA ===================== */
exports.exportSOA = async (req, res) => {
  try {
    const ctx = await loadSOAContext(req.body);
    if (ctx.error) {
      return res.status(ctx.error.status).json({ error: ctx.error.message });
    }

    const buffer = await generateSOAExcelBuffer({
      account: ctx.account,
      startDate: ctx.normalizedStart,
      endDate: ctx.normalizedEnd,
      customerInvoices: ctx.customerInvoices,
      customerPayments: ctx.customerPayments,
      vendorInvoices: ctx.vendorInvoices,
      vendorPayments: ctx.vendorPayments,
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=${soaFileName(ctx.account.accountName, ctx.normalizedStart, ctx.normalizedEnd)}`,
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
    const { startDate, endDate } = req.body;

    const ctx = await loadSOAContext(req.body);
    if (ctx.error) {
      return res.status(ctx.error.status).json({ error: ctx.error.message });
    }

    const { account } = ctx;
    const { accountName, customerCode, vendorCode } = account;

    const totals = computeSOATotals(ctx);

    const excelBuffer = await generateSOAExcelBuffer({
      account,
      startDate: ctx.normalizedStart,
      endDate: ctx.normalizedEnd,
      customerInvoices: ctx.customerInvoices,
      customerPayments: ctx.customerPayments,
      vendorInvoices: ctx.vendorInvoices,
      vendorPayments: ctx.vendorPayments,
    });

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
      customerInvoices: ctx.customerInvoices,
      customerPayments: ctx.customerPayments,
      vendorInvoices: ctx.vendorInvoices,
      vendorPayments: ctx.vendorPayments,
      totals,
      attachment: {
        filename: soaFileName(accountName, ctx.normalizedStart, ctx.normalizedEnd),
        content: excelBuffer,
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