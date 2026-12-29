import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { Card, CardContent, CardHeader } from '../../components/ui/Card';
import { formatCurrency } from '../../utils/format';

export interface MonthlyAnalyticsPoint {
  month: string;
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
}

const RANGE_OPTIONS = [
  { months: 3, label: '3M', ariaLabel: 'Last 3 months' },
  { months: 6, label: '6M', ariaLabel: 'Last 6 months' },
  { months: 12, label: '12M', ariaLabel: 'Last 12 months' },
] as const;

type RangeMonths = (typeof RANGE_OPTIONS)[number]['months'];

function parseMonth(month: string): Date {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year || 2000, (monthNumber || 1) - 1, 1));
}

function formatMonthShort(month: string): string {
  const date = parseMonth(month);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(date);
}

function formatMonthLong(month: string): string {
  const date = parseMonth(month);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function percentHeight(value: number, max: number): string {
  if (max <= 0 || value <= 0) return '0%';
  // Keep small non-zero values visible.
  return `${Math.max(4, Math.round((value / max) * 100))}%`;
}

function formatCount(value: number): string {
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

const MiniTrend: React.FC<{
  label: string;
  totalLabel: string;
  values: number[];
  months: string[];
  barClass: string;
  reduced: boolean;
}> = ({ label, totalLabel, values, months, barClass, reduced }) => {
  const max = Math.max(...values, 0);
  return (
    <div className="flex items-center gap-2.5 sm:gap-3">
      <div className="w-20 sm:w-28 shrink-0 min-w-0">
        <p className="text-label-sm font-label text-on-surface-variant truncate">{label}</p>
        <p className="text-body-sm font-medium text-on-surface tabular-nums">{totalLabel}</p>
      </div>
      <div className="flex-1 min-w-0 flex items-end gap-0.5 h-7" aria-hidden="true">
        {values.map((value, index) => (
          <motion.div
            key={`${months[index]}-${label}`}
            className={`flex-1 min-w-[3px] rounded-t ${barClass}`}
            initial={reduced ? false : { height: 0 }}
            animate={{ height: percentHeight(value, max) }}
            transition={reduced ? { duration: 0 } : { duration: 0.4, delay: index * 0.025, ease: [0.22, 1, 0.36, 1] }}
            title={`${formatMonthLong(months[index] || '')}: ${formatCount(value)}`}
          />
        ))}
      </div>
    </div>
  );
};

export const AdminAnalytics: React.FC<{ points: MonthlyAnalyticsPoint[] }> = ({ points }) => {
  const prefersReduced = useReducedMotion();
  const reduced = Boolean(prefersReduced);
  const [range, setRange] = useState<RangeMonths>(6);

  const hasData = Array.isArray(points) && points.length > 0;
  const visible = useMemo(() => {
    if (!hasData) return [];
    return points.slice(-range);
  }, [points, range, hasData]);

  const totals = useMemo(() => {
    return visible.reduce(
      (sum, point) => ({
        expenseVolume: sum.expenseVolume + Number(point.expenseVolume ?? 0),
        settlementVolume: sum.settlementVolume + Number(point.settlementVolume ?? 0),
        newUsers: sum.newUsers + Number(point.newUsers ?? 0),
        newGroups: sum.newGroups + Number(point.newGroups ?? 0),
        transactionCount: sum.transactionCount + Number(point.transactionCount ?? 0),
      }),
      { expenseVolume: 0, settlementVolume: 0, newUsers: 0, newGroups: 0, transactionCount: 0 },
    );
  }, [visible]);

  const maxVolume = useMemo(
    () =>
      visible.reduce(
        (max, point) => Math.max(max, Number(point.expenseVolume ?? 0), Number(point.settlementVolume ?? 0)),
        0,
      ),
    [visible],
  );

  const months = visible.map((point) => point.month);
  const hasAnyActivity = totals.transactionCount > 0 || totals.newUsers > 0 || totals.newGroups > 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <BarChart3 className="h-4 w-4 text-on-surface-variant shrink-0" aria-hidden="true" />
            <h2 className="text-title-md font-title text-on-surface">Platform Analytics</h2>
          </div>
          {hasData && (
            <div
              className="inline-flex items-center rounded-lg border border-outline-variant p-0.5 gap-0.5"
              role="group"
              aria-label="Analytics date range"
            >
              {RANGE_OPTIONS.map((option) => {
                const active = range === option.months;
                return (
                  <button
                    key={option.months}
                    type="button"
                    aria-pressed={active}
                    aria-label={option.ariaLabel}
                    onClick={() => setRange(option.months)}
                    className={[
                      'min-h-8 px-2.5 rounded-md text-label-sm font-label transition-colors',
                      active
                        ? 'bg-accent text-on-accent font-semibold'
                        : 'text-on-surface-variant hover:text-on-surface',
                    ].join(' ')}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-gutter-md">
        {!hasData ? (
          <p className="text-body-sm text-on-surface-variant">
            Monthly analytics is not available from the server yet.
          </p>
        ) : !hasAnyActivity ? (
          <p className="text-body-sm text-on-surface-variant">
            No activity in the selected period yet. Trends will appear when data exists.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-gutter-md gap-y-1 text-label-sm font-label">
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent" aria-hidden="true" />
                Expense volume
                <span className="text-on-surface font-medium tabular-nums">
                  {formatCurrency(totals.expenseVolume)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-sm bg-on-surface-variant/50" aria-hidden="true" />
                Settlement volume
                <span className="text-on-surface font-medium tabular-nums">
                  {formatCurrency(totals.settlementVolume)}
                </span>
              </span>
            </div>

            <div className="overflow-x-auto pb-1">
              <div
                role="img"
                aria-label={`Monthly expense and settlement volume for the last ${visible.length} months`}
                className="flex items-end gap-1.5 sm:gap-2 h-40"
                style={{ minWidth: visible.length > 6 ? 520 : undefined }}
              >
                {visible.map((point, index) => {
                  const expenseHeight = percentHeight(Number(point.expenseVolume ?? 0), maxVolume);
                  const settlementHeight = percentHeight(Number(point.settlementVolume ?? 0), maxVolume);
                  return (
                    <div key={point.month} className="flex-1 min-w-0 flex flex-col items-center gap-1.5 h-full">
                      <div className="flex-1 w-full flex items-end justify-center gap-1">
                        <motion.div
                          className="w-2.5 sm:w-3.5 rounded-t bg-accent"
                          initial={reduced ? false : { height: 0 }}
                          animate={{ height: expenseHeight }}
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { duration: 0.45, delay: index * 0.03, ease: [0.22, 1, 0.36, 1] }
                          }
                          title={`${formatMonthLong(point.month)} expense volume: ${formatCurrency(point.expenseVolume)}`}
                        />
                        <motion.div
                          className="w-2.5 sm:w-3.5 rounded-t bg-on-surface-variant/50"
                          initial={reduced ? false : { height: 0 }}
                          animate={{ height: settlementHeight }}
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { duration: 0.45, delay: 0.04 + index * 0.03, ease: [0.22, 1, 0.36, 1] }
                          }
                          title={`${formatMonthLong(point.month)} settlement volume: ${formatCurrency(point.settlementVolume)}`}
                        />
                      </div>
                      <span className="text-[10px] font-label text-on-surface-variant whitespace-nowrap">
                        {formatMonthShort(point.month)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Text alternative for the chart values. */}
            <ul className="sr-only">
              {visible.map((point) => (
                <li key={`summary-${point.month}`}>
                  {formatMonthLong(point.month)}: expense volume {formatCurrency(point.expenseVolume)},{' '}
                  settlement volume {formatCurrency(point.settlementVolume)},{' '}
                  {formatCount(point.newUsers)} new users, {formatCount(point.newGroups)} new groups,{' '}
                  {formatCount(point.transactionCount)} transactions.
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-1 gap-2.5 pt-gutter-sm border-t border-outline-variant">
              <MiniTrend
                label="New users"
                totalLabel={`+${formatCount(totals.newUsers)}`}
                values={visible.map((point) => Number(point.newUsers ?? 0))}
                months={months}
                barClass="bg-accent"
                reduced={reduced}
              />
              <MiniTrend
                label="New groups"
                totalLabel={`+${formatCount(totals.newGroups)}`}
                values={visible.map((point) => Number(point.newGroups ?? 0))}
                months={months}
                barClass="bg-success/70"
                reduced={reduced}
              />
              <MiniTrend
                label="Transactions"
                totalLabel={formatCount(totals.transactionCount)}
                values={visible.map((point) => Number(point.transactionCount ?? 0))}
                months={months}
                barClass="bg-on-surface-variant/50"
                reduced={reduced}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};
