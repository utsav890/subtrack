import { prisma } from '../config/prisma';
import { fromPaise, toPaise } from '../utils/currency';

/**
 * Admin dashboard monthly analytics.
 *
 * Every bucket is computed from authoritative database rows:
 * - Expense volume / count: valid expenses (not deleted, not reversed),
 *   attributed by the expense date.
 * - Settlement volume / count: settlement rows attributed by createdAt.
 *   Settlements are never added to expense volume, so the two metrics are
 *   never double counted.
 * - User growth: users attributed by createdAt.
 * - Group growth: groups attributed by createdAt.
 * - Transaction count: valid expenses + settlements created in the month.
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
}

export interface AdminAnalyticsRows {
  expenses: Array<{ date: Date | string | null; amount: unknown }>;
  settlements: Array<{ createdAt: Date | string | null; amount: unknown }>;
  users: Array<{ createdAt: Date | string | null }>;
  groups: Array<{ createdAt: Date | string | null }>;
}

export interface AnalyticsMonthBucket {
  month: string;
  start: Date;
  end: Date;
}

export const DEFAULT_ANALYTICS_MONTHS = 6;
export const MAX_ANALYTICS_MONTHS = 12;

export function normalizeAnalyticsMonths(value: unknown): number {
  const parsed = parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_ANALYTICS_MONTHS;
  return Math.min(parsed, MAX_ANALYTICS_MONTHS);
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

function bucketIndex(value: Date | string | null | undefined, buckets: AnalyticsMonthBucket[]): number {
  if (!value) return -1;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return -1;
  return buckets.findIndex((bucket) => time >= bucket.start.getTime() && time < bucket.end.getTime());
}

/**
 * Pure aggregation over already-filtered rows. Out-of-range rows are ignored.
 * Amounts are summed in integer paise to avoid floating point drift.
 */
export function summarizeMonthlyAnalytics(
  rows: AdminAnalyticsRows,
  buckets: AnalyticsMonthBucket[],
): AdminAnalyticsBucket[] {
  const expensePaise = buckets.map(() => 0);
  const expenseCount = buckets.map(() => 0);
  const settlementPaise = buckets.map(() => 0);
  const settlementCount = buckets.map(() => 0);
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

  for (const settlement of rows.settlements) {
    const index = bucketIndex(settlement.createdAt, buckets);
    if (index < 0) continue;
    let paise = 0;
    try {
      paise = toPaise(settlement.amount as any);
    } catch {
      continue;
    }
    if (paise < 0) continue;
    settlementPaise[index] += paise;
    settlementCount[index] += 1;
  }

  for (const user of rows.users) {
    const index = bucketIndex(user.createdAt, buckets);
    if (index >= 0) newUsers[index] += 1;
  }

  for (const group of rows.groups) {
    const index = bucketIndex(group.createdAt, buckets);
    if (index >= 0) newGroups[index] += 1;
  }

  return buckets.map((bucket, index) => ({
    month: bucket.month,
    expenseVolume: fromPaise(expensePaise[index]).toNumber(),
    expenseCount: expenseCount[index],
    settlementVolume: fromPaise(settlementPaise[index]).toNumber(),
    settlementCount: settlementCount[index],
    newUsers: newUsers[index],
    newGroups: newGroups[index],
    transactionCount: expenseCount[index] + settlementCount[index],
  }));
}

export async function getAdminMonthlyAnalytics(
  monthsInput: unknown,
  now = new Date(),
): Promise<AdminAnalyticsBucket[]> {
  const months = normalizeAnalyticsMonths(monthsInput);
  const buckets = buildMonthBuckets(months, now);
  const rangeStart = buckets[0].start;
  const rangeEnd = buckets[buckets.length - 1].end;

  const [expenses, settlements, users, groups] = await Promise.all([
    prisma.expense.findMany({
      where: {
        deletedAt: null,
        reversedAt: null,
        date: { gte: rangeStart, lt: rangeEnd },
      },
      select: { date: true, amount: true },
    }),
    prisma.settlement.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: { createdAt: true, amount: true },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: { createdAt: true },
    }),
    prisma.group.findMany({
      where: { createdAt: { gte: rangeStart, lt: rangeEnd } },
      select: { createdAt: true },
    }),
  ]);

  return summarizeMonthlyAnalytics({ expenses, settlements, users, groups }, buckets);
}
