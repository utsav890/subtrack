import { describe, expect, it } from 'vitest';
import { getNotificationMeta, safeActionUrl } from './notificationMeta';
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

describe('safeActionUrl', () => {
  it('allows only member routes', () => {
    expect(safeActionUrl({ ...base, actionUrl: '/member/expenses/1' })).toBe('/member/expenses/1');
    expect(safeActionUrl({ ...base, actionUrl: 'https://evil.example/x' })).toBeNull();
    expect(safeActionUrl({ ...base, actionUrl: '/admin/users' })).toBeNull();
  });
});
