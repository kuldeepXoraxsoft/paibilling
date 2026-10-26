import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_DELAY = 400;

/** Debounced copy of `value`; the timer restarts on every change. */
export function useDebounce(value, delay = DEFAULT_DELAY) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);

  return debounced;
}

/** Debounced function. Always calls the latest callback; cancels on unmount. */
export function useDebouncedCallback(callback, delay = DEFAULT_DELAY) {
  const cbRef = useRef(callback);
  const timerRef = useRef(null);

  useEffect(() => {
    cbRef.current = callback;
  }, [callback]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return useCallback(
    (...args) => {
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => cbRef.current?.(...args), delay);
    },
    [delay],
  );
}

// Backwards-compatible name used by the old hooks files.
export const useDebounced = useDebounce;
