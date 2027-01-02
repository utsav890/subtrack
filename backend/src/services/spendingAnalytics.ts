import { prisma } from '../config/prisma';
import { ApiError } from '../utils/errors';
import { fromPaise, toPaise } from '../utils/currency';
import { assertTimezoneOffset, currentMonthKey, resolveMonthRange } from './monthlyActivity';

/**
 * Spending analytics for the Activity page.
 *
 * Only valid expenses (not deleted, not reversed) in the user's active
 * non-trip groups are counted. Settlement transfers are never counted as
 * spending. Every amount is summed in integer paise.
 *
 * Missing history is reported separately from zero activity:
 * - hasActivity: the month has at least one valid expense row.
 * - hasEarlierHistory: valid expenses exist in the groups before this month.
 * Days with no rows inside a month that has activity are true zero days.
 * Days after "now" in the current month are marked isFuture and are not
 * treated as zero-activity days.
 */

export interface AnalyticsExpenseRow {
  id: string;
  title: string;
  amountPaise: number;
  category: string;
  date: Date | string;
  groupName?: string;
}

export interface DailySpend {
  date: string;
  amountPaise: number;
  amount: number;
  count: number;
  isFuture: boolean;
}

export interface CategorySpend {
  category: string;
  amountPaise: number;
  amount: number;
  percentage: number;
  count: number;
}

export interface AnalyticsExpenseItem {
  id: string;
  title: string;
  amountPaise: number;
  amount: number;
  category: string;
  date: string;
  groupName: string;
}

export interface SpendingAnalytics {
  month: string;
  periodStart: string;
  periodEnd: string;
  hasGroups: boolean;
  hasActivity: boolean;
  hasEarlierHistory: boolean;
  daysInMonth: number;
  days: DailySpend[];
  totalPaise: number;
  total: number;
  expenseCount: number;
  categories: CategorySpend[];
  expenses: AnalyticsExpenseItem[];
}

function localDayKey(value: Date | string, timezoneOffsetMinutes: number): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const local = new Date(date.getTime() - timezoneOffsetMinutes * 60_000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, '0')}-${String(local.getUTCDate()).padStart(2, '0')}`;
}

/** Pure aggregation so the numbers can be tested without a database. */
export function buildSpendingAnalytics(params: {
  month: string;
  year: number;
  monthNumber: number;
  timezoneOffsetMinutes: number;
  rows: AnalyticsExpenseRow[];
  hasGroups: boolean;
  hasEarlierHistory: boolean;
  now?: Date;
}): SpendingAnalytics {
  const { year, monthNumber, timezoneOffsetMinutes } = params;
  const now = params.now ?? new Date();
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const periodStart = new Date(Date.UTC(year, monthNumber - 1, 1) + timezoneOffsetMinutes * 60_000);
  const periodEnd = new Date(Date.UTC(year, monthNumber, 1) + timezoneOffsetMinutes * 60_000);
  const todayKey = localDayKey(now, timezoneOffsetMinutes);

  const dayTotals = new Map<string, { paise: number; count: number }>();
  const categoryTotals = new Map<string, { paise: number; count: number }>();
  let totalPaise = 0;

  const expenses: AnalyticsExpenseItem[] = [];
  for (const row of params.rows) {
    const date = row.date instanceof Date ? row.date : new Date(row.date);
    if (Number.isNaN(date.getTime())) continue;
    const paise = Math.max(0, Math.round(Number(row.amountPaise) || 0));
    if (paise <= 0) continue;
    const key = localDayKey(date, timezoneOffsetMinutes);
    if (!key) continue;
    const day = dayTotals.get(key) ?? { paise: 0, count: 0 };
    day.paise += paise;
    day.count += 1;
    dayTotals.set(key, day);
    const category = String(row.category || 'other').toLowerCase();
    const cat = categoryTotals.get(category) ?? { paise: 0, count: 0 };
    cat.paise += paise;
    cat.count += 1;
    categoryTotals.set(category, cat);
    totalPaise += paise;
    expenses.push({
      id: String(row.id),
      title: String(row.title || 'Expense'),
      amountPaise: paise,
      amount: Number(fromPaise(paise)),
      category,
      date: date.toISOString(),
      groupName: row.groupName || 'Group',
    });
  }

  expenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const days: DailySpend[] = [];
  for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
    const key = `${year}-${String(monthNumber).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;
    const totals = dayTotals.get(key) ?? { paise: 0, count: 0 };
    days.push({
      date: key,
      amountPaise: totals.paise,
      amount: Number(fromPaise(totals.paise)),
      count: totals.count,
      isFuture: Boolean(todayKey && key > todayKey),
    });
  }

  const categories: CategorySpend[] = Array.from(categoryTotals.entries())
    .map(([category, totals]) => ({
      category,
      amountPaise: totals.paise,
      amount: Number(fromPaise(totals.paise)),
      percentage: totalPaise > 0 ? Math.round((totals.paise / totalPaise) * 1000) / 10 : 0,
      count: totals.count,
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category));

  return {
    month: params.month,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    hasGroups: params.hasGroups,
    hasActivity: expenses.length > 0,
    hasEarlierHistory: params.hasEarlierHistory,
    daysInMonth,
    days,
    totalPaise,
    total: Number(fromPaise(totalPaise)),
    expenseCount: expenses.length,
    categories,
    expenses,
  };
}

export async function getSpendingAnalytics(params: {
  userId: string;
  month?: string;
  timezoneOffsetMinutes?: number;
  now?: Date;
}): Promise<SpendingAnalytics> {
  const now = params.now ?? new Date();
  const offset = params.timezoneOffsetMinutes ?? 0;
  assertTimezoneOffset(offset);
  const monthInput =
    params.month && params.month.trim() ? params.month.trim() : currentMonthKey(offset, now);
  const range = resolveMonthRange(monthInput, offset);
  if (range.start.getTime() > now.getTime()) {
    throw ApiError.badRequest('Future months are not available');
  }

  const memberships = await prisma.groupMember.findMany({
    where: { userId: params.userId, status: 'ACTIVE', group: { isTrip: false } },
    select: { groupId: true },
  });
  const groupIds = Array.from(new Set(memberships.map((membership) => membership.groupId)));

  if (groupIds.length === 0) {
    return buildSpendingAnalytics({
      month: range.month,
      year: range.year,
      monthNumber: range.monthNumber,
      timezoneOffsetMinutes: offset,
      rows: [],
      hasGroups: false,
      hasEarlierHistory: false,
      now,
    });
  }

  const [rows, earlierCount] = await Promise.all([
    prisma.expense.findMany({
      where: {
        groupId: { in: groupIds },
        deletedAt: null,
        reversedAt: null,
        date: { gte: range.start, lt: range.end },
      },
      orderBy: { date: 'asc' },
      select: {
        id: true,
        title: true,
        amount: true,
        category: true,
        date: true,
        group: { select: { name: true } },
      },
    }),
    prisma.expense.count({
      where: {
        groupId: { in: groupIds },
        deletedAt: null,
        reversedAt: null,
        date: { lt: range.start },
      },
    }),
  ]);

  return buildSpendingAnalytics({
    month: range.month,
    year: range.year,
    monthNumber: range.monthNumber,
    timezoneOffsetMinutes: offset,
    hasGroups: true,
    hasEarlierHistory: earlierCount > 0,
    now,
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      amountPaise: toPaise(row.amount),
      category: String(row.category || 'OTHER'),
      date: row.date,
      groupName: row.group?.name,
    })),
  });
}
