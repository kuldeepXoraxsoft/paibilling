import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getBranding } from "../utils/api/branding";

const CACHE_KEY = "app:branding:v1";

export const FALLBACK_LOGO = "/Cyvora.png";
export const DEFAULT_BRANDING = { companyName: "CyvoraTech", logoUrl: "" };

const readCache = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeCache = (value) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    /* storage full / disabled: not critical */
  }
};

const BrandingContext = createContext(null);

/**
 * Mounted ONCE in AppLayout (authenticated area only).
 *
 *  - Fetches GET /branding once per page load, not per route change
 *    (AppLayout/Sidebar stay mounted; only <Outlet /> swaps).
 *  - Starts from a localStorage copy, so the sidebar paints the right
 *    name/logo instantly on reload instead of flashing the default.
 *  - Settings.jsx already dispatches "settings-updated" after a successful
 *    save; we listen to that, so the sidebar updates live with no polling.
 */
export const BrandingProvider = ({ children }) => {
  const [branding, setBranding] = useState(() => ({
    ...DEFAULT_BRANDING,
    ...(readCache() || {}),
  }));
  const inflight = useRef(null);

  const refresh = useCallback(() => {
    if (inflight.current) return inflight.current; // de-dupe concurrent calls
    inflight.current = getBranding()
      .then((next) => {
        const merged = {
          companyName: next.companyName || DEFAULT_BRANDING.companyName,
          logoUrl: next.logoUrl || "",
        };
        setBranding(merged);
        writeCache(merged);
      })
      .catch((error) => {
        // Keep showing the cached/default branding; never block the app on this.
        console.warn("Branding load failed", error);
      })
      .finally(() => {
        inflight.current = null;
      });
    return inflight.current;
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onSettingsUpdated = (event) => {
      // Name is already in the event payload: show it right away, no network wait.
      const name = String(event?.detail?.systemName || "").trim();
      if (name) setBranding((prev) => ({ ...prev, companyName: name }));
      // Logo may have changed too; one conditional GET (ETag) confirms it.
      refresh();
    };
    window.addEventListener("settings-updated", onSettingsUpdated);
    return () => window.removeEventListener("settings-updated", onSettingsUpdated);
  }, [refresh]);

  const value = useMemo(() => ({ branding, refresh }), [branding, refresh]);

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
};

export const useBranding = () => {
  const ctx = useContext(BrandingContext);
  if (!ctx) throw new Error("useBranding must be used within BrandingProvider");
  return ctx;
};

export default BrandingContext;
