import React from 'react';
import {
  AlarmClock,
  CheckCircle2,
  Clock,
  HandCoins,
  Info,
  ReceiptText,
  ShieldAlert,
  Users,
  XCircle,
} from 'lucide-react';
import type { MemberNotification } from '../types/domain';
import { formatRelativeDate } from './format';

export type NotificationTone =
  | 'warning'
  | 'success'
  | 'danger'
  | 'group'
  | 'expense'
  | 'reminder'
  | 'neutral';

export interface NotificationMeta {
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  tone: NotificationTone;
  status: string | null;
  actionLabel: string;
}

export const notificationToneClasses: Record<NotificationTone, string> = {
  warning: 'bg-warning-container text-on-warning-container',
  success: 'bg-success-container text-on-success-container',
  danger: 'bg-danger-container text-on-danger-container',
  group: 'bg-accent-tint text-on-accent-tint ring-1 ring-accent/40',
  expense: 'bg-surface-container-high text-on-surface',
  reminder: 'bg-surface-container text-on-surface ring-1 ring-outline-variant',
  neutral: 'bg-surface-container text-on-surface-variant',
};

export const NOTIFICATION_DAY_GROUPS = ['Today', 'Yesterday', 'This Week', 'Earlier'] as const;
export type NotificationDayGroup = (typeof NOTIFICATION_DAY_GROUPS)[number];

function localDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

/** Group an ISO timestamp using local calendar days, not UTC or fixed 24h offsets. */
export function groupNotificationDay(iso: string, now: Date = new Date()): NotificationDayGroup {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const dayDiff = localDayNumber(now) - localDayNumber(date);
  if (dayDiff <= 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';
  if (dayDiff <= 7) return 'This Week';
  return 'Earlier';
}

export function isPaymentReportedNotification(notification: MemberNotification): boolean {
  return (notification.eventType ?? '').toLowerCase() === 'payment_submitted' && Boolean(notification.relatedId);
}

export const notificationStatusClasses: Record<NotificationTone, string> = {
  warning: 'border-warning/40 bg-warning-container text-on-warning-container',
  success: 'border-success/40 bg-success-container text-on-success-container',
  danger: 'border-danger/40 bg-danger-container text-on-danger-container',
  group: 'border-outline-variant bg-accent-tint text-on-accent-tint',
  expense: 'border-outline-variant bg-surface-container text-on-surface-variant',
  reminder: 'border-outline-variant bg-surface-container text-on-surface-variant',
  neutral: 'border-outline-variant bg-surface-container text-on-surface-variant',
};

export function safeActionUrl(notification: MemberNotification): string | null {
  if (notification.actionUrl && /^\/member(\/|$)/.test(notification.actionUrl)) {
    return notification.actionUrl;
  }
  return null;
}

function actionLabelFor(notification: MemberNotification, event: string): string {
  const url = safeActionUrl(notification);
  if (!url) return '';
  if (event === 'payment_submitted') return 'Review payment';
  if (url.startsWith('/member/settlements')) return 'View settlements';
  if (url.startsWith('/member/expenses')) return 'View expense';
  if (url.startsWith('/member/groups')) return 'Open group';
  if (url.startsWith('/member/trips')) return 'Open trip';
  if (url.startsWith('/member/profile')) return 'Open profile';
  return 'Open';
}

export function getNotificationMeta(
  notification: MemberNotification,
  isActionablePayment = true,
): NotificationMeta {
  const event = (notification.eventType ?? '').toLowerCase();
  const actionLabel = actionLabelFor(notification, event);

  if (event === 'payment_submitted') {
    return {
      Icon: Clock,
      tone: isActionablePayment ? 'warning' : 'neutral',
      status: isActionablePayment ? 'Pending confirmation' : null,
      actionLabel,
    };
  }
  if (event === 'payment_confirmed') {
    return { Icon: CheckCircle2, tone: 'success', status: 'Confirmed', actionLabel };
  }
  if (event === 'payment_rejected') {
    return { Icon: XCircle, tone: 'danger', status: 'Rejected', actionLabel };
  }
  if (event === 'settlement_reminder' || notification.type === 'reminder') {
    return { Icon: AlarmClock, tone: 'reminder', status: 'Reminder', actionLabel };
  }
  if (
    event === 'payment_requested' ||
    event === 'payment_received' ||
    notification.type === 'settlement'
  ) {
    return {
      Icon: HandCoins,
      tone: 'warning',
      status: event === 'payment_requested' ? 'Payment requested' : null,
      actionLabel,
    };
  }
  if (
    event === 'group_invitation' ||
    event === 'member_joined' ||
    event === 'member_removed' ||
    event === 'trip_invited' ||
    (notification.type === 'info' && notification.groupId)
  ) {
    return { Icon: Users, tone: 'group', status: null, actionLabel };
  }
  if (event === 'security_event') {
    return { Icon: ShieldAlert, tone: 'neutral', status: null, actionLabel };
  }
  if (
    notification.type === 'expense' ||
    event.startsWith('expense_') ||
    event === 'recurring_expense_created'
  ) {
    return { Icon: ReceiptText, tone: 'expense', status: null, actionLabel };
  }
  return { Icon: Info, tone: 'neutral', status: null, actionLabel };
}

export function notificationDisplayBody(
  notification: MemberNotification,
  isActionablePayment: boolean | null,
): string {
  if (!isPaymentReportedNotification(notification) || isActionablePayment === true) {
    return notification.body;
  }
  const replacement =
    isActionablePayment === false
      ? 'This payment is no longer awaiting confirmation.'
      : 'Payment confirmation status could not be verified.';
  return notification.body.replace(/awaiting your confirmation\.?/i, replacement);
}

export function notificationIcon(notification: MemberNotification) {
  const { Icon } = getNotificationMeta(notification);
  return <Icon className="h-4 w-4" aria-hidden="true" />;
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
