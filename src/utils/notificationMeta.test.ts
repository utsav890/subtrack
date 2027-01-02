import { describe, expect, it } from 'vitest';
import {
  formatNotificationTime,
  getNotificationMeta,
  groupNotificationDay,
  isPaymentReportedNotification,
  notificationDisplayBody,
  safeActionUrl,
} from './notificationMeta';
import type { MemberNotification } from '../types/domain';

const base: MemberNotification = {
  id: 'n1',
  title: 'Test',
  body: 'Body',
  createdAt: new Date().toISOString(),
  read: false,
  type: 'settlement',
};

describe('getNotificationMeta', () => {
  it('maps payment, group, expense and reminder events to distinct statuses and tones', () => {
    const settlement = { ...base, actionUrl: '/member/settlements' };
    expect(getNotificationMeta({ ...settlement, eventType: 'payment_submitted' })).toMatchObject({
      tone: 'warning',
      status: 'Pending confirmation',
      actionLabel: 'Review payment',
    });
    expect(getNotificationMeta({ ...settlement, eventType: 'payment_confirmed' })).toMatchObject({
      tone: 'success',
      status: 'Confirmed',
    });
    expect(getNotificationMeta({ ...settlement, eventType: 'payment_rejected' })).toMatchObject({
      tone: 'danger',
      status: 'Rejected',
    });
    expect(getNotificationMeta({ ...base, type: 'info', eventType: 'group_invitation' })).toMatchObject({
      tone: 'group',
      status: null,
    });
    expect(
      getNotificationMeta({ ...base, type: 'expense', eventType: 'expense_added', actionUrl: '/member/expenses/e1' }),
    ).toMatchObject({
      tone: 'expense',
      actionLabel: 'View expense',
    });
    expect(getNotificationMeta({ ...base, type: 'reminder', eventType: 'settlement_reminder' })).toMatchObject({
      tone: 'reminder',
      status: 'Reminder',
    });
  });
});

describe('groupNotificationDay', () => {
  it('groups timestamps by local calendar day with Yesterday and This Week', () => {
    const now = new Date(2026, 11, 31, 10, 0, 0);
    expect(groupNotificationDay(new Date(2026, 11, 31, 0, 5).toISOString(), now)).toBe('Today');
    expect(groupNotificationDay(new Date(2026, 11, 30, 23, 55).toISOString(), now)).toBe('Yesterday');
    expect(groupNotificationDay(new Date(2026, 11, 30, 0, 1).toISOString(), now)).toBe('Yesterday');
    expect(groupNotificationDay(new Date(2026, 11, 28, 12, 0).toISOString(), now)).toBe('This Week');
    expect(groupNotificationDay(new Date(2026, 11, 24, 12, 0).toISOString(), now)).toBe('This Week');
    expect(groupNotificationDay(new Date(2026, 11, 23, 23, 59).toISOString(), now)).toBe('Earlier');
    expect(groupNotificationDay(new Date(2026, 10, 1, 12, 0).toISOString(), now)).toBe('Earlier');
  });

  it('puts invalid dates in Earlier and future dates in Today', () => {
    const now = new Date(2026, 11, 31, 10, 0, 0);
    expect(groupNotificationDay('not-a-date', now)).toBe('Earlier');
    expect(groupNotificationDay(new Date(2027, 0, 1, 9, 0).toISOString(), now)).toBe('Today');
  });
});

describe('isPaymentReportedNotification', () => {
  it('matches payment submitted events that have a payment id', () => {
    expect(isPaymentReportedNotification({ ...base, eventType: 'payment_submitted', relatedId: 'pay-1' })).toBe(true);
    expect(isPaymentReportedNotification({ ...base, eventType: 'payment_submitted', relatedId: null })).toBe(false);
    expect(isPaymentReportedNotification({ ...base, eventType: 'payment_confirmed', relatedId: 'pay-1' })).toBe(false);
  });

  describe('notificationDisplayBody', () => {
    it('does not present a settled payment as still awaiting confirmation', () => {
      const notification = {
        ...base,
        eventType: 'payment_submitted',
        relatedId: 'pay-1',
        body: 'For "Dinner" - awaiting your confirmation',
      };

      expect(notificationDisplayBody(notification, false)).toBe(
        'For "Dinner" - This payment is no longer awaiting confirmation.',
      );
      expect(notificationDisplayBody(notification, null)).toContain(
        'Payment confirmation status could not be verified.',
      );
      expect(notificationDisplayBody(notification, true)).toBe(notification.body);
      expect(getNotificationMeta(notification, false).status).toBeNull();
    });
  });
});

describe('formatNotificationTime', () => {
  it('returns a safe empty string for invalid dates', () => {
    expect(formatNotificationTime('bad-date')).toBe('');
  });
});

describe('safeActionUrl', () => {
  it('allows only member routes', () => {
    expect(safeActionUrl({ ...base, actionUrl: '/member/expenses/1' })).toBe('/member/expenses/1');
    expect(safeActionUrl({ ...base, actionUrl: 'https://evil.example/x' })).toBeNull();
    expect(safeActionUrl({ ...base, actionUrl: '/admin/users' })).toBeNull();
  });
});
