import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, RefreshCw, Trash2, Check } from 'lucide-react';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { useNotifications } from '../../context/NotificationContext';
import { useToast } from '../../context/ToastContext';
import {
  formatNotificationTime,
  notificationIcon,
  safeActionUrl,
} from '../../components/layout/NotificationBell';
import type { MemberNotification, NotificationType } from '../../types/domain';

const FILTERS: Array<{ value: 'all' | NotificationType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'settlement', label: 'Settlements' },
  { value: 'info', label: 'Group & Info' },
  { value: 'reminder', label: 'Reminders' },
];

function groupLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= startOfToday) return 'Today';
  if (time >= startOfToday - 24 * 60 * 60 * 1000) return 'Yesterday';
  if (time >= startOfToday - 7 * 24 * 60 * 60 * 1000) return 'This week';
  return 'Earlier';
}

export const NotificationCentrePage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { notifications, unreadCount, loading, error, refresh, markRead, markAllRead, dismiss } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | NotificationType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const list = filter === 'all' ? notifications : notifications.filter((item) => item.type === filter);
    return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [notifications, filter]);

  const grouped = useMemo(() => {
    const order = ['Today', 'Yesterday', 'This week', 'Earlier'];
    const map = new Map<string, MemberNotification[]>();
    for (const notification of filtered) {
      const label = groupLabel(notification.createdAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(notification);
    }
    return order.filter((label) => map.has(label)).map((label) => ({ label, items: map.get(label)! }));
  }, [filtered]);

  const handleOpen = async (notification: MemberNotification) => {
    setBusyId(notification.id);
    try {
      if (!notification.read) await markRead(notification.id);
    } catch {
      // Still navigate if a destination exists; read state can be retried.
    } finally {
      setBusyId(null);
    }
    const destination = safeActionUrl(notification);
    if (destination) navigate(destination);
  };

  const handleMarkAll = async () => {
    try {
      await markAllRead();
      showToast({ variant: 'success', title: 'All notifications marked as read' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not mark notifications as read',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleDismiss = async (notificationId: string) => {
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

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg">
      <PageHeading
        title="Notifications"
        subtitle={unreadCount > 0 ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}` : 'All caught up'}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => refresh()}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              Refresh
            </Button>
            {unreadCount > 0 && (
              <Button variant="secondary" size="sm" onClick={handleMarkAll} leftIcon={<CheckCheck className="h-4 w-4" />}>
                Mark all read
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter notifications by type">
        {FILTERS.map((item) => {
          const count = item.value === 'all'
            ? notifications.length
            : notifications.filter((notification) => notification.type === item.value).length;
          return (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={[
                'min-h-11 sm:min-h-10 px-gutter-md rounded-lg border text-body-sm font-label transition-colors',
                filter === item.value
                  ? 'border-accent bg-accent-tint text-on-accent-tint'
                  : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
              ].join(' ')}
            >
              {item.label} <span className="opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {loading && notifications.length === 0 && <LoadingSkeleton variant="list" />}

      {error && notifications.length === 0 && (
        <EmptyState
          icon={<Bell className="h-5 w-5 text-on-surface-variant" />}
          title="Unable to load notifications"
          description={error}
          action={<Button onClick={() => refresh()}>Retry</Button>}
        />
      )}

      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          icon={<Bell className="h-5 w-5 text-on-surface-variant" />}
          title={filter === 'all' ? 'No notifications yet' : 'No notifications of this type'}
          description={
            filter === 'all'
              ? 'Group activity, expenses, payments and account events will appear here.'
              : 'Try another filter to see your other notifications.'
          }
        />
      )}

      {grouped.map((group) => (
        <section key={group.label} className="space-y-gutter-sm">
          <h2 className="text-label-md font-label text-on-surface-variant uppercase tracking-wide">{group.label}</h2>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-outline-variant/60">
              <AnimatePresence initial={false}>
              {group.items.map((notification) => (
                <motion.li
                  key={notification.id}
                  layout={prefersReducedMotion ? false : 'position'}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
                  transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                  className={`flex items-start gap-2 overflow-hidden ${notification.read ? '' : 'bg-accent-tint/30'}`}
                >
                  <button
                    type="button"
                    onClick={() => handleOpen(notification)}
                    disabled={busyId === notification.id}
                    className="flex flex-1 min-w-0 items-start gap-3 px-4 py-4 text-left hover:bg-surface-container transition-colors disabled:opacity-70"
                  >
                    <span className={`mt-0.5 shrink-0 h-10 w-10 rounded-full flex items-center justify-center ${notification.read ? 'bg-surface-container text-on-surface-variant' : 'bg-accent-tint text-on-accent-tint'}`}>
                      {notificationIcon(notification)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={`text-body-md ${notification.read ? 'font-medium' : 'font-semibold'} text-on-surface`}>
                          {notification.title}
                        </span>
                        {!notification.read && <span className="h-2 w-2 rounded-full bg-accent" aria-label="Unread" />}
                        {notification.eventType && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                            {notification.eventType.replace(/_/g, ' ')}
                          </span>
                        )}
                      </span>
                      <span className="block text-body-sm text-on-surface-variant mt-1 break-words">{notification.body}</span>
                      <span className="block text-body-xs text-on-surface-variant mt-1.5">
                        {formatNotificationTime(notification.createdAt)}
                        {safeActionUrl(notification) ? ' · Tap to open' : ''}
                      </span>
                    </span>
                  </button>
                  <div className="flex items-center gap-1 pr-2 pt-3">
                    {!notification.read && (
                      <button
                        type="button"
                        onClick={async (event) => {
                          event.stopPropagation();
                          try {
                            await markRead(notification.id);
                          } catch (err) {
                            showToast({
                              variant: 'error',
                              title: 'Could not mark as read',
                              description: err instanceof Error ? err.message : 'Please try again.',
                            });
                          }
                        }}
                        aria-label={`Mark ${notification.title} as read`}
                        title="Mark as read"
                        className="h-11 w-11 shrink-0 rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container flex items-center justify-center"
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleDismiss(notification.id);
                      }}
                      aria-label={`Dismiss ${notification.title}`}
                      title="Dismiss"
                      className="h-11 w-11 shrink-0 rounded-md text-on-surface-variant hover:text-danger hover:bg-surface-container flex items-center justify-center"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </motion.li>
              ))}
              </AnimatePresence>
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
};
