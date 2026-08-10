export const formatDate = (value) => {
  if (!value) return "—";

  try {
    let date;

    // Timestamp (number or numeric string)
    if (
      typeof value === "number" ||
      (typeof value === "string" && /^\d+$/.test(value))
    ) {
      date = new Date(Number(value));
    } else {
      date = new Date(value);
    }

    if (isNaN(date.getTime())) return "Invalid Date";

    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();

    return `${day}-${month}-${year}`;
  } catch {
    return "Invalid Date";
  }
};

export const formatDateTimeLocal = (value) => {
   if (!value) return "—";
   const d = new Date(value);
   if (isNaN(d.getTime())) return "—";
   const pad = (n) => String(n).padStart(2, "0");
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());
  return `${day}-${month}-${year} ${hours}:${minutes}`;
};