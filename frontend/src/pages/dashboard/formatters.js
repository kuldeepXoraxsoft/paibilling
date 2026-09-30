export const formatNumber = (value, maxFractionDigits = 0) =>
  (Number(value) || 0).toLocaleString(undefined, {
    maximumFractionDigits: maxFractionDigits,
  });

export const formatMoney = (value, minDigits = 2, maxDigits = 4) => {
  const n = Number(value) || 0;
  const body = Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: minDigits,
    maximumFractionDigits: maxDigits,
  });
  return `${n < 0 ? "-" : ""}$${body}`;
};

export const formatPercent = (value, digits = 1) =>
  `${(Number(value) || 0).toFixed(digits)}%`;

export const formatDuration = (minutes) => {
  const total = Number(minutes) || 0;
  if (!total) return "0m";
  const hours = Math.floor(total / 60);
  const mins = Math.floor(total % 60);
  return hours > 0 ? `${formatNumber(hours)}h ${mins}m` : `${mins}m`;
};

export const formatACD = (decimalMinutes) => {
  const value = Number(decimalMinutes) || 0;
  if (!value) return "0:00";
  const totalSeconds = Math.floor(value * 60);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

// Honest moving average of the real values (no artificial offset)
export const withMovingAverage = (data = [], windowSize = 3) =>
  data.map((item, index, all) => {
    const slice = all.slice(Math.max(0, index - windowSize + 1), index + 1);
    const avg =
      slice.reduce((sum, x) => sum + (Number(x.calls) || 0), 0) / slice.length;
    return { ...item, average: Number(avg.toFixed(1)) };
  });

export const parseFilenameUtc = (filename = "") => {
  const match = String(filename).match(
    /^cdr_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})\.csv$/i,
  );
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const date = new Date(
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    ),
  );
  return Number.isNaN(date.getTime()) ? null : date;
};

export const toUtcHHMM = (dateObj) => {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime()))
    return "--:--";
  const hh = String(dateObj.getUTCHours()).padStart(2, "0");
  const mm = String(dateObj.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
};