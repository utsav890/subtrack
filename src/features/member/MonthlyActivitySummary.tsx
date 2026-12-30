import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  ReceiptText,
} from 'lucide-react';
import { apiClient, type MonthlyActivitySummaryResponse } from '../../services/apiClient';
import { StateBanner } from '../../components/ui/StateBanner';
import { formatCurrency } from '../../utils/format';

interface MonthCursor {
  year: number;
  month: number; // 0-11
}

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

/**
 * Animates a numeric value towards its target with a count-up effect.
 * It keeps the last displayed value so month changes animate from the old
 * value, and entrance animation is driven by the parent container only.
 */
function useCountUp(target: number, ready: boolean, reducedMotion: boolean): number {
  const [display, setDisplay] = useState(0);
  const latestRef = useRef(0);

  useEffect(() => {
    if (!ready) return;
    if (reducedMotion) {
      latestRef.current = target;
      setDisplay(target);
      return;
    }
    const from = latestRef.current;
    if (from === target) {
      setDisplay(target);
      return;
    }
    const controls = animate(from, target, {
      duration: 0.5,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (value) => {
        latestRef.current = value;
        setDisplay(value);
      },
      onComplete: () => {
        latestRef.current = target;
        setDisplay(target);
      },
    });
    return () => controls.stop();
  }, [target, ready, reducedMotion]);

  return display;
}

const containerVariants: Variants = {
  hidden: {},
  show: {
    transition: { staggerChildren: 0.06, delayChildren: 0.02 },
  },
};

const cardVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: 'easeOut' } },
};

interface SummaryCardProps {
  label: string;
  value: number;
  ready: boolean;
  money?: boolean;
  reducedMotion: boolean;
  icon: React.ReactNode;
  valueClass: string;
}

const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  ready,
  money = true,
  reducedMotion,
  icon,
  valueClass,
}) => {
  const display = useCountUp(value, ready, reducedMotion);
  const finalText = money ? formatCurrency(value) : String(Math.round(value));

  return (
    <motion.div
      variants={cardVariants}
      role="group"
      aria-label={`${label}: ${ready ? finalText : 'loading'}`}
      className="min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-label-sm font-label text-on-surface-variant leading-snug">{label}</p>
        {icon}
      </div>
      <p
        aria-hidden="true"
        className={`mt-1.5 text-title-lg font-display money tabular-nums break-words ${valueClass} ${
          ready ? '' : 'opacity-60'
        }`}
      >
        {ready ? (money ? formatCurrency(display) : Math.round(display)) : '—'}
      </p>
    </motion.div>
  );
};

export const MonthlyActivitySummary: React.FC = () => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const currentMonth = useMemo(currentMonthCursor, []);
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonthCursor());
  const [summary, setSummary] = useState<MonthlyActivitySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const monthKey = monthKeyOf(cursor);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient
      .getMonthlyActivitySummary(monthKey)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load monthly summary');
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

  const cards: Array<Omit<SummaryCardProps, 'ready' | 'reducedMotion'>> = [
    {
      label: 'Total expenses',
      value: summary?.totalExpenses ?? 0,
      valueClass: 'text-on-surface',
      icon: (
        <span className="w-8 h-8 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
          <ReceiptText className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />
        </span>
      ),
    },
    {
      label: 'Money received',
      value: summary?.moneyReceived ?? 0,
      valueClass: 'text-success',
      icon: (
        <span className="w-8 h-8 rounded-lg bg-success-container flex items-center justify-center shrink-0">
          <ArrowDownLeft className="h-4 w-4 text-success" aria-hidden="true" />
        </span>
      ),
    },
    {
      label: 'Money paid',
      value: summary?.moneyPaid ?? 0,
      valueClass: 'text-on-surface',
      icon: (
        <span className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center shrink-0">
          <ArrowUpRight className="h-4 w-4 text-on-surface-variant" aria-hidden="true" />
        </span>
      ),
    },
    {
      label: 'Transactions',
      value: summary?.transactionCount ?? 0,
      money: false,
      valueClass: 'text-on-surface',
      icon: (
        <span className="w-8 h-8 rounded-lg bg-accent-tint flex items-center justify-center shrink-0">
          <ListChecks className="h-4 w-4 text-on-accent-tint" aria-hidden="true" />
        </span>
      ),
    },
  ];

  return (
    <section aria-labelledby="monthly-summary-heading" aria-busy={loading} className="space-y-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="min-w-0">
          <h2 id="monthly-summary-heading" className="text-label-md font-label text-on-surface-variant">
            Monthly summary
          </h2>
          <div className="h-6 overflow-hidden" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={monthKey}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.16, ease: 'easeOut' }}
                className="text-title-md font-title text-on-surface whitespace-nowrap"
              >
                {monthLabel(cursor)}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => setCursor((value) => shiftMonth(value, -1))}
            className="w-11 h-11 rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low inline-flex items-center justify-center transition-colors duration-state-change focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next month"
            disabled={!canGoNext}
            onClick={() => setCursor((value) => (isAfter(shiftMonth(value, 1), currentMonth) ? value : shiftMonth(value, 1)))}
            className="w-11 h-11 rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low inline-flex items-center justify-center transition-colors duration-state-change focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40 disabled:pointer-events-none"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <StateBanner
          variant="error"
          compact
          title="Could not load monthly summary"
          description={error}
          actionLabel="Retry"
          onAction={() => setReloadToken((value) => value + 1)}
        />
      ) : (
        <motion.div
          variants={containerVariants}
          initial={prefersReducedMotion ? false : 'hidden'}
          animate="show"
          className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm"
        >
          {cards.map((card) => (
            <SummaryCard
              key={card.label}
              {...card}
              ready={Boolean(summary)}
              reducedMotion={prefersReducedMotion}
            />
          ))}
        </motion.div>
      )}
    </section>
  );
};
