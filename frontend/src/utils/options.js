// Convert API rows into the { value, label } shape used by SearchSelect / SelectInput.
// toOptions(accounts, "id", (a) => `${a.accountName} (${a.accountRole})`)
export const toOptions = (list, valueKey = "id", labelKey = "name") =>
  (Array.isArray(list) ? list : []).map((item) => ({
    value: item?.[valueKey],
    label:
      typeof labelKey === "function"
        ? labelKey(item)
        : String(item?.[labelKey] ?? ""),
    raw: item, // original row, handy inside onChange
  }));
