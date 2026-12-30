import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  ReceiptText,
  HandCoins,
  Info,
  AlarmClock,
  CheckCheck,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import { formatRelativeDate } from '../../utils/format';
import type { MemberNotification } from '../../types/domain';

export function notificationIcon(notification: MemberNotification) {
  if (notification.type === 'settlement') return <HandCoins className="h-4 w-4" aria-hidden="true" />;
  if (notification.type === 'expense') return <ReceiptText className="h-4 w-4" aria-hidden="true" />;
  if (notification.type === 'reminder') return <AlarmClock className="h-4 w-4" aria-hidden="true" />;
  return <Info className="h-4 w-4" aria-hidden="true" />;
}

export function safeActionUrl(notification: MemberNotification): string | null {
  if (notification.actionUrl && /^\/member(\/|$)/.test(notification.actionUrl)) {
    return notification.actionUrl;
  }
  return null;
}

export function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000) {
    const hours = Math.floor(diffMs / 3_600_000);
    if (hours >= 1 && hours < 24) return `${hours}h ago`;
    const minutes = Math.max(1, Math.floor(diffMs / 60_000));
    return `${minutes}m ago`;
  }
  return formatRelativeDate(iso);
}

export const NotificationBell: React.FC = () => {
  const { notifications, unreadCount, loading, error, refresh, markRead, markAllRead, dismiss } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next) refresh({ silent: true });
  };

  const handleNotificationClick = async (notification: MemberNotification) => {
    try {
      if (!notification.read) await markRead(notification.id);
    } catch {
      // Navigation still proceeds; the notification remains unread and can be retried.
    }
    const destination = safeActionUrl(notification);
    setOpen(false);
    if (destination) navigate(destination);
  };

  const handleDismiss = async (event: React.MouseEvent, notificationId: string) => {
    event.stopPropagation();
    try {
      await dismiss(notificationId);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not dismiss notification',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllRead();
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not mark notifications as read',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <Button
        variant="ghost"
        size="icon"
        className="min-h-11 min-w-11 relative"
        onClick={handleOpen}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Notifications"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <motion.span
            key={unreadCount}
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 520, damping: 24 }}
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-on-accent text-[10px] font-semibold flex items-center justify-center tabular-nums"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </motion.span>
        )}
      </Button>

      <AnimatePresence>
      {open && (
        <motion.div
          key="notifications-popover"
          role="dialog"
          aria-label="Notifications"
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.98 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="fixed left-3 right-3 top-[calc(4.5rem+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-[380px] sm:origin-top-right max-h-[70vh] overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-popover z-50 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-outline-variant">
            <div className="flex items-center gap-2">
              <span className="text-title-sm font-title text-on-surface">Notifications</span>
              {unreadCount > 0 && (
                <span className="text-body-xs text-on-surface-variant">{unreadCount} unread</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <Button variant="ghost" size="sm" onClick={handleMarkAll} leftIcon={<CheckCheck className="h-4 w-4" />}>
                  Mark all read
                </Button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading && notifications.length === 0 && (
              <div className="p-4 space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 rounded-lg bg-surface-container animate-pulse" />
                ))}
              </div>
            )}
            {error && notifications.length === 0 && (
              <div className="p-6 text-center space-y-3">
                <p className="text-body-sm text-on-surface-variant">{error}</p>
                <Button variant="secondary" size="sm" onClick={() => refresh()} leftIcon={<RefreshCw className="h-4 w-4" />}>
                  Retry
                </Button>
              </div>
            )}
            {!loading && !error && notifications.length === 0 && (
              <div className="p-6 text-center space-y-1">
                <Bell className="h-6 w-6 mx-auto text-on-surface-variant" aria-hidden="true" />
                <p className="text-body-sm font-medium text-on-surface">You're all caught up</p>
                <p className="text-body-xs text-on-surface-variant">New notifications will appear here.</p>
              </div>
            )}
            {notifications.slice(0, 6).map((notification) => (
              <div
                key={notification.id}
                className={`group flex items-start gap-2 border-b border-outline-variant/60 last:border-b-0 ${notification.read ? 'bg-surface-container-lowest' : 'bg-accent-tint/40'}`}
              >
                <button
                  type="button"
                  onClick={() => handleNotificationClick(notification)}
                  className="flex flex-1 min-w-0 items-start gap-3 px-4 py-3 text-left hover:bg-surface-container transition-colors"
                >
                  <span className={`mt-0.5 shrink-0 h-8 w-8 rounded-full flex items-center justify-center ${notification.read ? 'bg-surface-container text-on-surface-variant' : 'bg-accent-tint text-on-accent-tint'}`}>
                    {notificationIcon(notification)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className={`text-body-sm truncate ${notification.read ? 'font-medium text-on-surface' : 'font-semibold text-on-surface'}`}>
                        {notification.title}
                      </span>
                      {!notification.read && <span className="mt-1.5 h-2 w-2 rounded-full bg-accent shrink-0" aria-label="Unread" />}
                    </span>
                    <span className="block text-body-xs text-on-surface-variant line-clamp-2 mt-0.5">{notification.body}</span>
                    <span className="block text-[11px] text-on-surface-variant mt-1">{formatNotificationTime(notification.createdAt)}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(event) => handleDismiss(event, notification.id)}
                  aria-label={`Dismiss ${notification.title}`}
                  title="Dismiss"
                  className="mt-2 mr-1 shrink-0 min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 rounded-md text-on-surface-variant hover:text-danger hover:bg-surface-container flex items-center justify-center transition-colors"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <Link
            to="/member/notifications"
            onClick={() => setOpen(false)}
            className="block px-4 py-3 text-center text-body-sm font-medium text-accent border-t border-outline-variant hover:bg-surface-container transition-colors"
          >
            View all notifications
          </Link>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
