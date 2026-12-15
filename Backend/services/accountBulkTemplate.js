const ExcelJS = require('exceljs');
const { fn, col } = require('sequelize');
const User = require('../models/User');
const Customer = require('../models/Account');
const CountryCode = require('../models/CountryCode');

const MAX_ROWS = 1000;
const TEMPLATE_ROWS = 1000;
const SHEET_NAME = 'Accounts';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_POSTPAID_CREDIT_LIMIT = 1000; // AccountFormPanel ka default

// Account model ENUMs / AccountFormPanel dropdowns ke saath match
const ENUMS = {
  accountRole: ['customer', 'vendor', 'both'],
  accountStatus: ['active', 'inactive'],
  billingType: ['prepaid', 'postpaid'],
  billingCycle: ['daily', 'weekly', 'biweekly', 'monthly'],
  authType: ['ip', 'custom'],
};

// Header text normalize hone ke baad key se match hota hai ("Account Email *" -> "accountemail")
const COLUMNS = [
  { key: 'accountRole', header: 'Account Role', required: true, list: true, width: 16, note: 'customer / vendor / both' },
  { key: 'billingType', header: 'Billing Type', required: true, list: true, width: 16, note: `prepaid / postpaid. Postpaid gets default credit limit ${DEFAULT_POSTPAID_CREDIT_LIMIT}` },
  { key: 'accountName', header: 'Account Name', required: true, width: 28 },
  { key: 'contactPerson', header: 'Contact Person', width: 22 },
  { key: 'contactPersonEmail', header: 'Contact Person Email', width: 30 },
  { key: 'contactPersonPhone', header: 'Contact Person Phone', type: 'text', width: 22, note: 'Also saved as the account phone' },
  { key: 'accountOwner', header: 'Account Owner', required: true, list: true, width: 36, note: 'Pick from dropdown' },
  { key: 'email', header: 'Account Email', required: true, width: 30 },
  { key: 'ratesEmails', header: 'Rates Emails', required: true, width: 30, note: 'Comma separated' },
  { key: 'billingEmails', header: 'Billing Emails', width: 30, note: 'Comma separated. Blank = Rates Emails' },
  { key: 'nocEmails', header: 'NOC Emails', width: 30, note: 'Comma separated. Blank = Rates Emails' },
  { key: 'disputeEmails', header: 'Dispute Emails', width: 30, note: 'Comma separated. Blank = Rates Emails' },
  { key: 'soaEmail', header: 'SOA Email', width: 30, note: 'Blank = first Rates Email' },
  { key: 'accountStatus', header: 'Account Status', list: true, width: 16, note: 'Blank = active' },
  { key: 'country', header: 'Country', required: true, list: true, width: 28, note: 'Pick from dropdown' },
  { key: 'address', header: 'Address', width: 40, note: 'Full address in one cell' },
  { key: 'billingClass', header: 'Billing Class', required: true, list: true, width: 18 },
  { key: 'billingStartDate', header: 'Billing Start Date', required: true, type: 'date', width: 18, note: 'Date cell or YYYY-MM-DD' },
  { key: 'billingCycle', header: 'Billing Cycle', required: true, list: true, width: 16 },
  { key: 'lastBillingDate', header: 'Last Billing Date', type: 'date', width: 18, note: 'Blank = calculated automatically from Billing Start Date and Billing Cycle' },
  { key: 'openingBalance', header: 'Opening Balance', type: 'number', width: 18, note: 'Optional. Starting balance for the new account (prepaid: credit, postpaid: negative = owed). Blank = 0' },
  { key: 'authType', header: 'Auth Type', list: true, width: 14, note: 'Blank = ip' },
  { key: 'authValues', header: 'Auth Values', required: true, type: 'text', width: 36, note: 'Comma separated (IPs or custom values). Applied to customer and/or vendor side based on Account Role' },
  { key: 'customerTrunks', header: 'Customer Trunks', type: 'text', width: 36, note: 'NAME:PREFIX comma separated, e.g. NCLI:1010, CLI:2010. Used for customer / both' },
  { key: 'vendorTrunks', header: 'Vendor Trunks', type: 'text', width: 36, note: 'NAME:PREFIX comma separated. Used for vendor / both' },
];

const HEADER_LOOKUP = {};
const normKey = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
COLUMNS.forEach((c) => {
  HEADER_LOOKUP[normKey(c.key)] = c.key;
  HEADER_LOOKUP[normKey(c.header)] = c.key;
});

/* ───────────────────────────── Date helpers ───────────────────────────── */

const toUtcDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const fmtDate = (d) => d.toISOString().slice(0, 10);

// AccountFormPanel.getInitialLastBillingDate ka port (create ke time form yahi nikalta hai)
const getInitialLastBillingDate = (cycle, startIso) => {
  const ref = toUtcDate(startIso);
  const y = ref.getUTCFullYear();
  const m = ref.getUTCMonth();
  const day = ref.getUTCDate();

  switch (cycle) {
    case 'monthly':
      return fmtDate(new Date(Date.UTC(y, m, 1)));
    case 'weekly': {
      const dow = ref.getUTCDay();
      const offset = dow === 0 ? -6 : 1 - dow; // pichla Monday
      return fmtDate(new Date(Date.UTC(y, m, day + offset)));
    }
    case 'biweekly':
      return fmtDate(new Date(Date.UTC(y, m, day <= 15 ? 1 : 16)));
    case 'daily':
      return fmtDate(new Date(Date.UTC(y, m, day - 1)));
    default:
      return '';
  }
};

/* ───────────────────────────── Lookups ───────────────────────────── */

const loadLookups = async () => {
  const [userRows, countryRows, classRows] = await Promise.all([
    User.findAll({
      attributes: ['id', 'first_name', 'last_name', 'email'],
      order: [['first_name', 'ASC']],
      raw: true,
    }),
    CountryCode.findAll({ raw: true }),
    // TODO: fetchBillingClassProfiles jis model/table se aata hai (tag), wahan se uthao
    Customer.findAll({
      attributes: [[fn('DISTINCT', col('billingClass')), 'billingClass']],
      raw: true,
    }),
  ]);

  const users = userRows
    .filter((u) => u.email)
    .map((u) => {
      const name = [u.first_name, u.last_name].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim() || 'User';
      return { id: u.id, email: u.email, label: `${name} <${u.email}>` };
    });

  // Panel ke fetchCountryCodes jaisa: { country_name, code }
  const seen = new Set();
  const countries = [];
  for (const c of countryRows) {
    const name = String(c.country_name ?? '').trim();
    const code = String(c.code ?? '').replace(/^\+/, '').trim();
    if (!name || !code) continue;
    const label = `${name} (${code})`;
    if (seen.has(label)) continue;
    seen.add(label);
    countries.push({ name, code, label });
  }
  countries.sort((a, b) => a.name.localeCompare(b.name));

  const billingClasses = classRows
    .map((r) => String(r.billingClass ?? '').trim().toLowerCase())
    .filter(Boolean)
    .sort();

  return { users, countries, billingClasses };
};

/* ───────────────────────────── Template ───────────────────────────── */

const styleHeaderRow = (sheet) => {
  COLUMNS.forEach((c, i) => {
    const cell = sheet.getCell(1, i + 1);
    cell.value = c.required ? `${c.header} *` : c.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c.required ? 'FF2B6CB0' : 'FF718096' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    sheet.getColumn(i + 1).width = c.width || 22;
  });
  sheet.getRow(1).height = 28;
};

const buildSampleRows = (lookups) => {
  const now = new Date();
  const start = fmtDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  const owner = lookups.users[0]?.label || '';
  const billingClass = lookups.billingClasses[0] || '';
  const country =
    lookups.countries.find((c) => c.code === '91')?.label || lookups.countries[0]?.label || '';

  return [
    {
      accountRole: 'customer', billingType: 'prepaid', accountName: 'Sample Telecom LLC',
      contactPerson: 'John Doe', contactPersonEmail: 'john.doe@sampletelecom.example',
      contactPersonPhone: '12025550112', accountOwner: owner,
      email: 'accounts@sampletelecom.example', ratesEmails: 'rates@sampletelecom.example',
      billingEmails: 'billing@sampletelecom.example', nocEmails: 'noc@sampletelecom.example',
      disputeEmails: 'disputes@sampletelecom.example', soaEmail: 'soa@sampletelecom.example',
      accountStatus: 'active', country, address: '100 Main Street, New Delhi', billingClass,
      billingStartDate: start, billingCycle: 'monthly', authType: 'ip',
      authValues: '203.0.113.10, 203.0.113.11', customerTrunks: 'NCLI:1010, CLI:2010, CC:4010',
    },
    {
      accountRole: 'vendor', billingType: 'postpaid', accountName: 'Sample Routes Ltd',
      contactPerson: 'Alice Smith', contactPersonEmail: 'alice.smith@sampleroutes.example',
      contactPersonPhone: '442070001112', accountOwner: owner,
      email: 'ops@sampleroutes.example', ratesEmails: 'rates@sampleroutes.example',
      billingEmails: 'billing@sampleroutes.example, finance@sampleroutes.example',
      accountStatus: 'active', country, address: '22 Fleet Street, London', billingClass,
      billingStartDate: start, billingCycle: 'weekly', authType: 'ip',
      authValues: '198.51.100.20', vendorTrunks: 'OUT1:5010, OUT2:5020',
    },
    {
      accountRole: 'both', billingType: 'postpaid', accountName: 'Sample Carrier Inc',
      accountOwner: owner, email: 'finance@samplecarrier.example',
      ratesEmails: 'rates@samplecarrier.example', country, billingClass,
      billingStartDate: start, billingCycle: 'biweekly', authValues: '192.0.2.50',
    },
  ];
};

const buildTemplate = async () => {
  const lookups = await loadLookups();

  const lists = {
    accountRole: ENUMS.accountRole,
    billingType: ENUMS.billingType,
    accountStatus: ENUMS.accountStatus,
    billingCycle: ENUMS.billingCycle,
    authType: ENUMS.authType,
    accountOwner: lookups.users.map((u) => u.label),
    country: lookups.countries.map((c) => c.label),
    billingClass: lookups.billingClasses,
  };

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Billing';
  const ws = wb.addWorksheet(SHEET_NAME, { views: [{ state: 'frozen', ySplit: 1 }] });
  const sample = wb.addWorksheet('Sample Data', { views: [{ state: 'frozen', ySplit: 1 }] });
  const info = wb.addWorksheet('Instructions');
  const listSheet = wb.addWorksheet('Lists', { state: 'veryHidden' });

  // Hidden sheet mein dropdown values; validations isi range ko refer karti hain
  const listRef = {};
  Object.entries(lists).forEach(([key, values], i) => {
    const column = listSheet.getColumn(i + 1);
    listSheet.getCell(1, i + 1).value = key;
    values.forEach((v, j) => {
      listSheet.getCell(j + 2, i + 1).value = v;
    });
    if (values.length) {
      listRef[key] = `Lists!$${column.letter}$2:$${column.letter}$${values.length + 1}`;
    }
  });

  // Accounts sheet
  styleHeaderRow(ws);
  for (let r = 2; r <= TEMPLATE_ROWS + 1; r += 1) {
    COLUMNS.forEach((c, i) => {
      const cell = ws.getCell(r, i + 1);

      if (c.type === 'date') {
        cell.numFmt = 'yyyy-mm-dd';
        cell.dataValidation = {
          type: 'date',
          operator: 'greaterThan',
          allowBlank: true,
          formulae: [new Date(Date.UTC(2000, 0, 1))],
          showErrorMessage: true,
          errorTitle: 'Invalid date',
          error: 'Enter a valid date (YYYY-MM-DD)',
        };
      } else if (c.type === 'text') {
        cell.numFmt = '@'; // phone / IP / trunks number ya date na ban jayein
      }
       else if (c.type === 'number') {
          cell.numFmt = '#,##0.00';
          cell.dataValidation = {
            type: 'decimal',
            operator: 'between',
            allowBlank: true,
            formulae: [-1000000000, 1000000000],
            showErrorMessage: true,
            errorTitle: 'Invalid amount',
            error: 'Enter a number',
          };
        }

      if (c.list && listRef[c.key]) {
        cell.dataValidation = {
          type: 'list',
          allowBlank: !c.required,
          formulae: [listRef[c.key]],
          showErrorMessage: true,
          errorStyle: 'stop',
          errorTitle: 'Invalid value',
          error: 'Please pick a value from the dropdown',
        };
      }
    });
  }

  // Sample Data sheet (upload mein ignore hoti hai)
  styleHeaderRow(sample);
  buildSampleRows(lookups).forEach((row, r) => {
    COLUMNS.forEach((c, i) => {
      const v = row[c.key];
      if (v === undefined || v === '') return;
      const cell = sample.getCell(r + 2, i + 1);
      if (c.type === 'date') {
        cell.value = toUtcDate(v);
        cell.numFmt = 'yyyy-mm-dd';
      } else {
        cell.value = v;
        if (c.type === 'text') cell.numFmt = '@';
      }
    });
  });
  const sampleNote = sample.getCell(6, 1);
  sampleNote.value =
    "SAMPLE ONLY - this sheet is ignored on upload. Copy the rows to the 'Accounts' sheet and replace the values.";
  sampleNote.font = { bold: true, color: { argb: 'FFC53030' } };

  // Instructions
  info.columns = [{ width: 26 }, { width: 12 }, { width: 100 }];
  info.addRow(['Bulk Account Upload - Instructions']).font = { bold: true, size: 14 };
  info.addRow([]);
  [
    'Fill the "Accounts" sheet, one account per row. See "Sample Data" for examples. Do not rename the header cells.',
    'Columns marked * are required. Use the dropdown wherever a cell has one.',
    'Account ID, Customer Code and Vendor Code are generated automatically.',
    `Maximum ${MAX_ROWS} accounts per upload.`,
  ].forEach((t) => info.addRow([t]));
  info.addRow([]);
  info.addRow(['Column', 'Required', 'Notes']).font = { bold: true };
  COLUMNS.forEach((c) => info.addRow([c.header, c.required ? 'Yes' : 'No', c.note || '']));

  return wb.xlsx.writeBuffer();
};

/* ───────────────────────────── Parsing ───────────────────────────── */

const cellToString = (value) => {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((t) => t.text).join('').trim();
    if (value.text !== undefined) return cellToString(value.text); // emails auto-hyperlink ho jaati hain
    if (value.result !== undefined) return cellToString(value.result); // formula
    return '';
  }
  return String(value).trim();
};

const parseWorkbook = async (buffer) => {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch (_err) {
    throw new Error('Could not read the file. Upload the .xlsx template downloaded from the system.');
  }

  const ws = wb.getWorksheet(SHEET_NAME) || wb.worksheets[0];
  if (!ws) throw new Error('Sheet "Accounts" not found');

  const indexToKey = {};
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const key = HEADER_LOOKUP[normKey(cellToString(cell.value))];
    if (key) indexToKey[colNumber] = key;
  });

  const present = new Set(Object.values(indexToKey));
  const missing = COLUMNS.filter((c) => c.required && !present.has(c.key)).map((c) => c.header);
  if (missing.length > 0) {
    throw new Error(`Missing columns: ${missing.join(', ')}. Please download a fresh template.`);
  }

  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw = {};
    let hasData = false;
    Object.entries(indexToKey).forEach(([idx, key]) => {
      const v = cellToString(row.getCell(Number(idx)).value);
      if (v) hasData = true;
      raw[key] = v;
    });
    if (hasData) rows.push({ rowNumber, raw });
  });

  return rows;
};

/* ───────────────────── Row -> account payload ───────────────────── */

const splitList = (value) =>
  String(value || '')
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

const buildAccountPayloads = (rows, lookups) => {
  const ownerByEmail = new Map(lookups.users.map((u) => [String(u.email).toLowerCase(), u.id]));
  const validCodes = new Set(lookups.countries.map((c) => c.code));
  const accounts = [];
  const errors = [];

  for (const { rowNumber, raw } of rows) {
    const problems = [];
    const get = (k) => raw[k] || '';

    COLUMNS.forEach((c) => {
      if (c.required && !get(c.key)) problems.push(`${c.header} is required`);
    });

    const oneOf = (key, label, allowed, fallback = '') => {
      const v = get(key).toLowerCase();
      if (!v) return fallback;
      if (!allowed.includes(v)) {
        problems.push(`${label} "${get(key)}" is invalid (allowed: ${allowed.join(', ')})`);
        return '';
      }
      return v;
    };

    const asDate = (key, label) => {
      const v = get(key);
      if (!v) return '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
        problems.push(`${label} must be a valid date (YYYY-MM-DD)`);
        return '';
      }
      return v;
    };

    const emailList = (key, label) => {
      const list = splitList(get(key));
      list.forEach((e) => {
        if (!EMAIL_RE.test(e)) problems.push(`${label}: "${e}" is not a valid email`);
      });
      return list;
    };

    const singleEmail = (key, label) => {
      const v = get(key);
      if (v && !EMAIL_RE.test(v)) problems.push(`${label} "${v}" is not a valid email`);
      return v;
    };

    const trunkList = (key, label) =>
      splitList(get(key)).map((item) => {
        const [name, ...rest] = item.split(':');
        const prefix = rest.join(':').trim();
        if (!prefix) return { name: item.trim(), prefix: item.trim() }; // bare prefix
        if (!name.trim()) problems.push(`${label}: "${item}" must be NAME:PREFIX`);
        return { name: name.trim(), prefix };
      });

    const balanceRaw = get('openingBalance');
      let openingBalance = null;
      if (balanceRaw) {
        const n = Number(balanceRaw.replace(/[,\s$]/g, ''));
        if (Number.isFinite(n)) openingBalance = +n.toFixed(4);
        else problems.push(`Opening Balance "${balanceRaw}" is not a valid number`);
      }

    const role = oneOf('accountRole', 'Account Role', ENUMS.accountRole);
    const billingType = oneOf('billingType', 'Billing Type', ENUMS.billingType);
    const billingCycle = oneOf('billingCycle', 'Billing Cycle', ENUMS.billingCycle);
    const accountStatus = oneOf('accountStatus', 'Account Status', ENUMS.accountStatus, 'active');
    const authType = oneOf('authType', 'Auth Type', ENUMS.authType, 'ip');
    const authValues = splitList(get('authValues'));

    const email = singleEmail('email', 'Account Email');
    const contactPersonEmail = singleEmail('contactPersonEmail', 'Contact Person Email');
    const ratesEmails = emailList('ratesEmails', 'Rates Emails');
    const billingEmails = emailList('billingEmails', 'Billing Emails');
    const nocEmails = emailList('nocEmails', 'NOC Emails');
    const disputeEmails = emailList('disputeEmails', 'Dispute Emails');
    const soaEmail = singleEmail('soaEmail', 'SOA Email') || ratesEmails[0] || '';
    const orRates = (list) => (list.length > 0 ? list : ratesEmails); // form ka "Same as Rates Emails"

    const billingStartDate = asDate('billingStartDate', 'Billing Start Date');
    let lastbillingdate = asDate('lastBillingDate', 'Last Billing Date');
    if (!lastbillingdate && billingStartDate && billingCycle) {
      lastbillingdate = getInitialLastBillingDate(billingCycle, billingStartDate);
    }

    // Country: "Hong Kong (852)" -> 852
    const countryRaw = get('country');
    const countryCode = (countryRaw.match(/\(([^)]+)\)\s*$/)?.[1] || countryRaw).replace(/^\+/, '').trim();
    if (countryRaw && validCodes.size > 0 && !validCodes.has(countryCode)) {
      problems.push(`Country "${countryRaw}" not found. Pick from the dropdown`);
    }

    // Owner: "Sheetal Sharma <email>" -> user id
    let accountOwner = null;
    const ownerRaw = get('accountOwner');
    if (ownerRaw) {
      const ownerEmail = (ownerRaw.match(/<([^>]+)>/)?.[1] || ownerRaw).trim().toLowerCase();
      accountOwner = ownerByEmail.get(ownerEmail) ?? null;
      if (!accountOwner) problems.push(`Account Owner "${ownerRaw}" not found. Pick from the dropdown`);
    }

    const customerTrunks = trunkList('customerTrunks', 'Customer Trunks');
    const vendorTrunks = trunkList('vendorTrunks', 'Vendor Trunks');

    if (problems.length > 0) {
      errors.push({ row: rowNumber, name: get('accountName') || null, error: problems.join('; ') });
      continue;
    }

    const isCustomer = role === 'customer' || role === 'both';
    const isVendor = role === 'vendor' || role === 'both';

    const data = {
      accountRole: role,
      accountStatus,
      active: accountStatus === 'active',
      accountName: get('accountName'),
      accountOwner,
      contactPerson: get('contactPerson'),
      contactPersonEmail,
      contactPersonPhone: get('contactPersonPhone'),
      phone: get('contactPersonPhone'),
      email,
      ratesEmails,
      billingEmails: orRates(billingEmails),
      nocEmails: orRates(nocEmails),
      disputeEmails: orRates(disputeEmails),
      soaEmail,
      country: countryCode,
      countryCode,
      // Address ek hi column; city/state/postalCode NOT NULL hain isliye '' (form bhi '' bhejta hai)
      addressLine1: get('address'),
      addressLine2: '',
      addressLine3: '',
      city: '',
      state: '',
      postalCode: '',
      billingClass: get('billingClass').toLowerCase(),
      billingType,
      billingCycle,
      billingStartDate,
      lastbillingdate,
      originalCreditLimit: billingType === 'postpaid' ? DEFAULT_POSTPAID_CREDIT_LIMIT : 0,
      sendInvoiceEmail: true,
      lateFeeEnabled: true,
      ...(openingBalance !== null ? { balance: openingBalance } : {}),
    };

    if (isCustomer) {
      data.customerauthenticationType = authType;
      data.customerauthenticationValue = authValues;
      data.customerTrunks = customerTrunks;
    }
    if (isVendor) {
      data.vendorauthenticationType = authType;
      data.vendorauthenticationValue = authValues;
      data.vendorTrunks = vendorTrunks;
    }

    accounts.push({ row: rowNumber, data });
  }

  return { accounts, errors };
};

module.exports = {
  MAX_ROWS,
  loadLookups,
  buildTemplate,
  parseWorkbook,
  buildAccountPayloads,
};