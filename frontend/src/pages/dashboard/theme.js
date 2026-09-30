// Single source of truth for dashboard colours, radius and shadow.
export const ui = {
  ink: "#12213A",
  inkSoft: "#4A5A73",
  inkMuted: "#8492A6",
  border: "#E4E9F0",
  surface: "#FFFFFF",
  surfaceAlt: "#F8FAFC",
  primary: "#0F766E",
  primaryLight: "#7CC5BD",
  primarySoft: "#E6F4F2",
  amber: "#D97706",
  positive: "#15803D",
  positiveBg: "#E7F6EC",
  negative: "#B42318",
  negativeBg: "#FEF3F2",
  negativeBgHover: "#FEE4E2",
  radius: "14px",
  shadow:
    "0 1px 2px rgba(16, 24, 40, 0.04), 0 6px 16px rgba(16, 24, 40, 0.06)",
};

// Icon tile colour pairs (fg = icon colour, bg = soft tint behind it)
export const tones = {
  teal: { fg: "#0F766E", bg: "#E6F4F2" },
  indigo: { fg: "#3B4FC4", bg: "#EAEDFC" },
  amber: { fg: "#B45309", bg: "#FEF3E2" },
  rose: { fg: "#B42318", bg: "#FEECEA" },
  slate: { fg: "#4A5A73", bg: "#EEF2F6" },
};

// Spread on any Text/Td so digits line up vertically
export const tabularNums = { sx: { fontVariantNumeric: "tabular-nums" } };

export const RANGE_OPTIONS = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "week", label: "Weekly" },
  { value: "biweekly", label: "Biweekly" },
];

export const SORT_OPTIONS = [
  { value: "cost", label: "Cost" },
  { value: "completedCalls", label: "Calls" },
  { value: "minutes", label: "Minutes" },
];

// ASR (%) health tiers
export const ASR_GOOD = 60;
export const ASR_WARN = 40;