// ─── Static constants used across the Reports page ─────────────────────────

export const REPORT_TYPES = [
  { value: "0", label: "Hourly Reports" },
  { value: "1", label: "Margin Reports" },
  { value: "2", label: "Negative Margin" },
  { value: "3", label: "Customer - Vendor Traffic" },
  { value: "4", label: "Customer Traffic" },
  { value: "5", label: "Vendor Traffic" },
  { value: "6", label: "Missing Gateways" },
];

export const REPORT_TITLES = {
  0: "Hourly Report",
  1: "Margin Report",
  2: "Negative Margin Report",
  3: "Customer - Vendor Traffic Report",
  4: "Customer Traffic Report",
  5: "Vendor Traffic Report",
  6: "Missing Gateways Report",
};

export const REPORT_TYPE_MAP = {
  0: "hourly-report",
  1: "margin-report",
  2: "negative-margin-report",
  3: "customer-traffic",
  4: "customer-only-traffic",
  5: "vendor-traffic",
};

export const DEFAULT_TRUNK_OPTIONS = [
  { value: "all", label: "All Trunks" },
  { value: "CC", label: "CC" },
  { value: "NCLI", label: "NCLI" },
  { value: "CLI", label: "CLI" },
  { value: "ORTP/TDM", label: "ORTP/TDM" },
];

export const DEBOUNCE_MS = 500;
export const COUNTRY_FETCH_LIMIT = 50;

export const pad2 = (value) => String(value).padStart(2, "0");

export const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${pad2(hour)}:00`,
}));

export const normalizeTrunkList = (trunks) => {
  if (!trunks) return [];
  if (Array.isArray(trunks)) return trunks;
  if (typeof trunks === "string") {
    try {
      const parsed = JSON.parse(trunks);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export const getTrunkLabel = (trunk) => {
  const name = String(trunk?.name || "").trim();
  const prefix = String(trunk?.prefix || "").trim();
  if (!name) return "";
  return prefix ? `${name} (${prefix})` : name;
};