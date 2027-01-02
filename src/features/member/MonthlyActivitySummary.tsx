import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useReducedMotion, type Variants } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, ReceiptText, Repeat } from 'lucide-react';
import { apiClient, type MonthlyActivitySummaryResponse } from '../../services/apiClient';
import { StateBanner } from '../../components/ui/StateBanner';
import { PastelDecoration, PastelPanel } from '../../components/finance/FinUI';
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
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
};

type SummaryTone = 'mint' | 'peach' | 'sky' | 'lavender';

const TONE_TEXT: Record<SummaryTone, { label: string; value: string; icon: string }> = {
  mint: { label: 'text-on-mint/75', value: 'text-on-mint', icon: 'bg-white/45 text-on-mint' },
  peach: { label: 'text-on-peach/75', value: 'text-on-peach', icon: 'bg-white/45 text-on-peach' },
  sky: { label: 'text-on-sky/75', value: 'text-on-sky', icon: 'bg-white/45 text-on-sky' },
  lavender: { label: 'text-on-lavender/75', value: 'text-on-lavender', icon: 'bg-white/45 text-on-lavender' },
};

interface SummaryCardProps {
  label: string;
  value: number;
  ready: boolean;
  money?: boolean;
  reducedMotion: boolean;
  tone: SummaryTone;
  icon: React.ReactNode;
}

const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  ready,
  money = true,
  reducedMotion,
  tone,
  icon,
}) => {
  const display = useCountUp(value, ready, reducedMotion);
  const finalText = money ? formatCurrency(value) : String(Math.round(value));
  const colors = TONE_TEXT[tone];

  return (
    <motion.div
      variants={cardVariants}
      role="group"
      aria-label={`${label}: ${ready ? finalText : 'loading'}`}
      className="min-w-0"
    >
      <PastelPanel tone={tone} className="relative h-full overflow-hidden rounded-2xl p-gutter-md">
        <PastelDecoration tone={tone} />
        <div className="relative flex items-start justify-between gap-2">
          <p className={`text-label-sm font-label leading-snug ${colors.label}`}>{label}</p>
          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${colors.icon}`} aria-hidden="true">
            {icon}
          </span>
        </div>
        <p
          aria-hidden="true"
          className={`relative mt-1.5 text-title-lg font-display money tabular-nums break-words ${colors.value} ${
            ready ? '' : 'opacity-60'
          }`}
        >
          {ready ? (money ? formatCurrency(display) : Math.round(display)) : '—'}
        </p>
      </PastelPanel>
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
      tone: 'peach',
      icon: <ReceiptText className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Money received',
      value: summary?.moneyReceived ?? 0,
      tone: 'mint',
      icon: <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Money paid',
      value: summary?.moneyPaid ?? 0,
      tone: 'sky',
      icon: <ArrowUpRight className="h-4 w-4" aria-hidden="true" />,
    },
    {
      label: 'Transactions',
      value: summary?.transactionCount ?? 0,
      money: false,
      tone: 'lavender',
      icon: <Repeat className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  return (
    <section aria-labelledby="monthly-summary-heading" aria-busy={loading} className="space-y-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <div className="min-w-0">
          <h2 id="monthly-summary-heading" className="text-title-md font-title text-on-surface">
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
