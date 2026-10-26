import { useEffect, useState } from "react";

/**
 * Ticking Date. Use it ONLY inside a small leaf component (e.g. <UtcClock />),
 * otherwise the whole parent re-renders every tick.
 */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return now;
}
