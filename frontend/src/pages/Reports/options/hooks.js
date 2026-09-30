import { useEffect, useState } from "react";
import { fetchCountryCodes } from "../../../utils/api";
import { DEBOUNCE_MS, COUNTRY_FETCH_LIMIT } from "./constants";

// ─── Custom debounce hook ────────────────────────────────────────────────────
export function useDebounced(value, delay = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

// ─── Debounced server-side country search ───────────────────────────────────
export function useCountrySearch(searchTerm) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const debouncedTerm = useDebounced(searchTerm);

  useEffect(() => {
    if (!debouncedTerm.trim()) {
      setOptions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchCountryCodes({ search: debouncedTerm.trim(), limit: COUNTRY_FETCH_LIMIT })
      .then((response) => {
        if (cancelled) return;
        const rows = Array.isArray(response?.countryCodes) ? response.countryCodes : [];
        const countryMap = new Map();
        rows.forEach((row) => {
          const countryName = String(row.country_name || "").trim();
          if (!countryName) return;
          const key = countryName.toLowerCase();
          const existing = countryMap.get(key) ?? { value: countryName, label: countryName, codes: [] };
          const code = String(row.code || "").trim();
          if (code && !existing.codes.includes(code)) existing.codes.push(code);
          countryMap.set(key, existing);
        });
        setOptions(
          Array.from(countryMap.values()).sort((a, b) => a.label.localeCompare(b.label)),
        );
      })
      .catch(() => {
        if (!cancelled) setOptions([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedTerm]);

  return { options, loading };
}