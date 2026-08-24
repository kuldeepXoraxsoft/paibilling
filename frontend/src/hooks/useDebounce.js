import { useState, useEffect } from "react";
import { fetchCountryCodes } from "../utils/api";

const DEBOUNCE_MS = 500;
const COUNTRY_FETCH_LIMIT = 50;

/**
 * Returns a debounced version of `value`. The timer resets every time
 * the raw value changes.
 */
export function useDebounced(value, delay = DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}

/**
 * Debounced, race-condition-safe country search against fetchCountryCodes.
 *
 * @param {string} searchTerm - what the user has typed so far
 * @param {boolean} isActive  - gate the fetch (e.g. only search while a
 *   modal is open). Defaults to true for callers that are always active
 *   (like a page-level filter bar).
 * @returns {{ options: Array<{country_name, code, ...}>, loading: boolean }}
 */
export function useCountrySearch(searchTerm, isActive = true) {
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const debouncedTerm = useDebounced(searchTerm, DEBOUNCE_MS);

  useEffect(() => {
    if (!isActive || !debouncedTerm.trim()) {
      setOptions([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchCountryCodes({
      search: debouncedTerm.trim(),
      limit: COUNTRY_FETCH_LIMIT,
    })
      .then((response) => {
        if (cancelled) return;
        setOptions(
          Array.isArray(response?.countryCodes) ? response.countryCodes : [],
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
  }, [debouncedTerm, isActive]);

  useEffect(() => {
    if (!isActive) {
      setOptions([]);
      setLoading(false);
    }
  }, [isActive]);

  return { options, loading };
}