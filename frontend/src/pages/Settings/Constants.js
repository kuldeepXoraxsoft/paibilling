import {
  FiBell,
  FiDatabase,
  FiFileText,
  FiSettings,
  FiGlobe,
  FiMail,
  FiMapPin,
} from "react-icons/fi";

// ─── Default settings shape ──────────────────────────────────────────────────

export const DEFAULT_SETTINGS = {
  systemName: "CDR Billing System",
  currency: "USD",
  timezone: "UTC",
  exposureStartAt: null, // epoch ms (UTC); locked once set, changed only via its own endpoint
  dataRetentionDays: 60,
  dataRetentionMinDays: 60,
  dataRetentionMaxDays: 180,
  notificationPollingSeconds: 10,
  lastProcessedCdrFilename: "",
  lastProcessedCdrTimestampUtc: "",
  emailNotifications: true,
  notifyInvoiceGenerated: true,
  notifyPaymentDue: true,
  notifyDisputes: true,
  notifyErrors: true,
  notifyPaymentReceived: true,
  notificationEmail: "",
  syncEmailProfiles: false,
  billingSmtpEmail: "",
  billingSmtpPassword: "",
  billingSmtpHost: "",
  billingSmtpPort: "",
  billingSmtpSecure: false,
  billingSmtpCertificateCheck: false,
  reportsSmtpEmail: "",
  reportsSmtpPassword: "",
  reportsSmtpHost: "",
  reportsSmtpPort: "",
  reportsSmtpSecure: false,
  reportsSmtpCertificateCheck: false,
  ratesSmtpEmail: "",
  ratesSmtpPassword: "",
  ratesSmtpHost: "",
  ratesSmtpPort: "",
  ratesSmtpSecure: false,
  ratesSmtpCertificateCheck: false,
  managementSmtpEmail: "",
  managementSmtpPassword: "",
  managementSmtpHost: "",
  managementSmtpPort: "",
  managementSmtpSecure: false,
  managementSmtpCertificateCheck: false,
};

export const SETTINGS_KEYS = Object.keys(DEFAULT_SETTINGS);
export const POLLING_MIN = 5;
export const POLLING_MAX = 3600;

// ─── Shared design tokens (applied via sx / style props) ─────────────────────

export const CARD_PROPS = {
  bg: "white",
  borderWidth: "0.5px",
  borderColor: "gray.200",
  borderRadius: "10px",
  boxShadow: "none",
};

export const SECTION_LABEL = {
  fontSize: "14px",
  fontWeight: "500",
  textTransform: "uppercase",
  color: "gray.600",
};

export const INPUT_PROPS = {
  borderWidth: "0.5px",
  borderColor: "gray.200",
  bg: "gray.100",
  fontSize: "13px",
  height: "34px",
  borderRadius: "8px",
  _hover: { borderColor: "gray.300" },
  _focus: { borderColor: "gray.400", boxShadow: "none" },
};

export const FORM_LABEL_PROPS = {
  fontSize: "12px",
  fontWeight: "500",
  color: "gray.600",
  mb: 1,
};

// ─── Email profiles ───────────────────────────────────────────────────────────

export const EMAIL_PROFILE_CARDS = [
  {
    key: "billing",
    title: "Billing Mail",
    description:
      "Used for invoice delivery, disputes and payment confirmations.",
  },
  {
    key: "reports",
    title: "Reports Mail",
    description: "Used for statements of account and report emails.",
  },
  {
    key: "rates",
    title: "Rates Mail",
    description: "Reserved for rate-related notifications and exports.",
  },
  {
    key: "management",
    title: "Management Mail",
    description: "Used for system notifications, and admin mail.",
  },
];

export const EMAIL_PROFILE_KEYS = EMAIL_PROFILE_CARDS.map(
  (profile) => profile.key,
);

// ─── Tab navigation (fallback before sections load) ──────────────────────────

export const DEFAULT_TABS = [
  { id: "general", label: "General", icon: FiSettings },
  { id: "retention", label: "Data Retention", icon: FiDatabase },
  { id: "billing", label: "Billing Settings", icon: FiFileText },
  { id: "codes", label: "Country", icon: FiGlobe },
  { id: "areaprefix", label: "AreaPrefixes", icon: FiMapPin },
  { id: "notifs", label: "Notifications", icon: FiBell },
  { id: "email", label: "System Emails", icon: FiMail },
  { id: "template", label: "Email Template", icon: FiFileText },
];