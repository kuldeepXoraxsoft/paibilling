import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { fetchNotifications, getGlobalSettings } from '../utils/api';

const NotificationsContext = createContext(null);

export const NotificationsProvider = ({ children }) => {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pollSeconds, setPollSeconds] = useState(10);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  const load = useCallback(
  async (pageNo = 1, silent = false) => {
    if (!silent) setLoading(true);

    try {
      const data = await fetchNotifications({
        page: pageNo,
        limit: 10,
      });

      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount || 0));
      setPagination(data.pagination);
      setPage(pageNo);
    } catch (e) {
      console.error("Notifications load failed", e);
    } finally {
      if (!silent) setLoading(false);
    }
  },
  []
);

  const refresh = useCallback(() => load(page, true), [load, page]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const settings = await getGlobalSettings();
        if (!mounted) return;
        setPollSeconds(Number(settings.notificationPollingSeconds) || 10);
      } catch (e) {
        // ignore
      }
    })();
    return () => { mounted = false; };
  }, []);

 useEffect(() => {
  const interval = setInterval(() => {
    load(page, true);
  }, Math.max(5, Math.min(3600, Number(pollSeconds || 10))) * 1000);

  const onRefresh = () => refresh();

  const onSettings = (e) => {
    const next = Number(e?.detail?.notificationPollingSeconds) || pollSeconds;
    setPollSeconds(next);
  };

  window.addEventListener(
    "notifications-refresh-requested",
    onRefresh
  );
  window.addEventListener("settings-updated", onSettings);

  return () => {
    clearInterval(interval);
    window.removeEventListener(
      "notifications-refresh-requested",
      onRefresh
    );
    window.removeEventListener("settings-updated", onSettings);
  };
}, [page, load, refresh, pollSeconds]);

  useEffect(() => {
  load(page);
}, [page, load]);

  const value = useMemo(() => ({
  notifications,
  unreadCount,
  loading,
  refresh,
  page,
  setPage,
  pagination,
}), [
  notifications,
  unreadCount,
  loading,
  refresh,
  page,
  pagination,
]);
  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationsProvider');
  return ctx;
};

export default NotificationsContext;
