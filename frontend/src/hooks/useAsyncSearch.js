import { useEffect, useRef, useState } from "react";
import { useDebounce } from "./useDebounce";

/**
 * Debounced, race-safe async search.
 *
 * @param {(term: string) => Promise<Array>} loadOptions  API call -> array of options
 * @param {string} query        raw text typed by the user
 * @param {object} opts
 *   enabled   gate the fetch (e.g. only while a dropdown / modal is open)
 *   minChars  do not call the API below this length (0 = load default list on open)
 *   delay     debounce in ms
 * @returns {{ options: Array, loading: boolean, error: any }}
 */
export function useAsyncSearch(
  loadOptions,
  query,
  { enabled = true, minChars = 0, delay = 400 } = {},
) {
  const debounced = useDebounce(query, delay);
  const term = String(debounced ?? "").trim();
  const loaderRef = useRef(loadOptions);
  loaderRef.current = loadOptions;

  const [state, setState] = useState({ options: [], loading: false, error: null });

  useEffect(() => {
    if (!enabled || term.length < minChars) {
      setState((s) =>
        s.options.length || s.loading || s.error
          ? { options: [], loading: false, error: null }
          : s,
      );
      return undefined;
    }

    let cancelled = false; // a newer term or unmount invalidates this response
    setState((s) => ({ ...s, loading: true, error: null }));

    Promise.resolve(loaderRef.current(term))
      .then((res) => {
        if (!cancelled) {
          setState({ options: Array.isArray(res) ? res : [], loading: false, error: null });
        }
      })
      .catch((error) => {
        if (!cancelled) setState({ options: [], loading: false, error });
      });

    return () => {
      cancelled = true;
    };
  }, [term, enabled, minChars]);

  // Still waiting for the debounce timer = "loading" from the user's point of view.
  const typed = String(query ?? "").trim();
  const pending = enabled && typed !== term && typed.length >= minChars;

  return { options: state.options, loading: state.loading || pending, error: state.error };
}
