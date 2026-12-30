import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { useAuth } from './AuthContext';
import type { MemberNotification } from '../types/domain';

interface NotificationContextValue {
  notifications: MemberNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  markRead: (notificationId: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  dismiss: (notificationId: string) => Promise<void>;
  clearRead: () => Promise<number>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const POLL_INTERVAL_MS = 60_000;

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<MemberNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
      return;
    }
    const seq = ++requestSeq.current;
    if (!options?.silent) setLoading(true);
    try {
      const res = await apiClient.listMyNotifications(undefined, { limit: 50 });
      if (seq !== requestSeq.current) return;
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
      setError(null);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load notifications');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
      setLoading(false);
      return;
    }
    refresh();
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refresh({ silent: true });
      }
    }, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, refresh]);

  const markRead = useCallback(async (notificationId: string) => {
    const target = notifications.find((item) => item.id === notificationId);
    if (!target || target.read) return;
    setNotifications((prev) => prev.map((item) => (item.id === notificationId ? { ...item, read: true } : item)));
    setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await apiClient.markNotificationRead(notificationId);
    } catch (err) {
      setNotifications((prev) => prev.map((item) => (item.id === notificationId ? { ...item, read: false } : item)));
      setUnreadCount((count) => count + 1);
      throw err;
    }
  }, [notifications]);

  const markAllRead = useCallback(async () => {
    if (unreadCount === 0) return;
    const previous = notifications;
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    setUnreadCount(0);
    try {
      await apiClient.markAllNotificationsRead();
    } catch (err) {
      setNotifications(previous);
      setUnreadCount(previous.filter((item) => !item.read).length);
      throw err;
    }
  }, [notifications, unreadCount]);

  const dismiss = useCallback(async (notificationId: string) => {
    const target = notifications.find((item) => item.id === notificationId);
    setNotifications((prev) => prev.filter((item) => item.id !== notificationId));
    if (target && !target.read) setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await apiClient.deleteNotification(notificationId);
    } catch (err) {
      refresh({ silent: true });
      throw err;
    }
  }, [notifications, refresh]);

  const clearRead = useCallback(async () => {
    const readIds = notifications.filter((item) => item.read).map((item) => item.id);
    if (readIds.length === 0) return 0;
    try {
      for (const id of readIds) {
        await apiClient.deleteNotification(id);
      }
      setNotifications((prev) => prev.filter((item) => !item.read));
      return readIds.length;
    } catch (err) {
      // Some deletes may have succeeded. Reload the authoritative list.
      await refresh({ silent: true });
      throw err;
    }
  }, [notifications, refresh]);

  return (
    <NotificationContext.Provider
      value={{ notifications, unreadCount, loading, error, refresh, markRead, markAllRead, dismiss, clearRead }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}
