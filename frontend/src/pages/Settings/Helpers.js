import {
  FiBell,
  FiMail,
  FiPhone,
  FiMapPin,
  FiFileText,
  FiServer,
  FiSettings,
  FiDatabase,
  FiUpload,
} from "react-icons/fi";
import { SETTINGS_KEYS } from "./Constants";
import { resolveAssetUrl } from "../../utils/api/branding";

// ─── Settings shape helpers ───────────────────────────────────────────────────

export const normalizeSettingsShape = (raw = {}) => {
  const source = raw && typeof raw === "object" ? raw : {};
  const mapped = {
    ...source,
    dataRetentionDays: source.dataRetentionDays ?? source.dataretentiondays,
    notificationPollingSeconds:
      source.notificationPollingSeconds ?? source.notificationpollingseconds,
  };
  return SETTINGS_KEYS.reduce((acc, key) => {
    if (mapped[key] !== undefined) acc[key] = mapped[key];
    return acc;
  }, {});
};

export const validateNumericInput = (rawValue, label, min, max) => {
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed))
    return { valid: false, value: null, message: `${label} must be a number.` };
  if (parsed < min || parsed > max)
    return {
      valid: false,
      value: null,
      message: `${label} must be between ${min} and ${max}.`,
    };
  return { valid: true, value: parsed, message: "" };
};

// ─── Email profile helpers ────────────────────────────────────────────────────

export const getProfileSnapshot = (settings, profileKey) => {
  const baseKey = `${profileKey}Smtp`;
  return {
    email: settings[`${baseKey}Email`] || "",
    password: settings[`${baseKey}Password`] || "",
    host: settings[`${baseKey}Host`] || "",
    port: settings[`${baseKey}Port`] || "",
    secure: Boolean(settings[`${baseKey}Secure`]),
    certificateCheck: Boolean(settings[`${baseKey}CertificateCheck`]),
  };
};

export const applyProfileSnapshot = (updateSetting, profileKey, snapshot) => {
  const baseKey = `${profileKey}Smtp`;
  updateSetting(`${baseKey}Email`, snapshot.email);
  updateSetting(`${baseKey}Password`, snapshot.password);
  updateSetting(`${baseKey}Host`, snapshot.host);
  updateSetting(`${baseKey}Port`, snapshot.port);
  updateSetting(`${baseKey}Secure`, Boolean(snapshot.secure));
  updateSetting(
    `${baseKey}CertificateCheck`,
    Boolean(snapshot.certificateCheck),
  );
};

// ─── Billing profile helpers ──────────────────────────────────────────────────

export const normalizeBillingProfile = (raw = {}) => {
  const source = raw && typeof raw === "object" ? raw : {};
  const paymentInfo =
    source.paymentInfo && typeof source.paymentInfo === "object"
      ? source.paymentInfo
      : {};

  return {
    tag: String(source.tag || "").trim().toLowerCase(),
    displayName: String(source.displayName || "").trim(),
    companyName: String(source.companyName || "").trim(),
    email: String(source.email || "").trim(),
    phone: String(source.phone || "").trim(),
    footerText: String(source.footerText || "").trim(),
    logoUrl: resolveAssetUrl(String(source.logoUrl || "").trim()), // read-only, set via logo upload
    addressLines: Array.isArray(source.addressLines)
      ? source.addressLines.map((line) => String(line || "").trim()).filter(Boolean)
      : [],
    paymentInfo: {
      beneficiaryName: String(paymentInfo.beneficiaryName || "").trim(),
      bankName: String(paymentInfo.bankName || "").trim(),
      swiftCode: String(paymentInfo.swiftCode || "").trim(),
      accountNo: String(paymentInfo.accountNo || "").trim(),
      iban: String(paymentInfo.iban || "").trim(),
      bankAddress: String(paymentInfo.bankAddress || "").trim(),
      accountCurrency: String(paymentInfo.accountCurrency || "").trim(),
    },
  };
};

// ─── Tab navigation helper ─────────────────────────────────────────────────────

export const buildTabsFromSections = (sections) => {
  if (!sections) return null; // caller falls back to DEFAULT_TABS
  const tabs = [];
  if (sections.generalSettings)
    tabs.push({ id: "general", label: "General", icon: FiSettings });
  if (sections.dataFetchSettings)
    tabs.push({ id: "retention", label: "Data Retention", icon: FiDatabase });
  tabs.push({ id: "billing", label: "Billing Settings", icon: FiServer });
  tabs.push({ id: "codes", label: "Country Codes", icon: FiUpload });
  tabs.push({ id: "areaprefix", label: "Area Prefixes", icon: FiMapPin });
  tabs.push({ id: "trunks", label: "Trunks", icon: FiPhone }); // always available, same as billing/codes
  if (sections.notificationSettings)
    tabs.push({ id: "notifs", label: "Notifications", icon: FiBell });
  if (sections.emailSettings)
    tabs.push({ id: "email", label: "System Emails", icon: FiMail });
  tabs.push({ id: "template", label: "Email Template", icon: FiFileText });
  return tabs;
};