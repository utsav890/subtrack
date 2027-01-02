import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Lightbulb,
  PieChart,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { MemberInsights as MemberInsightsData } from '../../services/apiClient';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { CategoryIcon, CATEGORY_LABELS } from '../../components/ui/CategoryIcon';
import { formatCurrency, pluralize } from '../../utils/format';

interface MemberInsightsProps {
  insights: MemberInsightsData;
  totalOwed: number;
  totalOwe: number;
  upcomingSubscriptions: any[];
  budget: number;
  utilizationPercent: number;
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function insightsMonthLabel(monthKey: string): string {
  const [year, month] = String(monthKey).split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return monthKey || 'This month';
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

function insightsMonthShort(monthKey: string): string {
  const [year, month] = String(monthKey).split('-').map(Number);
  if (!year || !month || month < 1 || month > 12) return monthKey;
  return new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year, month - 1, 1)))
    .replace(/^Sept$/, 'Sep');
}

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || `${category.charAt(0).toUpperCase()}${category.slice(1)}`;
}

function changePercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export const MemberInsights: React.FC<MemberInsightsProps> = ({
  insights,
  totalOwed,
  totalOwe,
  upcomingSubscriptions,
  budget,
  utilizationPercent,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const { current, previous, categories, weekly, monthly } = insights;
  const hasCurrentData =
    current.totalSpendingPaise > 0 || current.totalPaidPaise > 0 || categories.length > 0;
  const topCategories = categories.slice(0, 3);
  const compared = previous.hasData
    ? changePercent(current.totalSpendingPaise, previous.totalSpendingPaise)
    : null;
  const weekMax = Math.max(...weekly.map((row) => row.amountPaise), 1);
  const monthMax = Math.max(...monthly.map((row) => row.amountPaise), 1);
  const upcomingRenewal = upcomingSubscriptions?.[0];

  const observations: string[] = [];
  if (categories[0]) {
    observations.push(
      `${categoryLabel(categories[0].category)} is ${categories[0].percentage}% of your recorded spending this month.`,
    );
  }
  if (previous.hasData) {
    if (compared === null) {
      observations.push('You recorded spending this month, but not last month.');
    } else if (compared < 0) {
      observations.push('Your recorded spending is lower than last month.');
    } else if (compared > 0) {
      observations.push('Your recorded spending is higher than last month.');
    } else {
      observations.push('Your recorded spending is the same as last month.');
    }
  } else {
    observations.push('No spending was recorded last month, so there is no comparison yet.');
  }
  if (totalOwed > 0) {
    observations.push(`You have ${formatCurrency(totalOwed)} outstanding to receive.`);
  }
  if (totalOwe > 0) {
    observations.push(`You owe ${formatCurrency(totalOwe)} across your groups.`);
  }
  if (upcomingRenewal) {
    observations.push(
      `Upcoming renewal: ${upcomingRenewal.name} for ${formatCurrency(Number(upcomingRenewal.amount || 0))}.`,
    );
  } else {
    observations.push('No subscription renewals in the next 30 days.');
  }
  if (budget > 0) {
    observations.push(`You have used ${utilizationPercent}% of your monthly budget.`);
  } else if (hasCurrentData) {
    observations.push('You have no monthly budget set yet.');
  }

  return (
    <section aria-label="Smart financial insights" className="space-y-gutter-md min-w-0">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="flex items-center gap-gutter-sm min-w-0">
          <span className="w-9 h-9 rounded-xl bg-accent-tint flex items-center justify-center shrink-0">
            <Sparkles className="h-[18px] w-[18px] text-on-accent-tint" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-title-md font-title text-on-surface truncate">Smart insights</h2>
            <p className="text-body-xs text-on-surface-variant">
              {insightsMonthLabel(insights.month)}
            </p>
          </div>
        </div>
      </div>

      {/* Monthly spending overview + observations */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-gutter-md min-w-0">
        <Card className="lg:col-span-3 min-w-0">
          <CardHeader className="py-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="h-8 w-8 rounded-lg bg-mint text-on-mint flex items-center justify-center shrink-0">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-title-sm font-title text-on-surface">Monthly spending overview</span>
              </div>
              <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-label-sm font-label text-on-surface-variant shrink-0">
                {insightsMonthLabel(insights.month)}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-gutter-sm">
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/40 p-gutter-sm min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Your expense share</p>
                <p className="mt-1 text-title-lg font-display text-on-surface money tabular-nums break-words">
                  {formatCurrency(current.personalShare)}
                </p>
                <p className="text-body-xs text-on-surface-variant mt-0.5">Your share of group expenses</p>
              </div>
              <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/40 p-gutter-sm min-w-0">
                <p className="text-label-sm font-label text-on-surface-variant">Total paid by you</p>
                <p className="mt-1 text-title-lg font-display text-on-surface money tabular-nums break-words">
                  {formatCurrency(current.totalPaid)}
                </p>
                <p className="text-body-xs text-on-surface-variant mt-0.5">Group expenses you paid in full</p>
              </div>
              <div className="rounded-xl border border-mint/80 bg-mint/45 dark:bg-mint/40 p-gutter-sm min-w-0">
                <p className="flex items-center gap-1 text-label-sm font-label text-on-mint/90">
                  <ArrowDownLeft className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
                  Owed to you
                </p>
                <p className="mt-1 text-title-md font-display text-on-mint money tabular-nums break-words">
                  {formatCurrency(totalOwed)}
                </p>
              </div>
              <div className="rounded-xl border border-peach/80 bg-peach/45 dark:bg-peach/40 p-gutter-sm min-w-0">
                <p className="flex items-center gap-1 text-label-sm font-label text-on-peach/90">
                  <ArrowUpRight className="h-3.5 w-3.5 text-text-danger shrink-0" aria-hidden="true" />
                  You owe
                </p>
                <p className="mt-1 text-title-md font-display text-on-peach money tabular-nums break-words">
                  {formatCurrency(totalOwe)}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-gutter-sm rounded-xl border border-outline-variant/70 bg-surface-container-low/80 dark:bg-surface-container/40 p-gutter-sm">
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  previous.hasData && compared !== null && compared <= 0
                    ? 'bg-mint text-on-mint'
                    : 'bg-surface-container-high text-on-surface-variant'
                }`}
              >
                {previous.hasData && compared !== null && compared <= 0 ? (
                  <TrendingDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <TrendingUp className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0 text-body-sm">
                {previous.hasData ? (
                  compared === null ? (
                    <p className="text-on-surface">
                      Recorded spending was {formatCurrency(previous.totalSpending)} last month.
                    </p>
                  ) : (
                    <p className="text-on-surface">
                      Recorded spending is{' '}
                      <span className={compared <= 0 ? 'font-semibold text-success' : 'font-semibold text-text-danger'}>
                        {compared === 0 ? 'the same as' : `${Math.abs(compared)}% ${compared < 0 ? 'lower' : 'higher'} than`}
                      </span>{' '}
                      last month.
                    </p>
                  )
                ) : (
                  <p className="text-on-surface-variant">
                    No spending data for last month. Comparison appears when history exists.
                  </p>
                )}
                <p className="text-body-xs text-on-surface-variant mt-0.5">
                  Includes your expense share of {formatCurrency(current.personalShare)} and personal
                  expenses of {formatCurrency(current.personalExpenses)}. Settlement transfers are not
                  counted as expenses.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 min-w-0 h-full">
          <CardHeader className="py-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="h-8 w-8 rounded-lg bg-cream text-on-cream flex items-center justify-center shrink-0">
                  <Lightbulb className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-title-sm font-title text-on-surface">Smart observations</span>
              </div>
              <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-label-sm font-label text-on-surface-variant shrink-0 tabular-nums">
                {observations.slice(0, 6).length} {pluralize(observations.slice(0, 6).length, 'note')}
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {observations.slice(0, 6).map((text) => (
                <li
                  key={text}
                  className="flex items-start gap-2.5 rounded-xl border border-outline-variant/70 bg-surface-container-low/75 dark:bg-surface-container/40 px-3 py-2.5 text-body-sm text-on-surface"
                >
                  <span className="mt-1.5 w-2 h-2 rounded-full bg-sage-strong shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words leading-snug">{text}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {/* Category insights + spending trends */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md min-w-0">
        <Card className="min-w-0 h-full">
          <CardHeader className="py-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="h-8 w-8 rounded-lg bg-mint text-on-mint flex items-center justify-center shrink-0">
                  <PieChart className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-title-sm font-title text-on-surface">Spending by category</span>
              </div>
              {topCategories.length > 0 && (
                <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-label-sm font-label text-on-surface shrink-0">
                  Top {pluralize(topCategories.length, 'category', 'categories')}
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {topCategories.length > 0 ? (
              <div className="space-y-gutter-sm">
                <div className="rounded-xl bg-mint/45 dark:bg-surface-container/60 px-3 py-2.5 text-body-sm text-on-surface">
                  <span className="font-semibold">{categoryLabel(topCategories[0].category)}</span> leads your
                  spending this month.
                </div>
                <div className="space-y-2">
                  {topCategories.map((row, index) => (
                    <div
                      key={row.category}
                      className="rounded-xl border border-outline-variant/70 bg-surface-container-low/70 dark:bg-surface-container/40 p-gutter-sm space-y-2"
                    >
                      <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                        <span className="flex items-center gap-2 text-on-surface min-w-0">
                          <span className="h-7 w-7 rounded-lg bg-surface-container-lowest dark:bg-surface-container flex items-center justify-center shrink-0 border border-outline-variant/50">
                            <CategoryIcon category={row.category} className="h-3.5 w-3.5 text-on-surface" aria-hidden="true" />
                          </span>
                          <span className="font-medium truncate">{categoryLabel(row.category)}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="font-semibold text-on-surface money tabular-nums">
                            {formatCurrency(row.amount)}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-label-xs font-label tabular-nums ${
                              index === 0
                                ? 'bg-lime-soft text-on-accent-tint'
                                : 'bg-surface-container text-on-surface-variant'
                            }`}
                          >
                            {row.percentage}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-surface-container-high overflow-hidden">
                        <motion.div
                          initial={{ width: prefersReducedMotion ? `${Math.min(100, row.percentage)}%` : 0 }}
                          animate={{ width: `${Math.min(100, row.percentage)}%` }}
                          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5, delay: index * 0.05, ease: EASE }}
                          className={`h-full rounded-full ${index === 0 ? 'bg-accent' : 'bg-sage-strong'}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {categories.length > topCategories.length && (
                  <p className="text-body-xs text-on-surface-variant pt-0.5">
                    + {categories.length - topCategories.length} more{' '}
                    {pluralize(categories.length - topCategories.length, 'category', 'categories')} with spending this month.
                  </p>
                )}
                <p className="text-body-xs text-on-surface-variant pt-0.5">
                  Category shares use your group-expense share plus personal expenses, not full group totals
                  or amounts you paid for others.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-gutter-md">
                <p className="text-body-sm text-on-surface-variant">
                  {hasCurrentData
                    ? 'Categories appear when expenses are recorded.'
                    : 'No spending recorded this month yet. Add an expense to see category insights.'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 h-full">
          <CardHeader className="py-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm min-w-0">
                <span className="h-8 w-8 rounded-lg bg-lime-soft text-on-accent-tint flex items-center justify-center shrink-0">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-title-sm font-title text-on-surface">Spending trends</span>
              </div>
              <span className="inline-flex items-center rounded-full bg-surface-container px-2.5 py-0.5 text-label-sm font-label text-on-surface money tabular-nums shrink-0">
                {hasCurrentData ? `Avg ${formatCurrency(insights.averageDaily)}/day` : 'No average yet'}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-gutter-sm">
            {hasCurrentData ? (
              <>
                <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low/70 dark:bg-surface-container/40 p-gutter-sm sm:p-gutter-md">
                  <p className="text-label-sm font-label text-on-surface-variant mb-2.5">This month by week</p>
                  <div className="flex items-end justify-evenly gap-2 h-24">
                    {weekly.map((row, index) => {
                      const height =
                        row.amountPaise > 0 ? Math.max(8, Math.round((row.amountPaise / weekMax) * 100)) : 0;
                      return (
                        <div key={row.week} className="w-12 sm:w-14 flex-none flex flex-col items-center gap-1.5 min-w-0">
                          <span className="text-[10.5px] font-medium leading-none text-on-surface money tabular-nums truncate max-w-full">
                            {row.amountPaise > 0 ? formatCurrency(row.amount) : '—'}
                          </span>
                          <div className="mx-auto w-7 sm:w-8 flex items-end h-14 rounded-t-md bg-surface-container-high/55 border-b border-outline-variant/80 overflow-hidden">
                            <motion.div
                              initial={{ height: prefersReducedMotion ? `${height}%` : 0 }}
                              animate={{ height: `${height}%` }}
                              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.05, ease: EASE }}
                              className={`w-full rounded-t-md ${
                                row.amountPaise > 0 ? 'bg-accent' : 'bg-transparent'
                              }`}
                              title={`Week ${row.week}: ${formatCurrency(row.amount)}`}
                            />
                          </div>
                          <span className="text-[11px] font-medium leading-none text-on-surface-variant">W{row.week}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-outline-variant/70 bg-surface-container-low/70 dark:bg-surface-container/40 p-gutter-sm sm:p-gutter-md">
                  <p className="text-label-sm font-label text-on-surface-variant mb-2.5">Last 6 months</p>
                  <div className="flex items-end gap-2 h-20">
                    {monthly.map((row, index) => {
                      const height =
                        row.amountPaise > 0 ? Math.max(8, Math.round((row.amountPaise / monthMax) * 100)) : 0;
                      const isCurrent = row.month === insights.month;
                      return (
                        <div key={row.month} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                          <div className="mx-auto w-6 sm:w-7 flex items-end h-14 rounded-t-md bg-surface-container-high/45 border-b border-outline-variant/80 overflow-hidden">
                            <motion.div
                              initial={{ height: prefersReducedMotion ? `${height}%` : 0 }}
                              animate={{ height: `${height}%` }}
                              transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.45, delay: index * 0.04, ease: EASE }}
                              className={`w-full rounded-t-md ${
                                isCurrent
                                  ? 'bg-accent'
                                  : row.amountPaise > 0
                                    ? 'bg-sage-strong/55 dark:bg-accent/45'
                                    : 'bg-outline-variant/70'
                              }`}
                              title={`${insightsMonthLabel(row.month)}: ${formatCurrency(row.amount)}`}
                            />
                          </div>
                          <span
                            className={`text-[11px] leading-none truncate ${
                              isCurrent ? 'font-semibold text-on-surface' : 'font-medium text-on-surface-variant'
                            }`}
                          >
                            {insightsMonthShort(row.month)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <p className="text-body-xs text-on-surface-variant pt-0.5">
                  Average daily spending is based on {insights.daysElapsed} of {insights.daysInMonth}{' '}
                  {pluralize(insights.daysInMonth, 'day')} this month.
                </p>
              </>
            ) : (
              <div className="rounded-lg border border-dashed border-outline-variant bg-surface-container-low p-gutter-md">
                <p className="text-body-sm font-medium text-on-surface">No spending trend yet</p>
                <p className="text-body-sm text-on-surface-variant">
                  Weekly and monthly trends appear after you record expenses this month.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
};

export default MemberInsights;
