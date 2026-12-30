import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { prisma } from '../config/prisma';
import { createNotification, notifyExpenseEvent, notifyPaymentConfirmed } from './notifications';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, enumerable: true, writable: true, value });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

afterEach(() => {
  while (restorers.length > 0) restorers.pop()?.();
});

describe('notification service', () => {
  it('stores event metadata on a new notification', async () => {
    let createdData: any = null;
    replaceMethod(prisma.notification, 'findUnique', async () => null);
    replaceMethod(prisma.notification, 'create', async ({ data }: any) => {
      createdData = data;
      return { id: 'notif-1', ...data };
    });

    const result = await createNotification({
      userId: 'user-a',
      title: 'New expense: Dinner',
      body: 'Dinner was added',
      type: 'EXPENSE',
      relatedId: 'exp-1',
      eventType: 'expense_added',
      actionUrl: '/member/expenses/exp-1',
      groupId: 'group-1',
      dedupeKey: 'expense_added:exp-1:user-a',
    });

    assert.equal(result?.id, 'notif-1');
    assert.equal(createdData.eventType, 'expense_added');
    assert.equal(createdData.actionUrl, '/member/expenses/exp-1');
    assert.equal(createdData.groupId, 'group-1');
    assert.equal(createdData.dedupeKey, 'expense_added:exp-1:user-a');
  });

  it('prevents duplicate notifications for the same dedupe key', async () => {
    const existing = { id: 'existing-1', userId: 'user-a', dedupeKey: 'expense_added:exp-1:user-a' };
    let createCalls = 0;
    replaceMethod(prisma.notification, 'findUnique', async () => existing);
    replaceMethod(prisma.notification, 'create', async () => {
      createCalls += 1;
      const error: any = new Error('Unique constraint failed');
      error.code = 'P2002';
      throw error;
    });

    const result = await createNotification({
      userId: 'user-a',
      title: 'Duplicate attempt',
      body: 'Should not create',
      type: 'EXPENSE',
      eventType: 'expense_added',
      dedupeKey: 'expense_added:exp-1:user-a',
    });

    assert.equal(result, existing);
    assert.equal(createCalls, 1);
  });

  it('handles a unique-key race by returning the existing row', async () => {
    const existing = { id: 'existing-2', dedupeKey: 'race-key' };
    let lookups = 0;
    replaceMethod(prisma.notification, 'findUnique', async () => {
      lookups += 1;
      return existing;
    });
    replaceMethod(prisma.notification, 'create', async () => {
      const error: any = new Error('Unique constraint failed');
      error.code = 'P2002';
      throw error;
    });

    const result = await createNotification({
      userId: 'user-a',
      title: 'Race',
      body: 'Body',
      type: 'INFO',
      dedupeKey: 'race-key',
    });
    assert.equal(result, existing);
    assert.equal(lookups, 1);
  });

  it('respects the settlement reminder preference but not browser push for in-app events', async () => {
    let createCalls = 0;
    let preference = false;
    replaceMethod(prisma.user, 'findUnique', async () => ({
      notifySettlementReminders: preference,
      pushNotifications: false,
    }));
    replaceMethod(prisma.notification, 'findUnique', async () => null);
    replaceMethod(prisma.notification, 'create', async ({ data }: any) => {
      createCalls += 1;
      return { id: `notif-${createCalls}`, ...data };
    });

    const skipped = await createNotification({
      userId: 'user-a',
      title: 'Settlement reminder',
      body: 'You owe money',
      type: 'REMINDER',
      eventType: 'settlement_reminder',
    });
    assert.equal(skipped, null);
    assert.equal(createCalls, 0);

    preference = true;
    const reminder = await createNotification({
      userId: 'user-a',
      title: 'Settlement reminder',
      body: 'You owe money',
      type: 'REMINDER',
      eventType: 'settlement_reminder',
    });
    assert.equal(reminder?.id, 'notif-1');

    // Push preference is false, but in-app expense events must still be stored.
    const inApp = await createNotification({
      userId: 'user-a',
      title: 'Expense added',
      body: 'Dinner',
      type: 'EXPENSE',
      eventType: 'expense_added',
    });
    assert.equal(inApp?.id, 'notif-2');
  });

  it('creates one deduplicated notification per recipient and skips the actor', async () => {
    const calls: any[] = [];
    replaceMethod(prisma.notification, 'findUnique', async () => null);
    replaceMethod(prisma.notification, 'create', async ({ data }: any) => {
      calls.push(data);
      return { id: `notif-${calls.length}`, ...data };
    });

    await notifyExpenseEvent({
      eventType: 'expense_added',
      groupId: 'group-1',
      groupName: 'Flat',
      expenseId: 'exp-1',
      expenseTitle: 'Dinner',
      amountPaise: 12345,
      actorName: 'A',
      recipientUserIds: ['user-a', 'user-b', 'user-b', 'user-c'],
      dedupeId: 'exp-1',
    });

    assert.deepEqual(calls.map((call) => call.userId), ['user-a', 'user-b', 'user-c']);
    assert.ok(calls.every((call) => call.dedupeKey.startsWith('expense_added:exp-1:')));
    assert.ok(calls.every((call) => call.actionUrl === '/member/expenses/exp-1'));
    assert.ok(calls.every((call) => call.eventType === 'expense_added'));
  });

  it('maps payment confirmation to payment_confirmed notifications', async () => {
    let createdData: any = null;
    replaceMethod(prisma.notification, 'findUnique', async () => null);
    replaceMethod(prisma.notification, 'create', async ({ data }: any) => {
      createdData = data;
      return { id: 'notif-1', ...data };
    });

    await notifyPaymentConfirmed('user-a', 'B', 500, 'Dinner', 'pay-1', 'group-1');
    assert.equal(createdData.eventType, 'payment_confirmed');
    assert.equal(createdData.type, 'SETTLEMENT');
    assert.equal(createdData.dedupeKey, 'payment-confirmed:pay-1:user-a');
  });

  it('propagates storage failures so callers can handle them safely', async () => {
    replaceMethod(prisma.notification, 'findUnique', async () => null);
    replaceMethod(prisma.notification, 'create', async () => {
      throw new Error('database unavailable');
    });
    await assert.rejects(
      createNotification({ userId: 'user-a', title: 'T', body: 'B', type: 'INFO' }),
      /database unavailable/,
    );
  });
});
