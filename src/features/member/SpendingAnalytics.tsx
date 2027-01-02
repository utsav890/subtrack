import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  PieChart,
  Target,
  Wallet,
} from 'lucide-react';
import { apiClient, type SpendingAnalyticsResponse } from '../../services/apiClient';
import { Card, CardContent } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingSkeleton } from '../../components/ui/LoadingSkeleton';
import { StateBanner } from '../../components/ui/StateBanner';
import { CategoryIcon, CATEGORY_LABELS } from '../../components/ui/CategoryIcon';
import { PastelDecoration, PastelPanel, SegmentedProgress } from '../../components/finance/FinUI';
import { FinIllustration, categoryArt } from '../../components/illustrations/FinIllustrations';
import { TransactionRow } from '../../components/finance/FinUI';
import { formatCurrency, pluralize } from '../../utils/format';

interface MonthCursor {
  year: number;
  month: number; // 0-11
}

interface BudgetSummary {
  totalSpent: number;
  budget: number;
  remaining: number;
  utilizationPercent: number;
  overBudget: boolean;
}

const EASE = [0.22, 1, 0.36, 1] as const;

function currentMonthCursor(): MonthCursor {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function monthKeyOf(cursor: MonthCursor): string {
  return `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
}

function shiftMonth(cursor: MonthCursor, delta: number): MonthCursor {
  const date = new Date(cursor.year, cursor.month + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
}

function isAfter(cursor: MonthCursor, limit: MonthCursor): boolean {
  return cursor.year > limit.year || (cursor.year === limit.year && cursor.month > limit.month);
}

function monthLabel(cursor: MonthCursor): string {
  return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(
    new Date(cursor.year, cursor.month, 1),
  );
}

function dayDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function dayNumber(key: string): number {
  return Number(key.split('-')[2]);
}

function formatWeekday(key: string): string {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' }).format(dayDate(key));
}

function formatDayLabel(key: string): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    dayDate(key),
  );
}

function formatDayLong(key: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dayDate(key));
}

function localDayKey(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

interface WeekBucket {
  index: number;
  days: SpendingAnalyticsResponse['days'];
  start: string;
  end: string;
}

/** Split the month's day list into Monday-first calendar weeks. */
function buildWeeks(analytics: SpendingAnalyticsResponse): WeekBucket[] {
  const weeks: WeekBucket[] = [];
  const first = analytics.days[0];
  if (!first) return weeks;
  const [year, month] = analytics.month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(); // 0 = Sunday
  const offsetToMonday = (firstWeekday + 6) % 7;
  for (const day of analytics.days) {
    const dayIndex = dayNumber(day.date) - 1;
    const weekIndex = Math.floor((dayIndex + offsetToMonday) / 7);
    if (!weeks[weekIndex]) {
      weeks[weekIndex] = { index: weekIndex, days: [], start: day.date, end: day.date };
    }
    weeks[weekIndex].days.push(day);
    weeks[weekIndex].end = day.date;
  }
  return weeks.filter(Boolean);
}

function categoryLabel(category: string): string {
  return CATEGORY_LABELS[category] || `${category.charAt(0).toUpperCase()}${category.slice(1)}`;
}

export const SpendingAnalytics: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const currentMonth = useMemo(() => currentMonthCursor(), []);
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonthCursor());
  const [analytics, setAnalytics] = useState<SpendingAnalyticsResponse | null>(null);
  const [budget, setBudget] = useState<BudgetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [weekChoice, setWeekChoice] = useState<number | null>(null);

  const monthKey = monthKeyOf(cursor);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setAnalyticsError(null);
    setBudgetError(false);
    Promise.allSettled([
      Promise.resolve().then(() => apiClient.getSpendingAnalytics(monthKey)),
      Promise.resolve().then(() => apiClient.listPersonalExpenses(monthKey)),
    ])
      .then(([analyticsResult, personalResult]) => {
        if (cancelled) return;
        if (analyticsResult.status === 'fulfilled') {
          setAnalytics(analyticsResult.value);
        } else {
          setAnalytics(null);
          setAnalyticsError(
            analyticsResult.reason instanceof Error
              ? analyticsResult.reason.message
              : 'Could not load spending analytics',
          );
        }
        if (personalResult.status === 'fulfilled') {
          const summary = personalResult.value?.summary;
          setBudget(
            summary
              ? {
                  totalSpent: Number(summary.totalSpent ?? 0),
                  budget: Number(summary.budget ?? 0),
                  remaining: Number(summary.remaining ?? 0),
                  utilizationPercent: Number(summary.utilizationPercent ?? 0),
                  overBudget: Boolean((summary as any).overBudget),
                }
              : null,
          );
        } else {
          setBudget(null);
          setBudgetError(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [monthKey, reloadToken]);

  const canGoNext = !isAfter(shiftMonth(cursor, 1), currentMonth);

  const changeMonth = (delta: number) => {
    setSelectedDate(null);
    setWeekChoice(null);
    setCursor((value) => shiftMonth(value, delta));
  };

  const weeks = useMemo(() => (analytics ? buildWeeks(analytics) : []), [analytics]);

  // Default to the latest week that has started and has spending, else the latest started week.
  const defaultWeekIndex = useMemo(() => {
    if (weeks.length === 0) return 0;
    let index = -1;
    weeks.forEach((week, i) => {
      if (week.days.some((day) => !day.isFuture && day.amountPaise > 0)) index = i;
    });
    if (index === -1) {
      weeks.forEach((week, i) => {
        if (week.days.some((day) => !day.isFuture)) index = i;
      });
    }
    return Math.max(0, index);
  }, [weeks]);

  const weekIndex =
    weekChoice !== null && weekChoice >= 0 && weekChoice < weeks.length
      ? weekChoice
      : defaultWeekIndex;
  const week = weeks[weekIndex];

  const weekMax = week
    ? Math.max(...week.days.filter((day) => !day.isFuture).map((day) => day.amountPaise), 1)
    : 1;

  const selectedDay = analytics?.days.find((day) => day.date === selectedDate) ?? null;
  const selectedExpenses = useMemo(() => {
    if (!analytics || !selectedDate) return [];
    return analytics.expenses.filter((expense) => localDayKey(expense.date) === selectedDate);
  }, [analytics, selectedDate]);

  const categories = analytics?.categories ?? [];
  const categoryMax = Math.max(...categories.map((row) => row.amountPaise), 1);

  return (
    <section aria-labelledby="spending-analytics-heading" className="space-y-gutter-md min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-gutter-sm">
        <div className="min-w-0">
          <h2 id="spending-analytics-heading" className="text-title-md font-title text-on-surface">
            Spending analytics
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            Group expenses across your groups. Settlement transfers are not counted.
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => changeMonth(-1)}
            className="w-11 h-11 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low inline-flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[9.5rem] text-center text-title-md font-title text-on-surface whitespace-nowrap">
            {monthLabel(cursor)}
          </span>
          <button
            type="button"
            aria-label="Next month"
            disabled={!canGoNext}
            onClick={() => canGoNext && changeMonth(1)}
            className="w-11 h-11 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low inline-flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40 disabled:pointer-events-none"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {analyticsError ? (
        <StateBanner
          variant="error"
          compact
          title="Could not load spending analytics"
          description={analyticsError}
          actionLabel="Retry"
          onAction={() => setReloadToken((value) => value + 1)}
        />
      ) : loading ? (
        <div className="space-y-gutter-md">
          <Card>
            <CardContent className="p-gutter-lg space-y-gutter-sm">
              <div className="h-5 w-40 rounded-md bg-surface-container-high shimmer" />
              <div className="h-40 w-full rounded-xl bg-surface-container-high shimmer" />
            </CardContent>
          </Card>
          <LoadingSkeleton variant="list" rows={3} />
        </div>
      ) : !analytics ? null : !analytics.hasGroups ? (
        <Card>
          <CardContent className="py-gutter-lg">
            <EmptyState
              icon={<Wallet className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />}
              title="No groups yet"
              description="Join or create a group to see spending analytics."
              action={
                <Link
                  to="/member/groups"
                  className="inline-flex items-center justify-center min-h-11 rounded-md bg-primary px-gutter-lg text-label-lg font-label text-on-primary"
                >
                  Open groups
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : !analytics.hasActivity ? (
        <Card>
          <CardContent className="py-gutter-lg">
            <EmptyState
              icon={<BarChart3 className="h-5 w-5 text-on-surface-variant" aria-hidden="true" />}
              title={
                analytics.hasEarlierHistory
                  ? `No expenses recorded in ${monthLabel(cursor)}`
                  : 'No spending history yet'
              }
              description={
                analytics.hasEarlierHistory
                  ? 'Earlier months have records. Pick another month to view them. Zero here means nothing was recorded for this month.'
                  : 'Expenses you add in your groups will appear here as daily bars and categories.'
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Month total */}
          <PastelPanel tone="sky" className="p-gutter-lg shadow-card">
            <PastelDecoration tone="sky" />
            <div className="relative flex items-center justify-between gap-gutter-md">
              <div className="min-w-0">
                <p className="text-label-md font-label text-on-sky/75">Total spent in {monthLabel(cursor)}</p>
                <p className="mt-1 text-display-lg-mobile sm:text-display-lg font-display text-on-sky money tabular-nums break-words">
                  {formatCurrency(analytics.total)}
                </p>
                <p className="mt-1 text-body-sm text-on-sky/80">
                  {analytics.expenseCount} {pluralize(analytics.expenseCount, 'expense')} •{' '}
                  {analytics.categories.length} {pluralize(analytics.categories.length, 'category', 'categories')}
                </p>
              </div>
              <FinIllustration kind="coins" animated className="w-20 h-20 sm:w-24 sm:h-24 shrink-0" />
            </div>
          </PastelPanel>

          {/* Weekly chart */}
          <Card>
            <CardContent className="p-gutter-md sm:p-gutter-lg space-y-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-sky text-on-sky flex items-center justify-center shrink-0">
                    <BarChart3 className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-title-md font-title text-on-surface">Weekly spending</p>
                    {week && (
                      <p className="text-body-xs text-on-surface-variant">
                        Week {weekIndex + 1} of {weeks.length} · {formatDayLabel(week.start)} – {formatDayLabel(week.end)}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Previous week"
                    disabled={weekIndex <= 0}
                    onClick={() => {
                      setWeekChoice(weekIndex - 1);
                      setSelectedDate(null);
                    }}
                    className="w-11 h-11 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next week"
                    disabled={weekIndex >= weeks.length - 1}
                    onClick={() => {
                      setWeekChoice(weekIndex + 1);
                      setSelectedDate(null);
                    }}
                    className="w-11 h-11 rounded-xl border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center transition-colors disabled:opacity-40 disabled:pointer-events-none"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {week && (
                <div className="flex items-end gap-1.5 sm:gap-3 h-44" role="group" aria-label="Daily spending bars">
                  {week.days.map((day, idx) => {
                    const isSelected = selectedDate === day.date;
                    const isFuture = day.isFuture;
                    const height = isFuture
                      ? 0
                      : day.amountPaise > 0
                        ? Math.max(8, Math.round((day.amountPaise / weekMax) * 100))
                        : 4;
                    return (
                      <motion.button
                        key={day.date}
                        type="button"
                        disabled={isFuture}
                        whileTap={prefersReducedMotion || isFuture ? undefined : { scale: 0.94 }}
                        aria-pressed={isSelected}
                        aria-label={
                          isFuture
                            ? `${formatDayLong(day.date)}: upcoming`
                            : `${formatDayLong(day.date)}: ${formatCurrency(day.amount)}`
                        }
                        onClick={() => setSelectedDate(isSelected ? null : day.date)}
                        className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default cursor-pointer group"
                      >
                        <span
                          className={`text-[10px] leading-none money tabular-nums truncate max-w-full transition-colors ${
                            isSelected ? 'font-semibold text-on-surface' : 'text-on-surface-variant'
                          }`}
                        >
                          {isFuture ? '' : day.amountPaise > 0 ? formatCurrency(day.amount) : ''}
                        </span>
                        <span className="w-full h-28 flex items-end justify-center">
                          {isFuture ? (
                            <span
                              className="w-full max-w-8 h-full rounded-full border border-dashed border-outline-variant bg-transparent"
                              aria-hidden="true"
                            />
                          ) : (
                            <motion.span
                              initial={prefersReducedMotion ? false : { height: 0, opacity: 0.4 }}
                              animate={{ height: `${height}%`, opacity: 1 }}
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0 }
                                  : {
                                      type: 'spring',
                                      stiffness: 300,
                                      damping: 26,
                                      delay: idx * 0.03,
                                    }
                              }
                              className={`block w-full max-w-8 rounded-full transition-colors ${
                                isSelected
                                  ? 'bg-sage-strong shadow-sm'
                                  : day.amountPaise > 0
                                    ? 'bg-sky-strong/55 group-hover:bg-sky-strong/85'
                                    : 'bg-outline-variant/80'
                              }`}
                              aria-hidden="true"
                            />
                          )}
                        </span>
                        <span
                          className={`text-[11px] leading-none transition-colors ${
                            isSelected ? 'font-semibold text-on-surface' : 'text-on-surface-variant'
                          }`}
                        >
                          {formatWeekday(day.date).slice(0, 1)}
                          <span className="sr-only"> {formatDayLabel(day.date)}</span>
                        </span>
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] leading-none tabular-nums transition-colors ${
                            isSelected
                              ? 'bg-sage-strong text-white font-semibold shadow-sm'
                              : 'text-on-surface-variant'
                          }`}
                        >
                          {dayNumber(day.date)}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={selectedDate ?? 'none'}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 8, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6, scale: 0.99 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 360, damping: 28 }
                  }
                  className="rounded-2xl border border-outline-variant bg-surface-container-low p-gutter-md"
                >
                  {selectedDay ? (
                    <div className="space-y-gutter-sm">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 text-body-xs font-label uppercase tracking-wider text-on-surface-variant min-w-0">
                            <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{formatDayLong(selectedDay.date)}</span>
                          </p>
                          <p className="mt-0.5 text-headline-md font-display text-on-surface money tabular-nums">
                            {formatCurrency(selectedDay.amount)}
                          </p>
                        </div>
                        <motion.div
                          initial={prefersReducedMotion ? false : { scale: 0.75, opacity: 0, rotate: -6 }}
                          animate={{ scale: 1, opacity: 1, rotate: 0 }}
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 380, damping: 22 }
                          }
                          className="shrink-0"
                        >
                          <FinIllustration
                            kind={
                              selectedExpenses[0]?.category
                                ? categoryArt(selectedExpenses[0].category).kind
                                : 'coins'
                            }
                            animated
                            className="w-12 h-12"
                          />
                        </motion.div>
                      </div>
                      {selectedExpenses.length > 0 ? (
                        <div className="space-y-0.5 pt-1">
                          {selectedExpenses.map((expense, idx) => (
                            <motion.div
                              key={expense.id}
                              initial={prefersReducedMotion ? false : { opacity: 0, x: -8 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0 }
                                  : { duration: 0.22, delay: idx * 0.04, ease: EASE }
                              }
                            >
                              <TransactionRow
                                to={`/member/expenses/${expense.id}`}
                                title={expense.title}
                                meta={expense.groupName}
                                category={expense.category}
                                amount={expense.amount}
                                tone="expense"
                              />
                            </motion.div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-body-sm text-on-surface-variant">
                          No expenses on this day. The recorded total is ₹0.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-body-sm text-on-surface-variant">
                      Tap a bar to see that day's total and purchases.
                    </p>
                  )}
                </motion.div>
              </AnimatePresence>
            </CardContent>
          </Card>

          {/* Category breakdown + budget */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md min-w-0">
            <Card className="h-full min-w-0">
              <CardContent className="p-gutter-md sm:p-gutter-lg space-y-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-peach text-on-peach flex items-center justify-center shrink-0">
                      <PieChart className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="text-title-md font-title text-on-surface truncate">By category</span>
                  </div>
                  <span className="text-body-xs text-on-surface-variant shrink-0">
                    {formatCurrency(analytics.total)}
                  </span>
                </div>
                <div className="space-y-gutter-sm">
                  {categories.map((row, index) => {
                    const tone = categoryArt(row.category).tone;
                    return (
                      <div key={row.category} className="space-y-1">
                        <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                          <span className="flex items-center gap-gutter-sm text-on-surface min-w-0">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                                tone === 'peach'
                                  ? 'bg-peach text-on-peach'
                                  : tone === 'sky'
                                    ? 'bg-sky text-on-sky'
                                    : tone === 'lavender'
                                      ? 'bg-lavender text-on-lavender'
                                      : tone === 'mint'
                                        ? 'bg-mint text-on-mint'
                                        : 'bg-cream text-on-cream'
                              }`}
                            >
                              <CategoryIcon category={row.category} className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate">{categoryLabel(row.category)}</span>
                              <span className="block text-body-xs text-on-surface-variant">
                                {row.count} {pluralize(row.count, 'expense')}
                              </span>
                            </span>
                          </span>
                          <span className="font-medium text-on-surface money tabular-nums shrink-0">
                            {formatCurrency(row.amount)}{' '}
                            <span className="text-on-surface-variant font-normal">({row.percentage}%)</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-surface-container-high overflow-hidden">
                          <motion.div
                            initial={prefersReducedMotion ? false : { width: 0 }}
                            animate={{ width: `${Math.max(2, Math.round((row.amountPaise / categoryMax) * 100))}%` }}
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { duration: 0.45, delay: index * 0.05, ease: EASE }
                            }
                            className={`h-full rounded-full ${
                              tone === 'peach'
                                ? 'bg-peach-strong'
                                : tone === 'sky'
                                  ? 'bg-sky-strong'
                                  : tone === 'lavender'
                                    ? 'bg-lavender-strong'
                                    : 'bg-sage-strong'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

            <Card className="h-full min-w-0">
              <CardContent className="p-gutter-md sm:p-gutter-lg space-y-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-mint text-on-mint flex items-center justify-center shrink-0">
                      <Target className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-title-md font-title text-on-surface truncate">Personal budget</p>
                      <p className="text-body-xs text-on-surface-variant truncate">
                        Tracks personal expenses only
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/member/personal"
                    className="inline-flex min-h-11 items-center px-2 -my-2 text-label-md font-label text-primary hover:underline shrink-0"
                  >
                    Open
                  </Link>
                </div>

                {budgetError ? (
                  <p className="text-body-sm text-on-surface-variant">
                    Budget progress is not available right now. Retry to load it.
                  </p>
                ) : !budget || budget.budget <= 0 ? (
                  <div className="flex flex-wrap items-center gap-gutter-sm rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-gutter-sm">
                    <p className="text-body-sm text-on-surface-variant flex-1 min-w-[9rem]">
                      No monthly budget set yet.
                    </p>
                    <Link
                      to="/member/personal"
                      className="inline-flex items-center justify-center min-h-11 sm:min-h-9 rounded-md border border-outline-variant bg-surface-container-lowest px-gutter-md text-label-md font-label text-on-surface transition-colors hover:bg-surface-container"
                    >
                      Set budget
                    </Link>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-gutter-sm">
                      <div className="rounded-xl bg-mint p-gutter-sm min-w-0">
                        <p className="text-label-sm font-label text-on-mint/75">Budget target</p>
                        <p className="text-body-md font-title text-on-mint money tabular-nums mt-0.5 break-words">
                          {formatCurrency(budget.budget)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-peach p-gutter-sm min-w-0">
                        <p className="text-label-sm font-label text-on-peach/75">Personal spent</p>
                        <p className="text-body-md font-title text-on-peach money tabular-nums mt-0.5 break-words">
                          {formatCurrency(budget.totalSpent)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-sky p-gutter-sm min-w-0">
                        <p className="text-label-sm font-label text-on-sky/75">Remaining</p>
                        <p className="text-body-md font-title text-on-sky money tabular-nums mt-0.5 break-words">
                          {formatCurrency(budget.remaining)}
                        </p>
                      </div>
                    </div>
                    <SegmentedProgress percent={budget.utilizationPercent} label="Personal budget used" tone="mint" />
                    <div className="flex items-center justify-between gap-gutter-sm text-body-sm">
                      <span className="text-on-surface-variant">Budget used</span>
                      <span className={`font-medium tabular-nums ${budget.overBudget ? 'text-danger' : 'text-on-surface'}`}>
                        {budget.utilizationPercent}%{budget.overBudget ? ' · over budget' : ''}
                      </span>
                    </div>
                    <p className="text-body-xs text-on-surface-variant">
                      Group expenses on this page are not part of your personal budget.
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </section>
  );
};

export default SpendingAnalytics;
