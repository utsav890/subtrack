import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterEach, describe, it } from 'node:test';
import { config } from '../config/env';
import { prisma } from '../config/prisma';
import { errorHandler } from '../utils/errors';
import { calculateGroupFinancials } from '../services/financialEngine';
import {
  currentMonthKey,
  resolveMonthRange,
  type MonthlyActivitySummary,
} from '../services/monthlyActivity';
import financialRouter from './financial';

const restorers: Array<() => void> = [];

function replaceMethod(target: object, key: string, value: unknown) {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
  restorers.push(() => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  });
}

function restoreMethods() {
  while (restorers.length > 0) restorers.pop()?.();
}

afterEach(restoreMethods);

interface MembershipFixture {
  id: string;
  groupId: string;
}

interface PaymentFixture {
  id: string;
  amount: string | number;
  status: string;
  confirmedAt?: string | null;
  paidAt?: string | null;
  settlement: {
    fromMemberId: string;
    toMemberId: string;
    groupId: string;
    expenseId?: string | null;
    expense?: { deletedAt?: string | null; reversedAt?: string | null } | null;
  } | null;
}

interface SummaryRequestOptions {
  query?: string;
  memberships?: MembershipFixture[];
  expenseAmount?: string | number | null;
  expenseCount?: number;
  payments?: PaymentFixture[];
  now?: string;
  authenticated?: boolean;
}

async function requestMonthlySummary(options: SummaryRequestOptions = {}) {
  const authUser = {
    id: 'user-a',
    email: 'a@example.com',
    name: 'Member A',
    role: 'MEMBER',
    avatarUrl: null,
    emailVerified: true,
    tokenVersion: 0,
    themePreference: 'LIGHT',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  let expenseAggregateArgs: any;
  let paymentFindManyArgs: any;

  replaceMethod(prisma.user, 'findUnique', async () => authUser);
  replaceMethod(prisma.groupMember, 'findMany', async () => options.memberships ?? []);
  replaceMethod(prisma.expense, 'aggregate', async (args: any) => {
    expenseAggregateArgs = args;
    return {
      _sum: { amount: options.expenseAmount === undefined ? null : options.expenseAmount },
      _count: { _all: options.expenseCount ?? 0 },
    };
  });
  replaceMethod(prisma.payment, 'findMany', async (args: any) => {
    paymentFindManyArgs = args;
    return options.payments ?? [];
  });

  const app = express();
  app.use(express.json());
  app.use('/financial', financialRouter);
  app.use(errorHandler);
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a TCP port');

  try {
    const headers: Record<string, string> = {};
    if (options.authenticated !== false) {
      const token = jwt.sign(
        { userId: authUser.id, email: authUser.email, role: authUser.role, tokenVersion: 0 },
        config.jwtSecret,
        { expiresIn: '1m' },
      );
      headers.Authorization = `Bearer ${token}`;
    }
    const query = options.query ? `?${options.query}` : '';
    const response = await fetch(`http://127.0.0.1:${address.port}/financial/monthly-activity${query}`, {
      headers,
    });
    const body = await response.json() as MonthlyActivitySummary & { error?: string };
    return { status: response.status, body, expenseAggregateArgs, paymentFindManyArgs };
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    restoreMethods();
  }
}

const USER_MEMBERSHIP_A: MembershipFixture = { id: 'mem-a', groupId: 'group-1' };
const USER_MEMBERSHIP_B: MembershipFixture = { id: 'mem-c', groupId: 'group-2' };
const OTHER_MEMBER = { id: 'mem-b', groupId: 'group-1' };
const OTHER_MEMBER_B = { id: 'mem-d', groupId: 'group-2' };

function confirmedPayment(overrides: Partial<PaymentFixture> = {}): PaymentFixture {
  return {
    id: 'pay-1',
    amount: '49.00',
    status: 'CONFIRMED',
    confirmedAt: '2026-12-10T10:00:00.000Z',
    paidAt: '2026-12-09T10:00:00.000Z',
    settlement: {
      fromMemberId: OTHER_MEMBER.id,
      toMemberId: USER_MEMBERSHIP_A.id,
      groupId: 'group-1',
      expenseId: 'exp-1',
      expense: { deletedAt: null, reversedAt: null },
    },
    ...overrides,
  };
}

describe('monthly activity calendar boundaries', () => {
  it('uses local calendar boundaries for the caller timezone (IST)', () => {
    const range = resolveMonthRange('2026-12', -330);
    // 1 Dec 2026 00:00 IST = 30 Nov 2026 18:30 UTC
    assert.equal(range.start.toISOString(), '2026-11-30T18:30:00.000Z');
    assert.equal(range.end.toISOString(), '2026-12-31T18:30:00.000Z');
  });

  it('uses UTC boundaries when the timezone offset is zero', () => {
    const range = resolveMonthRange('2026-12', 0);
    assert.equal(range.start.toISOString(), '2026-12-01T00:00:00.000Z');
    assert.equal(range.end.toISOString(), '2027-01-01T00:00:00.000Z');
  });

  it('derives the current month in the caller timezone', () => {
    const instant = new Date('2026-12-31T20:00:00.000Z');
    assert.equal(currentMonthKey(0, instant), '2026-12');
    // 2026-12-31T20:00Z is 2027-01-01 01:30 IST
    assert.equal(currentMonthKey(-330, instant), '2027-01');
  });

  it('rejects invalid month formats and timezone offsets', async () => {
    const badMonth = await requestMonthlySummary({ query: 'month=2026-13' });
    assert.equal(badMonth.status, 400);

    const badOffset = await requestMonthlySummary({ query: 'month=2026-12&timezoneOffset=900' });
    assert.equal(badOffset.status, 400);
  });

  it('requires authentication', async () => {
    const result = await requestMonthlySummary({ query: 'month=2026-12', authenticated: false });
    assert.equal(result.status, 401);
  });

  it('rejects future months', async () => {
    const result = await requestMonthlySummary({ query: 'month=2099-01' });
    assert.equal(result.status, 400);
    assert.match(result.body.error ?? '', /Future months/);
  });
});

describe('GET /financial/monthly-activity', () => {
  it('returns zeros for the current month with no activity', async () => {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const result = await requestMonthlySummary({ query: `month=${month}&timezoneOffset=${now.getTimezoneOffset()}` });

    assert.equal(result.status, 200);
    assert.equal(result.body.month, month);
    assert.equal(result.body.totalExpensesPaise, 0);
    assert.equal(result.body.moneyReceivedPaise, 0);
    assert.equal(result.body.moneyPaidPaise, 0);
    assert.equal(result.body.transactionCount, 0);
    assert.equal(result.body.expenseCount, 0);
  });

  it('returns zeros when the user has no active group membership and skips data queries', async () => {
    const result = await requestMonthlySummary({ query: 'month=2026-12&timezoneOffset=0', memberships: [] });

    assert.equal(result.status, 200);
    assert.equal(result.body.transactionCount, 0);
    assert.equal(result.expenseAggregateArgs, undefined);
    assert.equal(result.paymentFindManyArgs, undefined);
  });

  it('counts valid expenses only and does not create settlements or double count', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      expenseAmount: '1250.50',
      expenseCount: 2,
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.totalExpensesPaise, 125050);
    assert.equal(result.body.totalExpenses, 1250.5);
    assert.equal(result.body.expenseCount, 2);
    assert.equal(result.body.moneyReceivedPaise, 0);
    assert.equal(result.body.moneyPaidPaise, 0);
    assert.equal(result.body.transactionCount, 2);

    // Expense query enforces valid records and month boundaries in the database.
    assert.deepEqual(result.expenseAggregateArgs.where, {
      groupId: { in: ['group-1'] },
      deletedAt: null,
      reversedAt: null,
      date: {
        gte: new Date('2026-12-01T00:00:00.000Z'),
        lt: new Date('2027-01-01T00:00:00.000Z'),
      },
    });
    assert.equal(result.expenseAggregateArgs._sum.amount, true);
    assert.equal(result.expenseAggregateArgs._count._all, true);
  });

  it('counts confirmed settlement payments received by the current user', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      payments: [confirmedPayment({ amount: '49.00' })],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.moneyReceivedPaise, 4900);
    assert.equal(result.body.moneyReceived, 49);
    assert.equal(result.body.receivedPaymentCount, 1);
    assert.equal(result.body.moneyPaidPaise, 0);
    assert.equal(result.body.totalExpensesPaise, 0);
    assert.equal(result.body.transactionCount, 1);
  });

  it('counts confirmed settlement payments paid by the current user', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      payments: [
        confirmedPayment({
          id: 'pay-paid',
          amount: '120.75',
          settlement: {
            fromMemberId: USER_MEMBERSHIP_A.id,
            toMemberId: OTHER_MEMBER.id,
            groupId: 'group-1',
            expenseId: 'exp-1',
            expense: { deletedAt: null, reversedAt: null },
          },
        }),
      ],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.moneyPaidPaise, 12075);
    assert.equal(result.body.moneyPaid, 120.75);
    assert.equal(result.body.paidPaymentCount, 1);
    assert.equal(result.body.moneyReceivedPaise, 0);
    assert.equal(result.body.transactionCount, 1);
  });

  it('counts both incoming and outgoing payments in different groups', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A, USER_MEMBERSHIP_B],
      expenseAmount: '300.00',
      expenseCount: 1,
      payments: [
        confirmedPayment({ id: 'pay-in', amount: '49.00' }),
        confirmedPayment({
          id: 'pay-out',
          amount: '80.25',
          settlement: {
            fromMemberId: USER_MEMBERSHIP_B.id,
            toMemberId: OTHER_MEMBER_B.id,
            groupId: 'group-2',
            expenseId: 'exp-2',
            expense: { deletedAt: null, reversedAt: null },
          },
        }),
      ],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.totalExpensesPaise, 30000);
    assert.equal(result.body.moneyReceivedPaise, 4900);
    assert.equal(result.body.moneyPaidPaise, 8025);
    assert.equal(result.body.receivedPaymentCount, 1);
    assert.equal(result.body.paidPaymentCount, 1);
    assert.equal(result.body.transactionCount, 3);
    assert.deepEqual(
      [...result.expenseAggregateArgs.where.groupId.in].sort(),
      ['group-1', 'group-2'],
    );
  });

  it('sums partial confirmed payments on the same settlement exactly', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      payments: [
        confirmedPayment({ id: 'pay-part-1', amount: '100.00', confirmedAt: '2026-12-05T08:00:00.000Z' }),
        confirmedPayment({
          id: 'pay-part-2',
          amount: '50.50',
          confirmedAt: '2026-12-20T08:00:00.000Z',
          paidAt: null, // legacy fallback: confirmedAt is still used
        }),
        // A second copy of the same payment row must not be counted twice.
        confirmedPayment({ id: 'pay-part-1', amount: '100.00', confirmedAt: '2026-12-05T08:00:00.000Z' }),
      ],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.moneyReceivedPaise, 15050);
    assert.equal(result.body.moneyReceived, 150.5);
    assert.equal(result.body.receivedPaymentCount, 2);
    assert.equal(result.body.transactionCount, 2);
  });

  it('excludes rejected, pending, deleted, reversed and unrelated payments', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      payments: [
        confirmedPayment({ id: 'valid', amount: '10.00' }),
        confirmedPayment({ id: 'rejected', amount: '99.00', status: 'REJECTED' }),
        confirmedPayment({ id: 'awaiting', amount: '88.00', status: 'AWAITING_CONFIRMATION' }),
        confirmedPayment({
          id: 'deleted-expense',
          amount: '77.00',
          settlement: {
            fromMemberId: OTHER_MEMBER.id,
            toMemberId: USER_MEMBERSHIP_A.id,
            groupId: 'group-1',
            expenseId: 'exp-deleted',
            expense: { deletedAt: '2026-12-02T00:00:00.000Z', reversedAt: null },
          },
        }),
        confirmedPayment({
          id: 'reversed-expense',
          amount: '66.00',
          settlement: {
            fromMemberId: OTHER_MEMBER.id,
            toMemberId: USER_MEMBERSHIP_A.id,
            groupId: 'group-1',
            expenseId: 'exp-reversed',
            expense: { deletedAt: null, reversedAt: '2026-12-03T00:00:00.000Z' },
          },
        }),
        confirmedPayment({
          id: 'between-other-members',
          amount: '55.00',
          settlement: {
            fromMemberId: 'mem-other-1',
            toMemberId: 'mem-other-2',
            groupId: 'group-1',
            expenseId: 'exp-other',
            expense: { deletedAt: null, reversedAt: null },
          },
        }),
        confirmedPayment({
          id: 'other-group',
          amount: '44.00',
          settlement: {
            fromMemberId: 'mem-x',
            toMemberId: 'mem-y',
            groupId: 'group-other',
            expenseId: 'exp-x',
            expense: { deletedAt: null, reversedAt: null },
          },
        }),
      ],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.moneyReceivedPaise, 1000);
    assert.equal(result.body.receivedPaymentCount, 1);
    assert.equal(result.body.transactionCount, 1);
  });

  it('respects timezone-aware month boundaries for payments and previous month navigation', async () => {
    const istPayments: PaymentFixture[] = [
      // 1 Dec 2026 00:30 IST → belongs to December
      confirmedPayment({ id: 'ist-dec', amount: '11.00', confirmedAt: '2026-11-30T19:00:00.000Z' }),
      // 30 Nov 2026 23:30 IST → belongs to November
      confirmedPayment({ id: 'ist-nov', amount: '22.00', confirmedAt: '2026-11-30T18:00:00.000Z' }),
    ];

    const december = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=-330',
      memberships: [USER_MEMBERSHIP_A],
      payments: istPayments,
    });
    assert.equal(december.status, 200);
    assert.equal(december.body.moneyReceivedPaise, 1100);
    assert.equal(december.body.receivedPaymentCount, 1);

    const november = await requestMonthlySummary({
      query: 'month=2026-11&timezoneOffset=-330',
      memberships: [USER_MEMBERSHIP_A],
      payments: istPayments,
    });
    assert.equal(november.status, 200);
    assert.equal(november.body.month, '2026-11');
    assert.equal(november.body.moneyReceivedPaise, 2200);
    assert.equal(november.body.receivedPaymentCount, 1);
    assert.deepEqual(november.expenseAggregateArgs.where.date, {
      gte: new Date('2026-10-31T18:30:00.000Z'),
      lt: new Date('2026-11-30T18:30:00.000Z'),
    });
  });

  it('uses confirmedAt for confirmed payments and paidAt only when confirmedAt is missing', async () => {
    const result = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [USER_MEMBERSHIP_A],
      payments: [
        // Paid in November, confirmed in December → December
        confirmedPayment({
          id: 'confirmed-in-dec',
          amount: '10.00',
          paidAt: '2026-11-29T10:00:00.000Z',
          confirmedAt: '2026-12-01T10:00:00.000Z',
        }),
        // Legacy confirmed row without confirmedAt → paidAt in December
        confirmedPayment({
          id: 'legacy-paid-in-dec',
          amount: '20.00',
          paidAt: '2026-12-15T10:00:00.000Z',
          confirmedAt: null,
        }),
        // confirmedAt in January → excluded from December
        confirmedPayment({
          id: 'confirmed-in-jan',
          amount: '30.00',
          paidAt: '2026-12-30T10:00:00.000Z',
          confirmedAt: '2027-01-01T10:00:00.000Z',
        }),
      ],
    });

    assert.equal(result.status, 200);
    assert.equal(result.body.moneyReceivedPaise, 3000);
    assert.equal(result.body.receivedPaymentCount, 2);
  });

  it('reconciles the summary against the financial engine totals for the same period', async () => {
    // One 900.00 expense split equally between two members: B owes A 450.00.
    // Two confirmed partial payments of 150.25 and 299.75 fully settle it.
    const engine = calculateGroupFinancials({
      groupId: 'group-1',
      groupName: 'Flatmates',
      members: [
        { id: 'mem-a', name: 'Member A', email: 'a@example.com' },
        { id: 'mem-b', name: 'Member B', email: 'b@example.com' },
      ],
      expenses: [
        {
          id: 'exp-1',
          groupId: 'group-1',
          amountPaise: 90000,
          paidById: 'mem-a',
          shares: [
            { memberId: 'mem-a', amountPaise: 45000 },
            { memberId: 'mem-b', amountPaise: 45000 },
          ],
        },
      ],
      payments: [
        {
          id: 'pay-1',
          expenseId: 'exp-1',
          fromMemberId: 'mem-b',
          toMemberId: 'mem-a',
          amountPaise: 15025,
          status: 'CONFIRMED',
        },
        {
          id: 'pay-2',
          expenseId: 'exp-1',
          fromMemberId: 'mem-b',
          toMemberId: 'mem-a',
          amountPaise: 29975,
          status: 'CONFIRMED',
        },
      ],
    });

    const receiver = engine.memberBalances.find((member) => member.memberId === 'mem-a')!;
    const payer = engine.memberBalances.find((member) => member.memberId === 'mem-b')!;
    assert.equal(receiver.totalReceivedPaise, 45000);
    assert.equal(payer.totalPaidOutPaise, 45000);
    assert.equal(engine.totalExpensesPaise, 90000);

    const summary = await requestMonthlySummary({
      query: 'month=2026-12&timezoneOffset=0',
      memberships: [{ id: 'mem-a', groupId: 'group-1' }],
      expenseAmount: '900.00',
      expenseCount: 1,
      payments: [
        confirmedPayment({ id: 'pay-1', amount: '150.25', confirmedAt: '2026-12-10T10:00:00.000Z' }),
        confirmedPayment({ id: 'pay-2', amount: '299.75', confirmedAt: '2026-12-20T10:00:00.000Z' }),
      ],
    });

    assert.equal(summary.status, 200);
    assert.equal(summary.body.totalExpensesPaise, engine.totalExpensesPaise);
    assert.equal(summary.body.moneyReceivedPaise, receiver.totalReceivedPaise);
    assert.equal(summary.body.transactionCount, 3);
  });
});
