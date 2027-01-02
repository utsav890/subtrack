import { prisma } from '../config/prisma';
import { fromPaise, toPaise } from '../utils/currency';

/**
 * Smart financial insights for the member dashboard.
 *
 * All money is handled in paise integers to keep precision safe. The inputs
 * are authoritative rows only:
 * - shareRows: the user's ExpenseShare rows on valid (not deleted, not
 *   reversed) expenses in their active non-trip groups.
 * - personalRows: the user's own PersonalExpense rows.
 * - totalPaidPaise: sum of valid group expenses paid (fronted) by the user.
 *
 * Settlement transfers are never part of spending. Personal expense share
 * (share of group expenses) and total paid by the user are tracked as two
 * separate metrics and are never combined. Missing history is reported as
 * "no data" and is never estimated.
 */

const HISTORY_MONTHS = 6;

export interface ShareRowInput {
  amountPaise: number;
  category: string;
  date: Date | string;
}

export interface PersonalRowInput {
  amountPaise: number;
  category: string;
  date: Date | string;
}

export interface MemberInsights {
  month: string;
  previousMonth: string;
  currency: string;
  daysElapsed: number;
  daysInMonth: number;
  current: {
    personalSharePaise: number;
    personalShare: number;
    totalPaidPaise: number;
    totalPaid: number;
    personalExpensesPaise: number;
    personalExpenses: number;
    totalSpendingPaise: number;
    totalSpending: number;
  };
  previous: {
    hasData: boolean;
    personalSharePaise: number;
    personalShare: number;
    personalExpensesPaise: number;
    personalExpenses: number;
    totalSpendingPaise: number;
    totalSpending: number;
  };
  categories: Array<{
    category: string;
    amountPaise: number;
    amount: number;
    percentage: number;
  }>;
  weekly: Array<{
    week: number;
    start: string;
    end: string;
    amountPaise: number;
    amount: number;
  }>;
  monthly: Array<{
    month: string;
    amountPaise: number;
    amount: number;
  }>;
  averageDailyPaise: number;
  averageDaily: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function toDate(value: Date | string): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function roundPercentage(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

export function buildMemberInsights(params: {
  now?: Date;
  shareRows: ShareRowInput[];
  personalRows: PersonalRowInput[];
  totalPaidPaise: number;
}): MemberInsights {
  const now = params.now ?? new Date();
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const currentKey = monthKey(now);
  const previousDate = new Date(Date.UTC(year, monthIndex - 1, 1));
  const previousKey = monthKey(previousDate);
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const daysElapsed = Math.min(daysInMonth, Math.max(1, now.getUTCDate()));

  // Build the rolling month list (oldest first, current last).
  const monthKeys: string[] = [];
  for (let offset = HISTORY_MONTHS - 1; offset >= 0; offset -= 1) {
    monthKeys.push(monthKey(new Date(Date.UTC(year, monthIndex - offset, 1))));
  }

  const monthlyShare = new Map<string, number>();
  const monthlyPersonal = new Map<string, number>();
  const categories = new Map<string, number>();
  const weeklyBuckets = new Map<number, number>();

  let currentSharePaise = 0;
  let currentPersonalPaise = 0;
  let previousSharePaise = 0;
  let previousPersonalPaise = 0;
  let previousRowCount = 0;

  for (const row of params.shareRows) {
    const date = toDate(row.date);
    if (!date) continue;
    const key = monthKey(date);
    if (!monthKeys.includes(key)) continue;
    const paise = Math.max(0, Math.round(Number(row.amountPaise) || 0));
    if (paise <= 0) continue;
    monthlyShare.set(key, (monthlyShare.get(key) ?? 0) + paise);
    if (key === currentKey) {
      currentSharePaise += paise;
      const category = String(row.category || 'other').toLowerCase();
      categories.set(category, (categories.get(category) ?? 0) + paise);
      const dayIndex = date.getUTCDate() - 1;
      const week = Math.floor(dayIndex / 7) + 1;
      weeklyBuckets.set(week, (weeklyBuckets.get(week) ?? 0) + paise);
    } else if (key === previousKey) {
      previousSharePaise += paise;
      previousRowCount += 1;
    }
  }

  for (const row of params.personalRows) {
    const date = toDate(row.date);
    if (!date) continue;
    const key = monthKey(date);
    if (!monthKeys.includes(key)) continue;
    const paise = Math.max(0, Math.round(Number(row.amountPaise) || 0));
    if (paise <= 0) continue;
    monthlyPersonal.set(key, (monthlyPersonal.get(key) ?? 0) + paise);
    if (key === currentKey) {
      currentPersonalPaise += paise;
      const category = String(row.category || 'other').toLowerCase();
      categories.set(category, (categories.get(category) ?? 0) + paise);
      const dayIndex = date.getUTCDate() - 1;
      const week = Math.floor(dayIndex / 7) + 1;
      weeklyBuckets.set(week, (weeklyBuckets.get(week) ?? 0) + paise);
    } else if (key === previousKey) {
      previousPersonalPaise += paise;
      previousRowCount += 1;
    }
  }

  const totalPaidPaise = Math.max(0, Math.round(Number(params.totalPaidPaise) || 0));
  const currentTotalPaise = currentSharePaise + currentPersonalPaise;
  const previousTotalPaise = previousSharePaise + previousPersonalPaise;

  const categoryRows = Array.from(categories.entries())
    .filter(([, paise]) => paise > 0)
    .map(([category, paise]) => ({
      category,
      amountPaise: paise,
      amount: Number(fromPaise(paise)),
      percentage: roundPercentage(paise, currentTotalPaise),
    }))
    .sort((a, b) => b.amountPaise - a.amountPaise || a.category.localeCompare(b.category));

  // Weekly buckets for the current month, only for weeks that have started.
  const weekly: MemberInsights['weekly'] = [];
  const totalWeeks = Math.ceil(daysInMonth / 7);
  for (let week = 1; week <= totalWeeks; week += 1) {
    const firstDay = (week - 1) * 7 + 1;
    if (firstDay > daysElapsed) break;
    const lastDay = Math.min(week * 7, daysInMonth);
    weekly.push({
      week,
      start: new Date(Date.UTC(year, monthIndex, firstDay)).toISOString(),
      end: new Date(Date.UTC(year, monthIndex, lastDay)).toISOString(),
      amountPaise: weeklyBuckets.get(week) ?? 0,
      amount: Number(fromPaise(weeklyBuckets.get(week) ?? 0)),
    });
  }

  const monthly = monthKeys.map((key) => {
    const paise = (monthlyShare.get(key) ?? 0) + (monthlyPersonal.get(key) ?? 0);
    return { month: key, amountPaise: paise, amount: Number(fromPaise(paise)) };
  });

  const averageDailyPaise = Math.round(currentTotalPaise / daysElapsed);

  return {
    month: currentKey,
    previousMonth: previousKey,
    currency: 'INR',
    daysElapsed,
    daysInMonth,
    current: {
      personalSharePaise: currentSharePaise,
      personalShare: Number(fromPaise(currentSharePaise)),
      totalPaidPaise,
      totalPaid: Number(fromPaise(totalPaidPaise)),
      personalExpensesPaise: currentPersonalPaise,
      personalExpenses: Number(fromPaise(currentPersonalPaise)),
      totalSpendingPaise: currentTotalPaise,
      totalSpending: Number(fromPaise(currentTotalPaise)),
    },
    previous: {
      hasData: previousRowCount > 0,
      personalSharePaise: previousSharePaise,
      personalShare: Number(fromPaise(previousSharePaise)),
      personalExpensesPaise: previousPersonalPaise,
      personalExpenses: Number(fromPaise(previousPersonalPaise)),
      totalSpendingPaise: previousTotalPaise,
      totalSpending: Number(fromPaise(previousTotalPaise)),
    },
    categories: categoryRows,
    weekly,
    monthly,
    averageDailyPaise,
    averageDaily: Number(fromPaise(averageDailyPaise)),
  };
}

/** Load the insight inputs for a user and return the computed insights. */
export async function getMemberInsights(params: {
  userId: string;
  memberIds: string[];
  now?: Date;
}): Promise<MemberInsights> {
  const now = params.now ?? new Date();
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const historyStart = new Date(Date.UTC(year, monthIndex - (HISTORY_MONTHS - 1), 1));
  const monthStart = new Date(Date.UTC(year, monthIndex, 1));
  const monthEnd = new Date(Date.UTC(year, monthIndex + 1, 1));

  if (params.memberIds.length === 0) {
    const [personalRows] = await Promise.all([
      prisma.personalExpense.findMany({
        where: { userId: params.userId, deletedAt: null, date: { gte: historyStart, lt: monthEnd } },
        select: { amountPaise: true, category: true, date: true },
      }),
    ]);
    return buildMemberInsights({
      now,
      shareRows: [],
      personalRows: personalRows.map((row) => ({
        amountPaise: Number(row.amountPaise),
        category: row.category,
        date: row.date,
      })),
      totalPaidPaise: 0,
    });
  }

  const [shareRows, paidRows, personalRows] = await Promise.all([
    prisma.expenseShare.findMany({
      where: {
        memberId: { in: params.memberIds },
        expense: { deletedAt: null, reversedAt: null, date: { gte: historyStart, lt: monthEnd } },
      },
      select: { amount: true, expense: { select: { category: true, date: true } } },
    }),
    prisma.expense.aggregate({
      where: {
        paidById: { in: params.memberIds },
        deletedAt: null,
        reversedAt: null,
        date: { gte: monthStart, lt: monthEnd },
      },
      _sum: { amount: true },
    }),
    prisma.personalExpense.findMany({
      where: { userId: params.userId, deletedAt: null, date: { gte: historyStart, lt: monthEnd } },
      select: { amountPaise: true, category: true, date: true },
    }),
  ]);

  const totalPaidPaise = toPaise(paidRows?._sum?.amount ?? 0);

  return buildMemberInsights({
    now,
    shareRows: shareRows.map((row) => ({
      amountPaise: toPaise(row.amount),
      category: row.expense?.category ?? 'OTHER',
      date: row.expense?.date ?? now,
    })),
    personalRows: personalRows.map((row) => ({
      amountPaise: Number(row.amountPaise),
      category: row.category,
      date: row.date,
    })),
    totalPaidPaise,
  });
}
