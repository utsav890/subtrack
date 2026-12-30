import { prisma } from '../config/prisma';
import { fromPaise, toPaise } from '../utils/currency';

/**
 * Admin dashboard analytics.
 *
 * Every bucket is computed from authoritative database rows:
 * - Expense volume / count: valid expenses (not deleted, not reversed),
 *   attributed by the expense date.
 * - Settlement volume / count: CONFIRMED payments only, attributed by the
 *   confirmation date (confirmedAt, falling back to paidAt when an older row
 *   has no confirmation timestamp). Pending, awaiting, rejected, partial and
 *   reversed settlements never count. Settlements are never added to expense
 *   volume, so the two metrics are never double counted.
 * - User growth: users attributed by createdAt.
 * - Group growth: groups attributed by createdAt.
 * - Transaction count: valid expenses + confirmed payments in the month.
 * - hasData: false for buckets that end before the earliest recorded platform
 *   activity (missing history, not a real zero). true means the period is
 *   covered by recorded history, so zero values are real zero activity.
 */

export interface AdminAnalyticsBucket {
  month: string;
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
  hasData: boolean;
}

export interface AdminAnalyticsDayBucket {
  date: string;
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
  hasData: boolean;
}

export interface AdminAnalyticsRows {
  expenses: Array<{ date: Date | string | null; amount: unknown }>;
  /** Confirmed payments only. */
  payments: Array<{ date: Date | string | null; amount: unknown }>;
  users: Array<{ createdAt: Date | string | null }>;
  groups: Array<{ createdAt: Date | string | null }>;
  /** Earliest recorded platform activity. Buckets ending before it have no data. */
  historyStart?: Date | string | null;
}

export interface AnalyticsMonthBucket {
  month: string;
  start: Date;
  end: Date;
}

export interface AnalyticsDayBucket {
  date: string;
  start: Date;
  end: Date;
}

export const DEFAULT_ANALYTICS_MONTHS = 6;
export const MAX_ANALYTICS_MONTHS = 12;
export const DEFAULT_ANALYTICS_DAYS = 60;
export const MAX_ANALYTICS_DAYS = 60;

export function normalizeAnalyticsMonths(value: unknown): number {
  const parsed = parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_ANALYTICS_MONTHS;
  return Math.min(parsed, MAX_ANALYTICS_MONTHS);
}

export function normalizeAnalyticsDays(value: unknown): number {
  const parsed = parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_ANALYTICS_DAYS;
  return Math.min(parsed, MAX_ANALYTICS_DAYS);
}

export function buildMonthBuckets(months: number, now = new Date()): AnalyticsMonthBucket[] {
  const buckets: AnalyticsMonthBucket[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset + 1, 1));
    const month = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`;
    buckets.push({ month, start, end });
  }
  return buckets;
}

export function buildDayBuckets(days: number, now = new Date()): AnalyticsDayBucket[] {
  const buckets: AnalyticsDayBucket[] = [];
  const todayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const start = new Date(todayStart - offset * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const date = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, '0')}-${String(start.getUTCDate()).padStart(2, '0')}`;
    buckets.push({ date, start, end });
  }
  return buckets;
}

function bucketIndex(
  value: Date | string | null | undefined,
  buckets: Array<{ start: Date; end: Date }>,
): number {
  if (!value) return -1;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return -1;
  return buckets.findIndex((bucket) => time >= bucket.start.getTime() && time < bucket.end.getTime());
}

interface PeriodValues {
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
  hasData: boolean;
}

/**
 * Pure aggregation over already-filtered rows. Out-of-range rows are ignored.
 * Amounts are summed in integer paise to avoid floating point drift.
 */
function summarizePeriods(
  rows: AdminAnalyticsRows,
  buckets: Array<{ start: Date; end: Date }>,
): PeriodValues[] {
  const expensePaise = buckets.map(() => 0);
  const expenseCount = buckets.map(() => 0);
  const paymentPaise = buckets.map(() => 0);
  const paymentCount = buckets.map(() => 0);
  const newUsers = buckets.map(() => 0);
  const newGroups = buckets.map(() => 0);

  for (const expense of rows.expenses) {
    const index = bucketIndex(expense.date, buckets);
    if (index < 0) continue;
    let paise = 0;
    try {
      paise = toPaise(expense.amount as any);
    } catch {
      continue;
    }
    if (paise < 0) continue;
    expensePaise[index] += paise;
    expenseCount[index] += 1;
  }

  for (const payment of rows.payments) {
    const index = bucketIndex(payment.date, buckets);
    if (index < 0) continue;
    let paise = 0;
    try {
      paise = toPaise(payment.amount as any);
    } catch {
      continue;
    }
    if (paise < 0) continue;
    paymentPaise[index] += paise;
    paymentCount[index] += 1;
  }

  for (const user of rows.users) {
    const index = bucketIndex(user.createdAt, buckets);
    if (index >= 0) newUsers[index] += 1;
  }

  for (const group of rows.groups) {
    const index = bucketIndex(group.createdAt, buckets);
    if (index >= 0) newGroups[index] += 1;
  }

  const historyTime = rows.historyStart ? new Date(rows.historyStart).getTime() : NaN;
  const hasHistory = Number.isFinite(historyTime);

  return buckets.map((bucket, index) => ({
    expenseVolume: fromPaise(expensePaise[index]).toNumber(),
    expenseCount: expenseCount[index],
    settlementVolume: fromPaise(paymentPaise[index]).toNumber(),
    settlementCount: paymentCount[index],
    newUsers: newUsers[index],
    newGroups: newGroups[index],
    transactionCount: expenseCount[index] + paymentCount[index],
    // A bucket that ends before recorded history starts has no data.
    hasData: hasHistory && bucket.end.getTime() > historyTime,
  }));
}

export function summarizeMonthlyAnalytics(
  rows: AdminAnalyticsRows,
  buckets: AnalyticsMonthBucket[],
): AdminAnalyticsBucket[] {
  const values = summarizePeriods(rows, buckets);
  return buckets.map((bucket, index) => ({
    month: bucket.month,
    ...values[index],
  }));
}

export function summarizeDailyAnalytics(
  rows: AdminAnalyticsRows,
  buckets: AnalyticsDayBucket[],
): AdminAnalyticsDayBucket[] {
  const values = summarizePeriods(rows, buckets);
  return buckets.map((bucket, index) => ({
    date: bucket.date,
    ...values[index],
  }));
}

async function loadHistoryStart(): Promise<Date | null> {
  const [firstExpense, firstPayment, firstUser, firstGroup] = await Promise.all([
    prisma.expense.findFirst({
      where: { deletedAt: null, reversedAt: null },
      orderBy: { date: 'asc' },
      select: { date: true },
    }),
    prisma.payment.findFirst({
      where: { status: 'CONFIRMED' },
      orderBy: { paidAt: 'asc' },
      select: { confirmedAt: true, paidAt: true },
    }),
    prisma.user.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.group.findFirst({ orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
  ]);

  const candidates = [
    firstExpense?.date,
    firstPayment?.paidAt ?? firstPayment?.confirmedAt,
    firstUser?.createdAt,
    firstGroup?.createdAt,
  ]
    .filter((value): value is Date => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter((time) => Number.isFinite(time));

  if (candidates.length === 0) return null;
  return new Date(Math.min(...candidates));
}

function confirmedPaymentWhere(start: Date, end: Date) {
  return {
    status: 'CONFIRMED' as const,
    settlement: { group: { isTrip: false } },
    OR: [
      { confirmedAt: { gte: start, lt: end } },
      { confirmedAt: null, paidAt: { gte: start, lt: end } },
    ],
  };
}

function paymentDate(payment: { confirmedAt?: Date | null; paidAt?: Date | null }): Date | null {
  return payment.confirmedAt ?? payment.paidAt ?? null;
}

export async function getAdminMonthlyAnalytics(
  monthsInput: unknown,
  now = new Date(),
): Promise<AdminAnalyticsBucket[]> {
  const months = normalizeAnalyticsMonths(monthsInput);
  const buckets = buildMonthBuckets(months, now);
  const rangeStart = buckets[0].start;
  const rangeEnd = buckets[buckets.length - 1].end;

  const [expenses, payments, users, groups, historyStart] = await Promise.all([
    prisma.expense.findMany({
      where: {
        deletedAt: null,
        reversedAt: null,
        group: { isTrip: false },
        date: { gte: rangeStart, lt: rangeEnd },
      },
      select: { date: true, amount: true },
    }),
    prisma.payment.findMany({
      where: confirmedPaymentWhere(rangeStart, rangeEnd),
      select: { confirmedAt: true, paidAt: true, amount: true },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: { createdAt: true },
    }),
    prisma.group.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd }, isTrip: false },
      select: { createdAt: true },
    }),
    loadHistoryStart(),
  ]);

  return summarizeMonthlyAnalytics(
    {
      expenses,
      payments: payments.map((payment) => ({ date: paymentDate(payment), amount: payment.amount })),
      users,
      groups,
      historyStart,
    },
    buckets,
  );
}

export async function getAdminDailyAnalytics(
  daysInput: unknown,
  now = new Date(),
): Promise<AdminAnalyticsDayBucket[]> {
  const days = normalizeAnalyticsDays(daysInput);
  const buckets = buildDayBuckets(days, now);
  const rangeStart = buckets[0].start;
  const rangeEnd = buckets[buckets.length - 1].end;

  const [expenses, payments, users, groups, historyStart] = await Promise.all([
    prisma.expense.findMany({
      where: {
        deletedAt: null,
        reversedAt: null,
        group: { isTrip: false },
        date: { gte: rangeStart, lt: rangeEnd },
      },
      select: { date: true, amount: true },
    }),
    prisma.payment.findMany({
      where: confirmedPaymentWhere(rangeStart, rangeEnd),
      select: { confirmedAt: true, paidAt: true, amount: true },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: { createdAt: true },
    }),
    prisma.group.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd }, isTrip: false },
      select: { createdAt: true },
    }),
    loadHistoryStart(),
  ]);

  return summarizeDailyAnalytics(
    {
      expenses,
      payments: payments.map((payment) => ({ date: paymentDate(payment), amount: payment.amount })),
      users,
      groups,
      historyStart,
    },
    buckets,
  );
}
