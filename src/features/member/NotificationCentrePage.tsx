import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, Check, CheckCheck, RefreshCw, Trash2, X } from 'lucide-react';
import { PageHeading } from '../../components/layout/PageHeading';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { Modal } from '../../components/ui/Modal';
import { StateBanner } from '../../components/ui/StateBanner';
import { useNotifications } from '../../context/NotificationContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import {
  NOTIFICATION_DAY_GROUPS,
  formatNotificationTime,
  getNotificationMeta,
  groupNotificationDay,
  isPaymentReportedNotification,
  notificationStatusClasses,
  notificationToneClasses,
  safeActionUrl,
} from '../../utils/notificationMeta';
import type { MemberNotification, NotificationType } from '../../types/domain';

const FILTERS: Array<{ value: 'all' | NotificationType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'settlement', label: 'Settlements' },
  { value: 'info', label: 'Group & Info' },
  { value: 'reminder', label: 'Reminders' },
];

export const NotificationCentrePage: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    stageDismiss,
    undoDismiss,
    clearRead,
  } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | NotificationType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [paymentDecision, setPaymentDecision] = useState<{
    notification: MemberNotification;
    decision: 'confirm' | 'reject';
  } | null>(null);
  const [paymentReason, setPaymentReason] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [pendingPaymentIds, setPendingPaymentIds] = useState<Set<string> | null>(null);

  const readCount = useMemo(() => notifications.filter((item) => item.read).length, [notifications]);
  const refreshPendingPaymentIds = useCallback(async () => {
    try {
      const dashboard = await apiClient.getDashboardData();
      const currentMemberByGroup = new Map(
        dashboard.groups.map((group) => [group.group.id, group.currentMemberId]),
      );
      const paymentIds = new Set(
        dashboard.pendingSettlements.flatMap((settlement) => {
          const currentMemberId = currentMemberByGroup.get(settlement.groupId);
          if (!currentMemberId) return [];
          return (settlement.awaitingPayments ?? [])
            .filter((payment) =>
              settlement.breakdown?.some(
                (obligation) =>
                  obligation.settlementId === payment.settlementId &&
                  obligation.toMemberId === currentMemberId,
              ),
            )
            .map((payment) => payment.id);
        }),
      );
      setPendingPaymentIds(paymentIds);
    } catch {
      setPendingPaymentIds(null);
    }
  }, []);

  useEffect(() => {
    void refreshPendingPaymentIds();
  }, [refreshPendingPaymentIds]);

  const pendingNotificationCount = notifications.filter(isPaymentReportedNotification).length;
  const pendingConfirmationCount = pendingPaymentIds?.size ?? pendingNotificationCount;

  const counts = useMemo(() => {
    const map: Record<'all' | NotificationType, number> = {
      all: notifications.length,
      expense: 0,
      settlement: 0,
      info: 0,
      reminder: 0,
    };
    for (const notification of notifications) map[notification.type] += 1;
    return map;
  }, [notifications]);

  const filtered = useMemo(() => {
    const list = filter === 'all' ? notifications : notifications.filter((item) => item.type === filter);
    return [...list].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [notifications, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, MemberNotification[]>();
    for (const notification of filtered) {
      const label = groupNotificationDay(notification.createdAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label)!.push(notification);
    }
    return NOTIFICATION_DAY_GROUPS.filter((label) => map.has(label)).map((label) => ({
      label,
      items: map.get(label)!,
    }));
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

  const handleMarkRead = async (notification: MemberNotification) => {
    try {
      await markRead(notification.id);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not mark as read',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  };

  const handleDismiss = (notification: MemberNotification) => {
    if (!stageDismiss(notification.id)) return;
    showToast({
      variant: 'success',
      title: 'Notification deleted',
      action: {
        label: 'Undo',
        onClick: () => {
          const restored = undoDismiss(notification.id);
          if (!restored) {
            showToast({ variant: 'info', title: 'This delete can no longer be undone' });
          }
        },
      },
    });
  };

  const requestPaymentDecision = (notification: MemberNotification, decision: 'confirm' | 'reject') => {
    setPaymentReason('');
    setPaymentDecision({ notification, decision });
  };

  const handlePaymentDecision = async () => {
    if (!paymentDecision || paymentBusy) return;
    const { notification, decision } = paymentDecision;
    const paymentId = notification.relatedId;
    if (!paymentId) return;
    setPaymentBusy(true);
    try {
      if (decision === 'confirm') {
        const res = await apiClient.confirmPayment(paymentId);
        showToast({
          variant: 'success',
          title: res?.settlementCompleted ? 'Payment confirmed — settlement completed' : 'Payment confirmed',
        });
      } else {
        const reason = paymentReason.trim();
        await apiClient.rejectPayment(paymentId, reason || undefined);
        showToast({ variant: 'success', title: 'Payment rejected' });
      }
      setPaymentDecision(null);
      setPaymentReason('');
      if (!notification.read) {
        try {
          await markRead(notification.id);
        } catch {
          // The payment action already succeeded; read state can be retried.
        }
      }
      await refresh({ silent: true });
      await refreshPendingPaymentIds();
    } catch (err) {
      showToast({
        variant: 'error',
        title: decision === 'confirm' ? 'Could not confirm payment' : 'Could not reject payment',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setPaymentBusy(false);
    }
  };

  const handleClearRead = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const removed = await clearRead();
      setConfirmClearOpen(false);
      showToast({
        variant: 'success',
        title: removed === 1 ? '1 read notification cleared' : `${removed} read notifications cleared`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not clear read notifications',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-gutter-lg min-w-0">
      <PageHeading
        title="Notifications"
        subtitle={
          [
            unreadCount > 0
              ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
              : null,
            pendingConfirmationCount > 0
              ? `${pendingConfirmationCount} payment confirmation${pendingConfirmationCount === 1 ? '' : 's'} pending`
              : null,
          ]
            .filter(Boolean)
            .join(' · ') ||
          (notifications.length > 0
            ? pendingPaymentIds === null
              ? 'Unable to verify pending confirmations'
              : 'All caught up'
            : 'Group activity, expenses, payments and reminders appear here.')
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void refresh();
                void refreshPendingPaymentIds();
              }}
              loading={loading}
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            >
              Refresh
            </Button>
            {unreadCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleMarkAll}
                leftIcon={<CheckCheck className="h-4 w-4" aria-hidden="true" />}
              >
                Mark all read
              </Button>
            )}
            {readCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmClearOpen(true)}
                leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              >
                Clear read
              </Button>
            )}
          </div>
        }
      />

      {error && notifications.length > 0 && (
        <StateBanner
          variant="error"
          compact
          title="Could not refresh notifications"
          description={error}
          actionLabel="Retry"
          onAction={() => refresh()}
        />
      )}

      <div className="-mx-gutter-md sm:mx-0 overflow-x-auto hide-scrollbar overscroll-x-contain px-gutter-md sm:px-0 pb-1">
        <div
          className="flex w-max min-w-full sm:w-auto sm:min-w-0 items-center gap-2 pr-gutter-md sm:pr-0"
          role="tablist"
          aria-label="Filter notifications by type"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            const current = FILTERS.findIndex((item) => item.value === filter);
            const step = event.key === 'ArrowRight' ? 1 : -1;
            const nextIndex = (current + step + FILTERS.length) % FILTERS.length;
            setFilter(FILTERS[nextIndex].value);
            const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
            tabs[nextIndex]?.focus();
          }}
        >
          {FILTERS.map((item) => {
            const active = filter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item.value)}
                className={[
                  'relative shrink-0 inline-flex min-h-11 sm:min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-body-sm font-label transition-colors',
                  active
                    ? 'border-transparent text-on-mint'
                    : 'border-outline-variant text-on-surface hover:bg-surface-container-lowest',
                ].join(' ')}
              >
                {active && (
                  <motion.span
                    layoutId="notification-filter-active"
                    className="absolute inset-0 rounded-full bg-mint"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 520, damping: 40 }
                    }
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
                <span
                  className={`relative z-10 inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums ${
                    active ? 'bg-white/45 text-on-mint' : 'bg-surface-container text-on-surface-variant'
                  }`}
                >
                  {counts[item.value]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {loading && notifications.length === 0 ? (
          <motion.div
            key="loading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          >
            <LoadingSkeleton variant="list" rows={5} />
          </motion.div>
        ) : error && notifications.length === 0 ? (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          >
            <EmptyState
              icon={<Bell className="h-5 w-5 text-on-surface-variant" />}
              title="Unable to load notifications"
              description={error}
              action={<Button onClick={() => refresh()}>Retry</Button>}
            />
          </motion.div>
        ) : !loading && !error && filtered.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          >
            <EmptyState
              icon={<Bell className="h-5 w-5 text-on-surface-variant" />}
              title={filter === 'all' ? 'No notifications yet' : 'No notifications of this type'}
              description={
                filter === 'all'
                  ? 'Group activity, expenses, payments and account events will appear here.'
                  : 'Try another filter to see your other notifications.'
              }
              action={
                filter !== 'all' ? (
                  <Button variant="tertiary" size="sm" onClick={() => setFilter('all')}>
                    Show all notifications
                  </Button>
                ) : undefined
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key={`list-${filter}`}
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: 'easeOut' }}
            className="space-y-5"
          >
            {grouped.map((group) => (
              <section key={group.label} className="space-y-2" aria-label={group.label}>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-body-sm font-semibold text-on-surface">{group.label}</h2>
                  <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-surface-container px-1.5 py-0.5 text-[11px] font-medium leading-none text-on-surface-variant tabular-nums">
                    {group.items.length}
                  </span>
                  <span className="h-px flex-1 bg-outline-variant/70" aria-hidden="true" />
                </div>
                <Card className="overflow-hidden">
                  <ul className="divide-y divide-outline-variant/60">
                    <AnimatePresence initial={false}>
                      {group.items.map((notification) => {
                        const meta = getNotificationMeta(notification);
                        const Icon = meta.Icon;
                        const destination = safeActionUrl(notification);
                        const paymentReported = isPaymentReportedNotification(notification);
                        return (
                          <motion.li
                            key={notification.id}
                            layout={prefersReducedMotion ? false : 'position'}
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, height: 0, y: -4 }
                            }
                            transition={
                              prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }
                            }
                            className={`overflow-hidden border-l-2 transition-colors duration-200 ${
                              notification.read
                                ? 'border-l-transparent bg-surface-container-lowest'
                                : 'border-l-accent bg-accent-tint/30'
                            }`}
                          >
                            <div className="flex items-start gap-0.5 sm:gap-2">
                              <div className="min-w-0 flex-1 px-1 py-1 sm:px-2.5 sm:py-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpen(notification)}
                                  disabled={busyId === notification.id}
                                  className="flex w-full min-w-0 items-start gap-3 rounded-lg px-2 py-2 sm:px-2.5 sm:py-2 text-left transition-colors hover:bg-surface-container/60 disabled:opacity-70"
                                >
                                  <span
                                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${notificationToneClasses[meta.tone]}`}
                                  >
                                    <Icon className="h-4 w-4" aria-hidden="true" />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span
                                        className={`break-words text-body-sm sm:text-[15px] leading-snug tracking-[-0.01em] ${
                                          notification.read
                                            ? 'font-medium text-on-surface'
                                            : 'font-semibold text-on-surface'
                                        }`}
                                      >
                                        {notification.title}
                                      </span>
                                      <AnimatePresence initial={false}>
                                        {!notification.read && (
                                          <motion.span
                                            key="unread"
                                            initial={prefersReducedMotion ? false : { scale: 0, opacity: 0 }}
                                            animate={{ scale: 1, opacity: 1 }}
                                            exit={
                                              prefersReducedMotion
                                                ? { opacity: 0 }
                                                : { scale: 0, opacity: 0 }
                                            }
                                            transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                                            className="h-2 w-2 shrink-0 rounded-full bg-accent"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </AnimatePresence>
                                    </span>
                                    <span className="mt-0.5 block break-words text-body-sm leading-snug text-on-surface-variant">
                                      {notification.body}
                                    </span>
                                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                      {meta.status && (
                                        <span
                                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${notificationStatusClasses[meta.tone]}`}
                                        >
                                          {meta.status}
                                        </span>
                                      )}
                                      <span className="text-[11px] sm:text-body-xs text-on-surface-variant">
                                        {formatNotificationTime(notification.createdAt)}
                                      </span>
                                      {!notification.read && (
                                        <span className="visually-hidden">Unread</span>
                                      )}
                                    </span>
                                  </span>
                                </button>
                                {paymentReported ? (
                                  <div className="mt-1 flex flex-wrap items-center gap-2 pb-2 pl-[3.25rem] pr-2 sm:pl-[3.75rem]">
                                    <Button
                                      variant="primary"
                                      size="sm"
                                      onClick={() => requestPaymentDecision(notification, 'confirm')}
                                      disabled={busyId === notification.id || paymentBusy}
                                      leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                    >
                                      Confirm
                                    </Button>
                                    <Button
                                      variant="tertiary"
                                      size="sm"
                                      onClick={() => requestPaymentDecision(notification, 'reject')}
                                      disabled={busyId === notification.id || paymentBusy}
                                      leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                                      className="text-danger hover:text-danger"
                                    >
                                      Reject
                                    </Button>
                                  </div>
                                ) : (
                                  destination &&
                                  meta.actionLabel && (
                                    <div className="mt-1 pb-2 pl-[3.25rem] pr-2 sm:pl-[3.75rem]">
                                      <Button
                                        variant={meta.tone === 'warning' ? 'primary' : 'tertiary'}
                                        size="sm"
                                        onClick={() => handleOpen(notification)}
                                        disabled={busyId === notification.id}
                                        rightIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
                                      >
                                        {meta.actionLabel}
                                      </Button>
                                    </div>
                                  )
                                )}
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5 pr-0.5 pt-2 sm:gap-1 sm:pr-1 sm:pt-2.5">
                                <AnimatePresence initial={false}>
                                  {!notification.read && (
                                    <motion.button
                                      key="mark-read"
                                      type="button"
                                      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      exit={{ opacity: 0, scale: 0.9 }}
                                      transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                                      whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                                      onClick={() => handleMarkRead(notification)}
                                      aria-label={`Mark ${notification.title} as read`}
                                      title="Mark as read"
                                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
                                    >
                                      <Check className="h-4 w-4" aria-hidden="true" />
                                    </motion.button>
                                  )}
                                </AnimatePresence>
                                <motion.button
                                  type="button"
                                  whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                                  onClick={() => handleDismiss(notification)}
                                  aria-label={`Delete ${notification.title}`}
                                  title="Delete"
                                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container hover:text-danger"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </motion.button>
                              </div>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                </Card>
              </section>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      <Modal
        open={confirmClearOpen}
        onClose={() => {
          if (!clearing) setConfirmClearOpen(false);
        }}
        title={readCount === 1 ? 'Clear 1 read notification?' : `Clear ${readCount} read notifications?`}
        description="Unread notifications stay. Expenses, payments and settlements are not changed."
        size="sm"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
            <Button
              variant="tertiary"
              onClick={() => setConfirmClearOpen(false)}
              disabled={clearing}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleClearRead}
              loading={clearing}
              className="w-full sm:w-auto"
            >
              Clear read
            </Button>
          </div>
        }
      >
        <p className="text-body-sm text-on-surface-variant">
          This deletes {readCount === 1 ? '1 read notification' : `${readCount} read notifications`} from your
          list. This cannot be undone.
        </p>
      </Modal>

      <Modal
        open={Boolean(paymentDecision)}
        onClose={() => {
          if (!paymentBusy) setPaymentDecision(null);
        }}
        title={paymentDecision?.decision === 'confirm' ? 'Confirm this payment?' : 'Reject this payment?'}
        description={
          paymentDecision?.decision === 'confirm'
            ? 'Confirm only after you have received the money.'
            : 'The payer will see that this payment was rejected.'
        }
        size="sm"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-end">
            <Button
              variant="tertiary"
              onClick={() => setPaymentDecision(null)}
              disabled={paymentBusy}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            {paymentDecision?.decision === 'confirm' ? (
              <Button
                variant="primary"
                onClick={handlePaymentDecision}
                loading={paymentBusy}
                className="w-full sm:w-auto"
              >
                Confirm payment
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={handlePaymentDecision}
                loading={paymentBusy}
                className="w-full sm:w-auto"
              >
                Reject payment
              </Button>
            )}
          </div>
        }
      >
        {paymentDecision && (
          <div className="space-y-3">
            <div className="rounded-lg border border-outline-variant bg-surface-container-low p-3">
              <p className="text-body-sm font-semibold text-on-surface">{paymentDecision.notification.title}</p>
              <p className="mt-1 text-body-xs text-on-surface-variant">{paymentDecision.notification.body}</p>
            </div>
            {paymentDecision.decision === 'confirm' ? (
              <p className="text-body-sm text-on-surface-variant">
                This confirms the payment and updates the settlement balance. This cannot be undone.
              </p>
            ) : (
              <div>
                <label
                  htmlFor="notification-reject-reason"
                  className="mb-1 block text-label-md font-label text-on-surface"
                >
                  Reason (optional)
                </label>
                <textarea
                  id="notification-reject-reason"
                  value={paymentReason}
                  onChange={(event) => setPaymentReason(event.target.value)}
                  rows={2}
                  maxLength={300}
                  disabled={paymentBusy}
                  placeholder="For example: money not received yet"
                  className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
