import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, TrendingDown, TrendingUp } from 'lucide-react';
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
  hasData?: boolean;
}

export interface DailyAnalyticsPoint {
  date: string;
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
  hasData?: boolean;
}

type RangeKey = '7d' | '30d' | '6m' | '12m' | 'custom';

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; ariaLabel: string }> = [
  { key: '7d', label: '7D', ariaLabel: 'Last 7 days' },
  { key: '30d', label: '30D', ariaLabel: 'Last 30 days' },
  { key: '6m', label: '6M', ariaLabel: 'Last 6 months' },
  { key: '12m', label: '12M', ariaLabel: 'Last 12 months' },
  { key: 'custom', label: 'Custom', ariaLabel: 'Custom month range' },
];

interface ChartPoint {
  key: string;
  labelShort: string;
  labelLong: string;
  expenseVolume: number;
  expenseCount: number;
  settlementVolume: number;
  settlementCount: number;
  newUsers: number;
  newGroups: number;
  transactionCount: number;
  hasData: boolean;
}

interface ChangeResult {
  label: string;
  direction: 'up' | 'down' | 'flat';
}

function parseMonth(month: string): Date {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year || 2000, (monthNumber || 1) - 1, 1));
}

function parseDay(date: string): Date {
  const [year, monthNumber, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year || 2000, (monthNumber || 1) - 1, day || 1));
}

function formatMonthShort(month: string): string {
  const date = parseMonth(month);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(date);
}

function formatMonthLong(month: string): string {
  const date = parseMonth(month);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function formatDayShort(date: string): string {
  return String(parseDay(date).getUTCDate());
}

function formatDayLong(date: string): string {
  const parsed = parseDay(date);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

function formatCount(value: number): string {
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

function formatSignedCount(value: number): string {
  return `${value > 0 ? '+' : ''}${formatCount(value)}`;
}

function formatAxisValue(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e7) return `₹${(value / 1e7).toFixed(abs % 1e7 === 0 ? 0 : 1)}Cr`;
  if (abs >= 1e5) return `₹${(value / 1e5).toFixed(abs % 1e5 === 0 ? 0 : 1)}L`;
  if (abs >= 1e3) return `₹${(value / 1e3).toFixed(abs % 1e3 === 0 ? 0 : 1)}K`;
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function niceMax(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const exponent = Math.floor(Math.log10(value));
  const base = 10 ** exponent;
  const fraction = value / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 3 ? 3 : fraction <= 5 ? 5 : 10;
  return nice * base;
}

function percentHeight(value: number, max: number): string {
  if (max <= 0 || value <= 0) return '0%';
  return `${Math.min(100, Math.max(2, (value / max) * 100))}%`;
}

/** Returns null when a percentage change is not valid (no prior period). */
function computeChange(current: number, previous: number | null | undefined): ChangeResult | null {
  if (previous === null || previous === undefined || !Number.isFinite(previous)) return null;
  if (previous === 0) {
    if (current === 0) return { label: '0%', direction: 'flat' };
    // No usable baseline: do not invent a "New" trend.
    return null;
  }
  const pct = ((current - previous) / previous) * 100;
  if (!Number.isFinite(pct)) return null;
  const rounded = Math.abs(pct) >= 100 ? Math.round(pct) : Math.round(pct * 10) / 10;
  if (rounded === 0) return { label: '0%', direction: 'flat' };
  return {
    label: `${rounded > 0 ? '+' : ''}${rounded}%`,
    direction: rounded > 0 ? 'up' : 'down',
  };
}

function sumPoints(points: ChartPoint[], field: keyof Pick<ChartPoint, 'expenseVolume' | 'settlementVolume' | 'newUsers' | 'newGroups' | 'transactionCount'>): number {
  return points.reduce((sum, point) => sum + Number(point[field] ?? 0), 0);
}

const ChangeBadge: React.FC<{ change: ChangeResult | null; suffix?: string }> = ({ change, suffix }) => {
  if (!change) return null;
  const Icon = change.direction === 'up' ? TrendingUp : change.direction === 'down' ? TrendingDown : null;
  const colorClass =
    change.direction === 'up'
      ? 'text-success'
      : change.direction === 'down'
        ? 'text-danger'
        : 'text-on-surface-variant';
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-label tabular-nums ${colorClass}`}>
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {change.label}
      {suffix && <span className="text-on-surface-variant font-normal"> {suffix}</span>}
    </span>
  );
};

const SummaryTile: React.FC<{
  label: string;
  totalLabel: string;
  values: Array<{ value: number; hasData: boolean; title: string; currency?: boolean }>;
  barClass: string;
  change: ChangeResult | null;
  changeSuffix: string;
  reduced: boolean;
  wide?: boolean;
}> = ({ label, totalLabel, values, barClass, change, changeSuffix, reduced, wide = false }) => {
  const hasHistory = values.some((item) => item.hasData);
  const max = values.reduce((highest, item) => (item.hasData ? Math.max(highest, item.value) : highest), 0);
  const changeBadge = change ? <ChangeBadge change={change} suffix={changeSuffix} /> : null;
  return (
    <div
      className={[
        'rounded-xl border border-outline-variant bg-surface-container-lowest p-2.5 min-w-0',
        wide ? 'col-span-2 flex-row items-center gap-3' : 'flex flex-col gap-1.5',
      ].join(' ')}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-label text-on-surface-variant truncate">{label}</p>
        <p className="text-body-sm font-medium text-on-surface tabular-nums truncate">{totalLabel}</p>
        {wide && <div className="min-h-[14px] mt-0.5">{changeBadge}</div>}
      </div>
      {hasHistory ? (
        <div className={`flex items-end gap-0.5 h-6 ${wide ? 'w-24 shrink-0' : ''}`} aria-hidden="true">
          {values.map((item, index) => {
            if (!item.hasData) {
              return (
                <div key={`${index}-${label}`} className="flex-1 min-w-[3px] h-full flex items-end">
                  <span
                    className="w-full h-1 rounded-sm border border-dashed border-outline-variant/70"
                    title={`${item.title}: no historical data`}
                  />
                </div>
              );
            }
            return (
              <motion.div
                key={`${index}-${label}`}
                className={`flex-1 min-w-[3px] rounded-t ${barClass} ${item.value > 0 ? '' : 'opacity-40'}`}
                initial={reduced ? false : { height: 0 }}
                animate={{ height: item.value > 0 ? percentHeight(item.value, max) : '2px' }}
                transition={reduced ? { duration: 0 } : { duration: 0.4, delay: index * 0.02, ease: [0.22, 1, 0.36, 1] }}
                title={`${item.title}: ${item.currency ? formatCurrency(item.value) : formatCount(item.value)}`}
              />
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-on-surface-variant">No historical data</p>
      )}
      {!wide && <div className="min-h-[14px]">{changeBadge}</div>}
    </div>
  );
};

export const AdminAnalytics: React.FC<{
  points: MonthlyAnalyticsPoint[];
  dailyPoints?: DailyAnalyticsPoint[];
  loading?: boolean;
}> = ({ points, dailyPoints = [], loading = false }) => {
  const prefersReduced = useReducedMotion();
  const reduced = Boolean(prefersReduced);
  const [range, setRange] = useState<RangeKey>('6m');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const hasMonthly = Array.isArray(points) && points.length > 0;

  const monthlyPoints = useMemo<ChartPoint[]>(
    () =>
      (Array.isArray(points) ? points : []).map((point) => ({
        key: point.month,
        labelShort: formatMonthShort(point.month),
        labelLong: formatMonthLong(point.month),
        expenseVolume: Number(point.expenseVolume ?? 0),
        expenseCount: Number(point.expenseCount ?? 0),
        settlementVolume: Number(point.settlementVolume ?? 0),
        settlementCount: Number(point.settlementCount ?? 0),
        newUsers: Number(point.newUsers ?? 0),
        newGroups: Number(point.newGroups ?? 0),
        transactionCount: Number(point.transactionCount ?? 0),
        hasData: point.hasData !== false,
      })),
    [points],
  );

  const dailyChartPoints = useMemo<ChartPoint[]>(
    () =>
      (Array.isArray(dailyPoints) ? dailyPoints : []).map((point) => ({
        key: point.date,
        labelShort: formatDayShort(point.date),
        labelLong: formatDayLong(point.date),
        expenseVolume: Number(point.expenseVolume ?? 0),
        expenseCount: Number(point.expenseCount ?? 0),
        settlementVolume: Number(point.settlementVolume ?? 0),
        settlementCount: Number(point.settlementCount ?? 0),
        newUsers: Number(point.newUsers ?? 0),
        newGroups: Number(point.newGroups ?? 0),
        transactionCount: Number(point.transactionCount ?? 0),
        hasData: point.hasData !== false,
      })),
    [dailyPoints],
  );

  useEffect(() => {
    if (monthlyPoints.length === 0) return;
    setCustomStart((current) => current || monthlyPoints[Math.max(0, monthlyPoints.length - 3)].key);
    setCustomEnd((current) => current || monthlyPoints[monthlyPoints.length - 1].key);
  }, [monthlyPoints]);

  const rangeUsesDaily = range === '7d' || range === '30d';
  const activeSeries = rangeUsesDaily ? dailyChartPoints : monthlyPoints;

  const customInvalid = range === 'custom' && Boolean(customStart && customEnd && customStart > customEnd);

  const visible = useMemo<ChartPoint[]>(() => {
    if (range === '7d') return dailyChartPoints.slice(-7);
    if (range === '30d') return dailyChartPoints.slice(-30);
    if (range === '12m') return monthlyPoints.slice(-12);
    if (range === 'custom') {
      if (!customStart || !customEnd || customStart > customEnd) return [];
      return monthlyPoints.filter((point) => point.key >= customStart && point.key <= customEnd);
    }
    return monthlyPoints.slice(-6);
  }, [range, dailyChartPoints, monthlyPoints, customStart, customEnd]);

  const previousWindow = useMemo<ChartPoint[]>(() => {
    if (!rangeUsesDaily && range === 'custom') {
      if (visible.length === 0) return [];
      const firstIndex = monthlyPoints.findIndex((point) => point.key === visible[0].key);
      const startIndex = firstIndex - visible.length;
      if (startIndex < 0) return [];
      return monthlyPoints.slice(startIndex, firstIndex);
    }
    if (activeSeries.length === 0 || visible.length === 0) return [];
    const lastVisibleIndex = activeSeries.findIndex((point) => point.key === visible[visible.length - 1].key);
    const startIndex = lastVisibleIndex - visible.length + 1 - visible.length;
    if (startIndex < 0) return [];
    return activeSeries.slice(startIndex, startIndex + visible.length);
  }, [rangeUsesDaily, range, visible, monthlyPoints, activeSeries]);

  const totals = useMemo(
    () => ({
      expenseVolume: sumPoints(visible, 'expenseVolume'),
      settlementVolume: sumPoints(visible, 'settlementVolume'),
      newUsers: sumPoints(visible, 'newUsers'),
      newGroups: sumPoints(visible, 'newGroups'),
      transactionCount: sumPoints(visible, 'transactionCount'),
    }),
    [visible],
  );

  const previousTotals = useMemo(
    () =>
      previousWindow.length > 0
        ? {
            expenseVolume: sumPoints(previousWindow, 'expenseVolume'),
            settlementVolume: sumPoints(previousWindow, 'settlementVolume'),
            newUsers: sumPoints(previousWindow, 'newUsers'),
            newGroups: sumPoints(previousWindow, 'newGroups'),
            transactionCount: sumPoints(previousWindow, 'transactionCount'),
          }
        : null,
    [previousWindow],
  );

  const maxVolume = useMemo(
    () =>
      visible.reduce(
        (max, point) =>
          point.hasData ? Math.max(max, point.expenseVolume, point.settlementVolume) : max,
        0,
      ),
    [visible],
  );
  const axisMax = useMemo(() => niceMax(maxVolume), [maxVolume]);
  const axisTicks = useMemo(() => [1, 0.8, 0.6, 0.4, 0.2, 0].map((ratio) => ratio * axisMax), [axisMax]);

  const selected = useMemo<ChartPoint | null>(() => {
    if (visible.length === 0) return null;
    return visible.find((point) => point.key === selectedKey) ?? visible[visible.length - 1];
  }, [visible, selectedKey]);

  const selectedPrevious = useMemo<ChartPoint | null>(() => {
    if (!selected) return null;
    const index = activeSeries.findIndex((point) => point.key === selected.key);
    if (index <= 0) return null;
    return activeSeries[index - 1];
  }, [selected, activeSeries]);

  const comparisonSuffix = rangeUsesDaily
    ? range === '7d'
      ? 'vs prev 7 days'
      : 'vs prev 30 days'
    : range === '6m'
      ? 'vs prev 6 months'
      : range === '12m'
        ? 'vs prev 12 months'
        : 'vs prev period';

  const rangeTotalLabel = rangeUsesDaily
    ? range === '7d'
      ? 'Last 7 days'
      : 'Last 30 days'
    : range === '6m'
      ? 'Last 6 months'
      : range === '12m'
        ? 'Last 12 months'
        : `${visible.length} ${visible.length === 1 ? 'month' : 'months'}`;

  const selectedPreviousValid = selectedPrevious && selectedPrevious.hasData ? selectedPrevious : null;

  const unavailableMessage = rangeUsesDaily
    ? 'Daily analytics is not available from the server yet.'
    : 'Monthly analytics is not available from the server yet.';

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="min-w-0">
            <div className="flex items-center gap-gutter-sm">
              <span className="w-9 h-9 rounded-xl bg-sky text-on-sky flex items-center justify-center shrink-0" aria-hidden="true">
                <BarChart3 className="h-4 w-4" />
              </span>
              <h2 className="text-title-md font-title text-on-surface">Platform Analytics</h2>
            </div>

          </div>
          {hasMonthly && (
            <div
              className="inline-flex flex-wrap items-center rounded-xl border border-outline-variant bg-surface-container-low/70 p-0.5 gap-0.5"
              role="group"
              aria-label="Analytics date range"
            >
              {RANGE_OPTIONS.map((option) => {
                const active = range === option.key;
                return (
                  <motion.button
                    key={option.key}
                    type="button"
                    aria-pressed={active}
                    aria-label={option.ariaLabel}
                    onClick={() => {
                      setRange(option.key);
                      setSelectedKey(null);
                    }}
                    whileTap={reduced ? undefined : { scale: 0.97 }}
                    className={[
                      'relative min-h-11 sm:min-h-8 px-2.5 rounded-lg text-label-sm font-label transition-colors cursor-pointer',
                      active
                        ? 'text-on-mint font-semibold'
                        : 'text-on-surface-variant hover:text-on-surface',
                    ].join(' ')}
                  >
                    {active && (
                      <motion.span
                        layoutId={reduced ? undefined : 'admin-analytics-range-pill'}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-mint shadow-xs"
                      />
                    )}
                    <span className="relative z-10">{option.label}</span>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-gutter-md">
        {range === 'custom' && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-label-sm font-label text-on-surface-variant">
              Start month
              <input
                type="month"
                aria-label="Start month"
                value={customStart}
                min={monthlyPoints[0]?.key}
                max={monthlyPoints[monthlyPoints.length - 1]?.key}
                onChange={(event) => {
                  setCustomStart(event.target.value);
                  setSelectedKey(null);
                }}
                className="min-h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 text-body-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1 text-label-sm font-label text-on-surface-variant">
              End month
              <input
                type="month"
                aria-label="End month"
                value={customEnd}
                min={monthlyPoints[0]?.key}
                max={monthlyPoints[monthlyPoints.length - 1]?.key}
                onChange={(event) => {
                  setCustomEnd(event.target.value);
                  setSelectedKey(null);
                }}
                className="min-h-9 rounded-lg border border-outline-variant bg-surface-container-lowest px-2.5 text-body-sm text-on-surface"
              />
            </label>
          </div>
        )}

        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading analytics">
            <span className="skeleton-bone block h-4 w-48 rounded-md" aria-hidden="true" />
            <span className="skeleton-bone block h-40 w-full rounded-lg" aria-hidden="true" />
            <span className="skeleton-bone block h-4 w-32 rounded-md" aria-hidden="true" />
          </div>
        ) : !hasMonthly ? (
          <p className="text-body-sm text-on-surface-variant">{unavailableMessage}</p>
        ) : customInvalid ? (
          <p className="text-body-sm text-warning">
            The start month must be before or equal to the end month.
          </p>
        ) : visible.length === 0 ? (
          <p className="text-body-sm text-on-surface-variant">{unavailableMessage}</p>
        ) : (
          <motion.div
            key={`${range}-${visible[0]?.key}-${visible[visible.length - 1]?.key}-${visible.length}`}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2, ease: 'easeOut' }}
            className="space-y-gutter-md"
          >
            <div className="flex gap-2">
              {/* Y-axis value scale */}
              <div
                className="flex flex-col justify-between h-32 sm:h-40 shrink-0 text-[10px] font-label text-on-surface-variant tabular-nums text-right pr-1 select-none"
                aria-hidden="true"
              >
                {axisTicks.map((tick, index) => (
                  <span key={index} className="leading-none">
                    {formatAxisValue(tick)}
                  </span>
                ))}
              </div>

              <div className="relative flex-1 min-w-0 overflow-x-auto pb-1">
                {/* Subtle horizontal reference gridlines */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1 bottom-6 flex flex-col justify-between"
                >
                  {axisTicks.map((_, idx) => (
                    <span
                      key={idx}
                      className="w-full border-b border-dashed border-outline-variant/45"
                    />
                  ))}
                </div>
                <div
                  role="group"
                  aria-label={`Monthly chart: expense and confirmed payment volume for ${visible.length} ${rangeUsesDaily ? 'days' : 'months'}. Select a bar group to see exact values.`}
                  className="relative flex items-stretch gap-1.5 sm:gap-2 h-32 sm:h-40"
                  style={{ minWidth: visible.length > 12 ? 720 : undefined }}
                >
                  {visible.map((point, index) => {
                    const isSelected = selected?.key === point.key;
                    const expenseHeight = percentHeight(point.expenseVolume, axisMax);
                    const paymentHeight = percentHeight(point.settlementVolume, axisMax);
                    const hasExpense = point.hasData && point.expenseVolume > 0;
                    const hasPayment = point.hasData && point.settlementVolume > 0;
                    return (
                      <button
                        key={point.key}
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={`${point.labelLong}${point.hasData ? '' : ', no historical data'}: expense volume ${formatCurrency(point.expenseVolume)}, confirmed payments ${formatCurrency(point.settlementVolume)}, ${formatCount(point.transactionCount)} transactions`}
                        onClick={() => setSelectedKey(point.key)}
                        className={[
                          'flex-1 min-w-[18px] h-full flex flex-col items-center gap-1.5 rounded-lg px-0.5 pt-1 pb-0.5 transition-colors',
                          isSelected
                            ? 'bg-sky/35 ring-1 ring-sky-strong/50'
                            : 'hover:bg-surface-container-low',
                        ].join(' ')}
                      >
                        <div className="flex-1 w-full flex items-end justify-center gap-1 min-h-0">
                          {!point.hasData ? (
                            <div className="w-full max-w-6 h-full flex items-end justify-center" aria-hidden="true">
                              <span className="w-2.5 sm:w-3.5 h-1.5 rounded-sm border border-dashed border-outline-variant/70 bg-surface-container-low" />
                            </div>
                          ) : (
                            <>
                              <motion.div
                                className={`w-2.5 sm:w-3.5 rounded-t ${hasExpense ? 'bg-sky-strong' : 'bg-sky-strong/35'}`}
                                initial={reduced ? false : { height: 0 }}
                                animate={{ height: hasExpense ? expenseHeight : '2px' }}
                                transition={
                                  reduced
                                    ? { duration: 0 }
                                    : { duration: 0.45, delay: index * 0.025, ease: [0.22, 1, 0.36, 1] }
                                }
                                title={`${point.labelLong} expense volume: ${formatCurrency(point.expenseVolume)}`}
                              />
                              <motion.div
                                className={`w-2.5 sm:w-3.5 rounded-t ${hasPayment ? 'bg-lavender-strong' : 'bg-lavender-strong/30'}`}
                                initial={reduced ? false : { height: 0 }}
                                animate={{ height: hasPayment ? paymentHeight : '2px' }}
                                transition={
                                  reduced
                                    ? { duration: 0 }
                                    : { duration: 0.45, delay: 0.04 + index * 0.025, ease: [0.22, 1, 0.36, 1] }
                                }
                                title={`${point.labelLong} confirmed payments: ${formatCurrency(point.settlementVolume)}`}
                              />
                            </>
                          )}
                        </div>
                        <span
                          className={[
                            'text-[10px] font-label whitespace-nowrap',
                            isSelected ? 'text-on-surface font-semibold' : 'text-on-surface-variant',
                            point.hasData ? '' : 'opacity-60',
                          ].join(' ')}
                        >
                          {point.labelShort}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <p className="text-[11px] text-on-surface-variant flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-2 rounded-sm bg-sky-strong" aria-hidden="true" /> Expense volume
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-2 rounded-sm bg-lavender-strong" aria-hidden="true" /> Confirmed payments
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-1 rounded-sm border border-dashed border-outline-variant" aria-hidden="true" /> No
                  historical data
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-0.5 bg-sky-strong/35 rounded" aria-hidden="true" /> Zero activity
                </span>
              </p>
              {visible.some((point) => !point.hasData) && (
                <p className="text-[11px] text-on-surface-variant">
                  Dashed marks are periods before recorded history. They are missing data, not zero
                  activity.
                </p>
              )}
            </div>

            {/* Selected period detail */}
            {selected && (
              <motion.div
                key={`detail-${selected.key}`}
                initial={reduced ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduced ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
                className="rounded-2xl border border-sky-strong/15 bg-sky/25 p-gutter-sm sm:p-gutter-md"
                aria-live="polite"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-body-sm font-title font-medium text-on-surface">
                    {selected.labelLong}
                  </h3>
                  <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2 text-[11px] font-label text-on-surface-variant">
                    <span>{selected.hasData ? 'Exact values' : 'No historical data'}</span>
                    {selected.hasData && selectedPreviousValid && (
                      <span>vs {selectedPreviousValid.labelLong}</span>
                    )}
                  </span>
                </div>
                {!selected.hasData ? (
                  <p className="text-body-xs text-on-surface-variant mt-1">
                    No records exist before this period. This is missing history, not zero activity.
                  </p>
                ) : (
                  <>
                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2.5">
                      <div className="rounded-xl bg-surface-container-lowest/70 px-2.5 py-2">
                        <dt className="text-[11px] font-label text-on-surface-variant">Expense volume</dt>
                        <dd className="text-body-sm font-medium text-on-surface tabular-nums">
                          {formatCurrency(selected.expenseVolume)}
                        </dd>
                        <dd className="text-[11px] text-on-surface-variant">
                          {formatCount(selected.expenseCount)}{' '}
                          {selected.expenseCount === 1 ? 'valid expense' : 'valid expenses'}
                        </dd>
                        <dd className="mt-0.5">
                          <ChangeBadge
                            change={computeChange(
                              selected.expenseVolume,
                              selectedPreviousValid?.expenseVolume ?? null,
                            )}
                          />
                        </dd>
                      </div>
                      <div className="rounded-xl bg-surface-container-lowest/70 px-2.5 py-2">
                        <dt className="text-[11px] font-label text-on-surface-variant">Confirmed payments</dt>
                        <dd className="text-body-sm font-medium text-on-surface tabular-nums">
                          {formatCurrency(selected.settlementVolume)}
                        </dd>
                        <dd className="text-[11px] text-on-surface-variant">
                          {formatCount(selected.settlementCount)}{' '}
                          {selected.settlementCount === 1 ? 'confirmed payment' : 'confirmed payments'}
                        </dd>
                        <dd className="mt-0.5">
                          <ChangeBadge
                            change={computeChange(
                              selected.settlementVolume,
                              selectedPreviousValid?.settlementVolume ?? null,
                            )}
                          />
                        </dd>
                      </div>
                      <div className="rounded-xl bg-surface-container-lowest/70 px-2.5 py-2">
                        <dt className="text-[11px] font-label text-on-surface-variant">Transactions</dt>
                        <dd className="text-body-sm font-medium text-on-surface tabular-nums">
                          {formatCount(selected.transactionCount)}
                        </dd>
                        <dd className="text-[11px] text-on-surface-variant">Expenses + payments</dd>
                        <dd className="mt-0.5">
                          <ChangeBadge
                            change={computeChange(
                              selected.transactionCount,
                              selectedPreviousValid?.transactionCount ?? null,
                            )}
                          />
                        </dd>
                      </div>
                      <div className="rounded-xl bg-surface-container-lowest/70 px-2.5 py-2">
                        <dt className="text-[11px] font-label text-on-surface-variant">New users</dt>
                        <dd className="text-body-sm font-medium text-on-surface tabular-nums">
                          {formatSignedCount(selected.newUsers)}
                        </dd>
                        <dd className="mt-0.5">
                          <ChangeBadge
                            change={computeChange(
                              selected.newUsers,
                              selectedPreviousValid?.newUsers ?? null,
                            )}
                          />
                        </dd>
                      </div>
                      <div className="col-span-2 sm:col-span-1 rounded-xl bg-surface-container-lowest/70 px-2.5 py-2 flex items-center justify-between sm:block">
                        <div>
                          <dt className="text-[11px] font-label text-on-surface-variant">New groups</dt>
                          <dd className="text-body-sm font-medium text-on-surface tabular-nums">
                            {formatSignedCount(selected.newGroups)}
                          </dd>
                        </div>
                        <dd className="mt-0.5">
                          <ChangeBadge
                            change={computeChange(
                              selected.newGroups,
                              selectedPreviousValid?.newGroups ?? null,
                            )}
                          />
                        </dd>
                      </div>
                    </dl>
                    {!selectedPreviousValid && (
                      <p className="text-body-xs text-on-surface-variant mt-2">
                        No prior-period data to compare.
                      </p>
                    )}
                    {selected.expenseVolume === 0 &&
                      selected.settlementVolume === 0 &&
                      selected.newUsers === 0 &&
                      selected.newGroups === 0 && (
                        <p className="text-body-xs text-on-surface-variant mt-2">
                          Zero activity recorded in this period. This is a real zero, not missing data.
                        </p>
                      )}
                  </>
                )}
              </motion.div>
            )}

            <ul className="sr-only">
              {visible.map((point) => (
                <li key={`summary-${point.key}`}>
                  {point.labelLong}
                  {point.hasData ? '' : ' (no historical data)'}: expense volume{' '}
                  {formatCurrency(point.expenseVolume)}, confirmed payments{' '}
                  {formatCurrency(point.settlementVolume)}, {formatCount(point.newUsers)} new users,{' '}
                  {formatCount(point.newGroups)} new groups, {formatCount(point.transactionCount)} transactions.
                </li>
              ))}
            </ul>

            <div className="pt-gutter-sm border-t border-outline-variant space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-body-sm font-title font-medium text-on-surface">Totals</h3>
                <span className="text-[11px] font-label text-on-surface-variant">{rangeTotalLabel}</span>
              </div>
              {!previousTotals && (
                <p className="text-[11px] text-on-surface-variant">
                  No prior-period data to compare. Showing totals only.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <SummaryTile
                  label="Expense volume"
                  totalLabel={formatCurrency(totals.expenseVolume)}
                  values={visible.map((point) => ({
                    value: point.expenseVolume,
                    hasData: point.hasData,
                    title: point.labelLong,
                    currency: true,
                  }))}
                  barClass="bg-sky-strong"
                  change={previousTotals ? computeChange(totals.expenseVolume, previousTotals.expenseVolume) : null}
                  changeSuffix={comparisonSuffix}
                  reduced={reduced}
                />
                <SummaryTile
                  label="Confirmed payments"
                  totalLabel={formatCurrency(totals.settlementVolume)}
                  values={visible.map((point) => ({
                    value: point.settlementVolume,
                    hasData: point.hasData,
                    title: point.labelLong,
                    currency: true,
                  }))}
                  barClass="bg-lavender-strong"
                  change={
                    previousTotals
                      ? computeChange(totals.settlementVolume, previousTotals.settlementVolume)
                      : null
                  }
                  changeSuffix={comparisonSuffix}
                  reduced={reduced}
                />
                <SummaryTile
                  label="Transactions"
                  totalLabel={formatCount(totals.transactionCount)}
                  values={visible.map((point) => ({
                    value: point.transactionCount,
                    hasData: point.hasData,
                    title: point.labelLong,
                  }))}
                  barClass="bg-lavender-strong/70"
                  change={
                    previousTotals
                      ? computeChange(totals.transactionCount, previousTotals.transactionCount)
                      : null
                  }
                  changeSuffix={comparisonSuffix}
                  reduced={reduced}
                />
                <SummaryTile
                  label="New users"
                  totalLabel={formatSignedCount(totals.newUsers)}
                  values={visible.map((point) => ({
                    value: point.newUsers,
                    hasData: point.hasData,
                    title: point.labelLong,
                  }))}
                  barClass="bg-peach-strong"
                  change={previousTotals ? computeChange(totals.newUsers, previousTotals.newUsers) : null}
                  changeSuffix={comparisonSuffix}
                  reduced={reduced}
                />
                <SummaryTile
                  label="New groups"
                  totalLabel={formatSignedCount(totals.newGroups)}
                  values={visible.map((point) => ({
                    value: point.newGroups,
                    hasData: point.hasData,
                    title: point.labelLong,
                  }))}
                  barClass="bg-sage-strong"
                  change={previousTotals ? computeChange(totals.newGroups, previousTotals.newGroups) : null}
                  changeSuffix={comparisonSuffix}
                  reduced={reduced}
                  wide
                />
              </div>
            </div>
          </motion.div>
        )}
      </CardContent>
    </Card>
  );
};
