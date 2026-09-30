import { pad2 } from "./constants";

// ─── Formatters ──────────────────────────────────────────────────────────────

export const formatCurrency = (value, fractionDigits = 4) => {
  const parsed = parseFloat(value);
  if (value === undefined || value === null || isNaN(parsed)) return "$0.00";
  return new Intl.NumberFormat("en-US", {
    style:                 "currency",
    currency:              "USD",
    minimumFractionDigits: 4,
    maximumFractionDigits: fractionDigits,
  }).format(parsed);
};

export const formatCurrencyRate = (value) => formatCurrency(value, 4);

export const formatNumber = (value) => {
  const parsed = parseFloat(value);
  if (value === undefined || value === null || isNaN(parsed)) return "0";
  return new Intl.NumberFormat("en-US").format(parsed);
};

export const formatPercentage = (value, decimals = 3) => {
  const parsed = parseFloat(value);
  if (value === undefined || value === null || isNaN(parsed)) return "0.000%";
  return `${parsed.toFixed(decimals)}%`;
};

export const formatDuration = (minutes) =>
  !minutes ? "0 min" : `${Number(minutes).toFixed(3)}`;

export const formatDateAsYmd = (date) =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export const getMinimumStartDate = (endDate) => {
  const minDate = new Date(endDate);
  minDate.setHours(0, 0, 0, 0);
  minDate.setMonth(minDate.getMonth() - 2);
  return minDate;
};

export const utcSelectionToBackendPayload = (date, hour, minute) => {
  if (!date) return { date: null, hour: 0, minute: 0 };
  return { date: formatDateAsYmd(date), hour, minute };
};

export const formatTimetominutes = (seconds) => {
  if (!seconds || seconds === 0) return "0 ";
  const minutes = seconds / 60;
  return `${Number(minutes).toFixed(3)} `;
};