import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, RefreshCw, Trash2, X } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext';
import { useToast } from '../../context/ToastContext';
import { Button } from '../ui/Button';
import {
  formatNotificationTime,
  getNotificationMeta,
  isPaymentReportedNotification,
  notificationDisplayBody,
  notificationStatusClasses,
  notificationToneClasses,
  safeActionUrl,
} from '../../utils/notificationMeta';
import type { MemberNotification } from '../../types/domain';

const RECENT_LIMIT = 5;

export const NotificationBell: React.FC = () => {
  const {
    notifications,
    unreadCount,
    pendingPaymentIds,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
    dismiss,
  } = useNotifications();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const prefersReducedMotion = Boolean(useReducedMotion());
  // Store the path where the panel opened so any navigation closes it without an effect.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === location.pathname;
  const setOpen = (next: boolean) => setOpenPath(next ? location.pathname : null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenPath(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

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

  const handleDismiss = async (event: React.MouseEvent, notification: MemberNotification) => {
    event.stopPropagation();
    try {
      await dismiss(notification.id);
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

  const recent = notifications.slice(0, RECENT_LIMIT);
  const pendingConfirmationCount = pendingPaymentIds?.size ?? 0;
  const badgeCount = unreadCount || pendingConfirmationCount;
  const badgeLabel = [
    unreadCount > 0 ? `${unreadCount} unread` : null,
    pendingConfirmationCount > 0
      ? `${pendingConfirmationCount} payment confirmation${pendingConfirmationCount === 1 ? '' : 's'} pending`
      : null,
  ].filter(Boolean).join(', ');
  const panelMotion = prefersReducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, y: -8, scale: 0.97 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: -6, scale: 0.98 },
      };

  return (
    <div className="relative" ref={wrapperRef}>
      <Button
        ref={triggerRef}
        variant="ghost"
        size="icon"
        className="min-h-11 min-w-11 relative"
        onClick={handleOpen}
        aria-label={`Notifications${badgeLabel ? `, ${badgeLabel}` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="notification-panel"
        title="Notifications"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        <AnimatePresence initial={false}>
          {badgeCount > 0 && (
            <motion.span
              key="bell-badge"
              initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0.5, opacity: 0 }}
              transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 520, damping: 26 }}
              className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1.5 rounded-full bg-accent text-on-accent text-[11px] font-semibold leading-none flex items-center justify-center tabular-nums ring-2 ring-surface-container-lowest"
              aria-hidden="true"
            >
              {badgeCount > 99 ? '99+' : badgeCount}
            </motion.span>
          )}
        </AnimatePresence>
        {unreadCount > 0 && pendingConfirmationCount > 0 && (
          <span
            className="absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full bg-warning ring-2 ring-surface-container-lowest"
            aria-hidden="true"
          />
        )}
      </Button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="notifications-popover"
            id="notification-panel"
            role="dialog"
            aria-label="Recent notifications"
            {...panelMotion}
            transition={prefersReducedMotion ? { duration: 0.12 } : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="fixed left-3 right-3 top-[calc(4.5rem+env(safe-area-inset-top))] sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:w-[376px] z-50 flex max-h-[min(74dvh,540px)] flex-col overflow-hidden overflow-x-hidden rounded-2xl border border-outline-variant/80 bg-surface-container-lowest shadow-popover origin-top-right"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-outline-variant/80 bg-surface-container-low/70 px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="text-title-md font-title text-on-surface">Notifications</h2>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-lime-soft px-2 py-0.5 text-[11px] font-semibold leading-none text-on-accent-tint tabular-nums whitespace-nowrap">
                    {unreadCount} unread
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAll}
                    aria-label="Mark all notifications as read"
                    title="Mark all as read"
                    className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
                  >
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close notifications"
                  title="Close"
                  className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-md text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
              <AnimatePresence mode="wait" initial={false}>
                {loading && notifications.length === 0 ? (
                  <motion.div
                    key="loading"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                    className="space-y-2.5 p-3"
                    aria-label="Loading notifications"
                  >
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex items-start gap-2.5">
                        <div className="h-8 w-8 shrink-0 rounded-full bg-surface-container" />
                        <div className="flex-1 space-y-1.5 pt-0.5">
                          <div className="h-3 w-2/3 rounded bg-surface-container" />
                          <div className="h-3 w-full rounded bg-surface-container/70" />
                        </div>
                      </div>
                    ))}
                  </motion.div>
                ) : error && notifications.length === 0 ? (
                  <motion.div
                    key="error"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.14 }}
                    className="space-y-3 p-6 text-center"
                  >
                    <p className="text-body-sm text-on-surface-variant">{error}</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => refresh()}
                      leftIcon={<RefreshCw className="h-4 w-4" />}
                    >
                      Retry
                    </Button>
                  </motion.div>
                ) : notifications.length === 0 ? (
                  <motion.div
                    key="empty"
                    initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
                    className="space-y-1 px-6 py-7 text-center"
                  >
                    <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-surface-container text-on-surface-variant">
                      <Bell className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="text-body-sm font-medium text-on-surface">You're all caught up</p>
                    <p className="text-body-xs text-on-surface-variant">New notifications will appear here.</p>
                  </motion.div>
                ) : (
                  <motion.ul
                    key="list"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: prefersReducedMotion ? 0 : 0.12 }}
                    className="divide-y divide-outline-variant/60"
                  >
                    <AnimatePresence initial={false}>
                      {recent.map((notification, index) => {
                        const paymentIsPending = isPaymentReportedNotification(notification)
                          ? pendingPaymentIds?.has(notification.relatedId || '') ?? null
                          : false;
                        const meta = getNotificationMeta(notification, paymentIsPending === true);
                        const Icon = meta.Icon;
                        return (
                          <motion.li
                            key={notification.id}
                            initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { duration: 0.14, ease: 'easeOut', delay: Math.min(index * 0.025, 0.1) }
                            }
                            className={`group/row overflow-hidden border-l-[3px] ${
                              notification.read
                                ? 'border-l-transparent bg-surface-container-lowest'
                                : 'border-l-primary bg-mint/30 dark:bg-accent-tint/25'
                            }`}
                          >
                            <div className="flex items-start">
                              <button
                                type="button"
                                onClick={() => handleNotificationClick(notification)}
                                className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-surface-container/60"
                              >
                                <span
                                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${notificationToneClasses[meta.tone]}`}
                                >
                                  <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-start justify-between gap-2">
                                    <span
                                      className={`min-w-0 break-words text-body-sm leading-snug ${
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
                                          exit={prefersReducedMotion ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                                          transition={{ duration: 0.14 }}
                                          className="mt-1 h-2 w-2 shrink-0 rounded-full bg-accent"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </AnimatePresence>
                                  </span>
                                  <span className="mt-0.5 block break-words text-body-xs text-on-surface-variant line-clamp-2">
                                    {notificationDisplayBody(notification, paymentIsPending)}
                                  </span>
                                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                    {meta.status && (
                                      <span
                                        className={`inline-flex items-center whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none ${notificationStatusClasses[meta.tone]}`}
                                      >
                                        {meta.status}
                                      </span>
                                    )}
                                    <span className="text-[11px] text-on-surface-variant">
                                      {formatNotificationTime(notification.createdAt)}
                                    </span>
                                    {!notification.read && <span className="visually-hidden">Unread</span>}
                                  </span>
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={(event) => handleDismiss(event, notification)}
                                aria-label={`Dismiss ${notification.title}`}
                                title="Dismiss"
                                className="mr-1 mt-1.5 inline-flex h-11 w-11 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md text-on-surface-variant transition-[opacity,background-color,color] duration-150 hover:bg-surface-container hover:text-danger sm:opacity-0 sm:focus-visible:opacity-100 sm:group-hover/row:opacity-100"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>

            <Link
              to="/member/notifications"
              onClick={() => setOpen(false)}
              className="flex shrink-0 items-center justify-center gap-1.5 border-t border-outline-variant/80 bg-surface-container-low/70 px-3 py-2.5 text-body-sm font-semibold text-primary transition-colors hover:bg-surface-container"
            >
              View all notifications
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
