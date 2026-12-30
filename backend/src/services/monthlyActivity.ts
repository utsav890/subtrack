import { prisma } from '../config/prisma';
import { ApiError } from '../utils/errors';
import { fromPaise, toPaise } from '../utils/currency';

/**
 * Monthly Activity Summary.
 *
 * Computes the selected calendar month for the authenticated user from the
 * authoritative financial tables:
 * - Total expenses: valid (not deleted, not reversed) expenses in the user's
 *   active groups, attributed by the expense date.
 * - Money received / paid: CONFIRMED settlement payments in the month that
 *   involve the user's own group membership. Payments are attributed by the
 *   confirmation timestamp (fallback paidAt for legacy confirmed rows).
 * - Settlement rows themselves are never counted as expenses, and rejected,
 *   pending, deleted and reversed records are excluded.
 *
 * The month boundaries are local calendar boundaries in the caller's timezone.
 * `timezoneOffsetMinutes` uses the JavaScript `Date.getTimezoneOffset()`
 * convention (UTC minus local time in minutes, for example -330 for IST).
 */

export interface MonthRange {
  month: string;
  year: number;
  monthNumber: number;
  start: Date;
  end: Date;
}

export interface MonthlyActivitySummary {
  month: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  totalExpensesPaise: number;
  totalExpenses: number;
  moneyReceivedPaise: number;
  moneyReceived: number;
  moneyPaidPaise: number;
  moneyPaid: number;
  expenseCount: number;
  receivedPaymentCount: number;
  paidPaymentCount: number;
  transactionCount: number;
}

const MAX_TIMEZONE_OFFSET_MINUTES = 840;

export function assertTimezoneOffset(timezoneOffsetMinutes: number): void {
  if (
    !Number.isInteger(timezoneOffsetMinutes) ||
    timezoneOffsetMinutes < -MAX_TIMEZONE_OFFSET_MINUTES ||
    timezoneOffsetMinutes > MAX_TIMEZONE_OFFSET_MINUTES
  ) {
    throw ApiError.badRequest('timezoneOffset must be an integer between -840 and 840');
  }
}

export function resolveMonthRange(monthInput: string, timezoneOffsetMinutes = 0): MonthRange {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthInput);
  if (!match) {
    throw ApiError.badRequest('Month must use the YYYY-MM format');
  }
  assertTimezoneOffset(timezoneOffsetMinutes);

  const year = Number(match[1]);
  const monthNumber = Number(match[2]);
  const offsetMs = timezoneOffsetMinutes * 60_000;
  const start = new Date(Date.UTC(year, monthNumber - 1, 1, 0, 0, 0, 0) + offsetMs);
  const end = new Date(Date.UTC(year, monthNumber, 1, 0, 0, 0, 0) + offsetMs);

  return {
    month: `${match[1]}-${match[2]}`,
    year,
    monthNumber,
    start,
    end,
  };
}

export function currentMonthKey(timezoneOffsetMinutes = 0, now = new Date()): string {
  assertTimezoneOffset(timezoneOffsetMinutes);
  // local = UTC - offset
  const local = new Date(now.getTime() - timezoneOffsetMinutes * 60_000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
}

export interface MonthlyPaymentRow {
  id: string;
  amount: unknown;
  status?: string | null;
  confirmedAt?: Date | string | null;
  paidAt?: Date | string | null;
  settlement: {
    fromMemberId: string;
    toMemberId: string;
    groupId?: string;
    expenseId?: string | null;
    expense?: { deletedAt?: Date | string | null; reversedAt?: Date | string | null } | null;
  } | null;
}

export interface PaymentSummaryTotals {
  moneyReceivedPaise: number;
  moneyPaidPaise: number;
  receivedPaymentCount: number;
  paidPaymentCount: number;
  paymentTransactionCount: number;
}

function withinRange(value: Date | string | null | undefined, range: MonthRange): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return false;
  return time >= range.start.getTime() && time < range.end.getTime();
}

/**
 * Pure aggregation over payment rows. The Prisma query already applies the
 * same filters; this function re-checks them so duplicate rows, non-confirmed
 * payments, deleted/reversed expenses and out-of-range dates can never be
 * counted, even if a caller passes unfiltered rows.
 */
export function summarizeConfirmedPayments(
  payments: MonthlyPaymentRow[],
  memberIds: Set<string>,
  groupIds: Set<string>,
  range: MonthRange,
): PaymentSummaryTotals {
  let moneyReceivedPaise = 0;
  let moneyPaidPaise = 0;
  let receivedPaymentCount = 0;
  let paidPaymentCount = 0;
  let paymentTransactionCount = 0;
  const seenPaymentIds = new Set<string>();

  for (const payment of payments) {
    if (!payment || !payment.settlement) continue;
    if (seenPaymentIds.has(payment.id)) continue;
    seenPaymentIds.add(payment.id);

    if (payment.status !== 'CONFIRMED') continue;

    const settlement = payment.settlement;
    if (settlement.groupId && !groupIds.has(settlement.groupId)) continue;
    if (settlement.expense?.deletedAt || settlement.expense?.reversedAt) continue;

    const attributionDate = payment.confirmedAt ?? payment.paidAt;
    if (!withinRange(attributionDate, range)) continue;

    const isPayer = memberIds.has(settlement.fromMemberId);
    const isReceiver = memberIds.has(settlement.toMemberId);
    if (isPayer === isReceiver) continue;

    const paise = toPaise(payment.amount as any);
    if (paise <= 0) continue;

    if (isReceiver) {
      moneyReceivedPaise += paise;
      receivedPaymentCount += 1;
      paymentTransactionCount += 1;
    } else {
      moneyPaidPaise += paise;
      paidPaymentCount += 1;
      paymentTransactionCount += 1;
    }
  }

  return {
    moneyReceivedPaise,
    moneyPaidPaise,
    receivedPaymentCount,
    paidPaymentCount,
    paymentTransactionCount,
  };
}

function emptySummary(range: MonthRange): MonthlyActivitySummary {
  return {
    month: range.month,
    periodStart: range.start.toISOString(),
    periodEnd: range.end.toISOString(),
    currency: 'INR',
    totalExpensesPaise: 0,
    totalExpenses: 0,
    moneyReceivedPaise: 0,
    moneyReceived: 0,
    moneyPaidPaise: 0,
    moneyPaid: 0,
    expenseCount: 0,
    receivedPaymentCount: 0,
    paidPaymentCount: 0,
    transactionCount: 0,
  };
}

export async function getMonthlyActivitySummary(
  userId: string,
  monthInput: string,
  timezoneOffsetMinutes = 0,
  now = new Date(),
): Promise<MonthlyActivitySummary> {
  const range = resolveMonthRange(monthInput, timezoneOffsetMinutes);

  if (range.start.getTime() > now.getTime()) {
    throw ApiError.badRequest('Future months are not available');
  }

  const memberships = await prisma.groupMember.findMany({
    where: { userId, status: 'ACTIVE', group: { isTrip: false } },
    select: { id: true, groupId: true },
  });

  const groupIds = Array.from(new Set(memberships.map((membership) => membership.groupId)));
  const memberIds = new Set(memberships.map((membership) => membership.id));
  if (groupIds.length === 0 || memberIds.size === 0) {
    return emptySummary(range);
  }

  const [expenseTotals, payments] = await Promise.all([
    prisma.expense.aggregate({
      where: {
        groupId: { in: groupIds },
        deletedAt: null,
        reversedAt: null,
        date: { gte: range.start, lt: range.end },
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.payment.findMany({
      where: {
        status: 'CONFIRMED',
        AND: [
          {
            OR: [
              { confirmedAt: { gte: range.start, lt: range.end } },
              { confirmedAt: null, paidAt: { gte: range.start, lt: range.end } },
            ],
          },
          {
            settlement: {
              groupId: { in: groupIds },
              OR: [
                { expenseId: null },
                { expense: { is: { deletedAt: null, reversedAt: null } } },
              ],
            },
          },
          {
            OR: [
              { settlement: { fromMemberId: { in: Array.from(memberIds) } } },
              { settlement: { toMemberId: { in: Array.from(memberIds) } } },
            ],
          },
        ],
      },
      select: {
        id: true,
        amount: true,
        status: true,
        confirmedAt: true,
        paidAt: true,
        settlement: {
          select: {
            fromMemberId: true,
            toMemberId: true,
            groupId: true,
            expenseId: true,
            expense: { select: { deletedAt: true, reversedAt: true } },
          },
        },
      },
    }),
  ]);

  const expensePaise = expenseTotals?._sum?.amount ? toPaise(expenseTotals._sum.amount as any) : 0;
  const expenseCount = expenseTotals?._count?._all ?? 0;
  const paymentTotals = summarizeConfirmedPayments(
    payments as unknown as MonthlyPaymentRow[],
    memberIds,
    new Set(groupIds),
    range,
  );

  return {
    month: range.month,
    periodStart: range.start.toISOString(),
    periodEnd: range.end.toISOString(),
    currency: 'INR',
    totalExpensesPaise: expensePaise,
    totalExpenses: fromPaise(expensePaise).toNumber(),
    moneyReceivedPaise: paymentTotals.moneyReceivedPaise,
    moneyReceived: fromPaise(paymentTotals.moneyReceivedPaise).toNumber(),
    moneyPaidPaise: paymentTotals.moneyPaidPaise,
    moneyPaid: fromPaise(paymentTotals.moneyPaidPaise).toNumber(),
    expenseCount,
    receivedPaymentCount: paymentTotals.receivedPaymentCount,
    paidPaymentCount: paymentTotals.paidPaymentCount,
    transactionCount: expenseCount + paymentTotals.paymentTransactionCount,
  };
}
