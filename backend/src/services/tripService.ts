/**
 * Trip Mode pure domain helpers.
 *
 * Trips reuse the existing Group/Expense/Settlement engine. These functions
 * only derive lifecycle status and budget analytics from integer paise values.
 */

export type TripStatusValue = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';

export interface TripExpenseForBudget {
  id: string;
  category: string;
  amountPaise: number;
  date: Date | string;
  deletedAt?: Date | string | null;
  reversedAt?: Date | string | null;
  payers?: Array<{ memberId: string; amountPaise: number }>;
  paidById?: string;
}

export interface TripCategoryBreakdown {
  category: string;
  amountPaise: number;
  percentage: number;
}

export interface TripMemberSpending {
  memberId: string;
  amountPaise: number;
}

export interface TripDailySpending {
  date: string;
  amountPaise: number;
}

export interface TripBudgetAnalytics {
  totalBudgetPaise: number | null;
  totalSpentPaise: number;
  remainingPaise: number | null;
  utilizationPercent: number | null;
  warningLevel: 'NONE' | 'WARN_75' | 'WARN_90' | 'OVER_100';
  byCategory: TripCategoryBreakdown[];
  byMember: TripMemberSpending[];
  dailyTrend: TripDailySpending[];
}

export function resolveTripStatus(
  storedStatus: TripStatusValue,
  startDate: Date | string,
  endDate: Date | string,
  now = new Date(),
): TripStatusValue {
  if (storedStatus === 'COMPLETED' || storedStatus === 'ARCHIVED') return storedStatus;
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return storedStatus;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  if (today > endDay) return 'COMPLETED';
  if (today >= startDay) return 'ACTIVE';
  return 'UPCOMING';
}

export function computeTripBudget(
  expenses: TripExpenseForBudget[],
  budgetPaise: number | null | undefined,
): TripBudgetAnalytics {
  const active = expenses.filter((expense) => !expense.deletedAt && !expense.reversedAt);
  const totalSpentPaise = active.reduce((sum, expense) => sum + expense.amountPaise, 0);

  const categoryMap = new Map<string, number>();
  const memberMap = new Map<string, number>();
  const dailyMap = new Map<string, number>();

  for (const expense of active) {
    const category = String(expense.category || 'OTHER').toUpperCase();
    categoryMap.set(category, (categoryMap.get(category) ?? 0) + expense.amountPaise);

    const payers = expense.payers && expense.payers.length > 0
      ? expense.payers
      : [{ memberId: expense.paidById ?? '', amountPaise: expense.amountPaise }];
    for (const payer of payers) {
      if (!payer.memberId) continue;
      memberMap.set(payer.memberId, (memberMap.get(payer.memberId) ?? 0) + payer.amountPaise);
    }

    const parsed = new Date(expense.date);
    if (!Number.isNaN(parsed.getTime())) {
      const day = parsed.toISOString().slice(0, 10);
      dailyMap.set(day, (dailyMap.get(day) ?? 0) + expense.amountPaise);
    }
  }

  const normalizedBudget = typeof budgetPaise === 'number' && budgetPaise >= 0 ? budgetPaise : null;
  const remainingPaise = normalizedBudget === null ? null : normalizedBudget - totalSpentPaise;
  const utilizationPercent = normalizedBudget && normalizedBudget > 0
    ? Math.round((totalSpentPaise / normalizedBudget) * 100)
    : null;

  let warningLevel: TripBudgetAnalytics['warningLevel'] = 'NONE';
  if (normalizedBudget !== null && normalizedBudget > 0) {
    if (totalSpentPaise >= normalizedBudget) warningLevel = 'OVER_100';
    else if (totalSpentPaise >= (normalizedBudget * 90) / 100) warningLevel = 'WARN_90';
    else if (totalSpentPaise >= (normalizedBudget * 75) / 100) warningLevel = 'WARN_75';
  }

  return {
    totalBudgetPaise: normalizedBudget,
    totalSpentPaise,
    remainingPaise,
    utilizationPercent,
    warningLevel,
    byCategory: Array.from(categoryMap.entries())
      .map(([category, amountPaise]) => ({
        category,
        amountPaise,
        percentage: totalSpentPaise > 0 ? Math.round((amountPaise / totalSpentPaise) * 100) : 0,
      }))
      .sort((a, b) => b.amountPaise - a.amountPaise),
    byMember: Array.from(memberMap.entries())
      .map(([memberId, amountPaise]) => ({ memberId, amountPaise }))
      .sort((a, b) => b.amountPaise - a.amountPaise),
    dailyTrend: Array.from(dailyMap.entries())
      .map(([date, amountPaise]) => ({ date, amountPaise }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}
