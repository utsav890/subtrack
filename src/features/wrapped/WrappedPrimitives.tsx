import React, { useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform, useReducedMotion } from 'framer-motion';
import { formatCurrency } from '../../utils/format';
import {
  normalizeWrappedCategoryPercentages,
  type WrappedCategorySlice,
  type WrappedMoneyFlow,
} from './wrappedData';
import { pluralize } from '../../utils/format';

/**
 * Spring-animated INR currency / integer counter using Framer Motion useSpring + useTransform.
 */
export const WrappedCounter: React.FC<{
  value: number;
  isCurrency?: boolean;
  suffix?: string;
  skipAnimation?: boolean;
  className?: string;
}> = ({ value, isCurrency = true, suffix = '', skipAnimation = false, className = '' }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);

  const spring = useSpring(instant ? value : 0, {
    stiffness: 90,
    damping: 20,
    mass: 0.8,
  });

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  const formatted = useTransform(spring, (latest) => {
    const rounded = Math.round(latest * 100) / 100;
    return isCurrency ? `${formatCurrency(rounded)}${suffix}` : `${rounded}${suffix}`;
  });

  if (instant) {
    return (
      <span className={`tabular-nums ${className}`}>
        {isCurrency
          ? `${formatCurrency(Math.round(value * 100) / 100)}${suffix}`
          : `${Math.round(value)}${suffix}`}
      </span>
    );
  }

  return <motion.span className={`tabular-nums ${className}`}>{formatted}</motion.span>;
};

export interface WrappedDonutSegment extends WrappedCategorySlice {
  dashLength: number;
  offset: number;
}

export function buildWrappedDonutSegments(
  slices: WrappedCategorySlice[],
  radius = 64,
): WrappedDonutSegment[] {
  const normalizedSlices = normalizeWrappedCategoryPercentages(slices);
  const circumference = 2 * Math.PI * radius;
  const total = normalizedSlices.reduce(
    (sum, slice) => sum + (Number.isFinite(slice.amount) ? Math.max(0, slice.amount) : 0),
    0,
  );
  const nonZeroCount = normalizedSlices.filter((slice) => slice.amount > 0).length;
  const gap = nonZeroCount > 1 ? 2 : 0;
  const availableLength = Math.max(0, circumference - gap * nonZeroCount);
  let offset = 0;

  return normalizedSlices.map((slice) => {
    const amount = Number.isFinite(slice.amount) ? Math.max(0, slice.amount) : 0;
    const dashLength = total > 0 ? (amount / total) * availableLength : 0;
    const segment = { ...slice, dashLength, offset: -offset };
    if (dashLength > 0) offset += dashLength + gap;
    return segment;
  });
}

/**
 * Animated SVG Donut Chart with interactive hover/focus states, ambient glow, and accessible labels.
 */
export const AnimatedDonutChart: React.FC<{
  slices: WrappedCategorySlice[];
  totalSpent: number;
  skipAnimation?: boolean;
  hoveredIndex?: number | null;
  onHoverIndex?: (index: number | null) => void;
}> = ({
  slices,
  totalSpent,
  skipAnimation = false,
  hoveredIndex: controlledIndex,
  onHoverIndex,
}) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const [internalIndex, setInternalIndex] = useState<number | null>(null);
  const hoveredIndex = controlledIndex !== undefined ? controlledIndex : internalIndex;
  const setHoveredIndex = onHoverIndex ?? setInternalIndex;

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const segments = buildWrappedDonutSegments(slices, radius);

  const activeSlice = hoveredIndex !== null ? segments[hoveredIndex] : null;

  return (
    <div className="relative flex items-center justify-center">
      {/* Subtle ambient glow behind donut */}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute h-44 w-44 rounded-full blur-2xl"
        style={{
          background: activeSlice
            ? `radial-gradient(circle, ${activeSlice.color}33 0%, transparent 70%)`
            : 'radial-gradient(circle, rgba(198,243,82,0.16) 0%, transparent 70%)',
        }}
        animate={instant ? undefined : { scale: [0.96, 1.04, 0.96] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
      />

      <svg
        viewBox="0 0 180 180"
        className="relative w-52 h-52 sm:w-60 sm:h-60 -rotate-90 drop-shadow-[0_10px_24px_rgba(0,0,0,0.35)]"
        role="group"
        aria-label={`Monthly spending breakdown donut chart totaling ${formatCurrency(totalSpent)}`}
      >
        {/* Outer hairline guide */}
        <circle
          cx="90"
          cy="90"
          r={radius + 14}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1"
        />
        {/* Track ring */}
        <circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="20"
        />
        {segments.map((seg, idx) => {
          const isHovered = hoveredIndex === idx;
          const isDimmed = hoveredIndex !== null && !isHovered;
          return (
            <motion.circle
              key={seg.category}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={isHovered ? 25 : 20}
              strokeLinecap="butt"
              strokeDasharray={`${seg.dashLength} ${circumference}`}
              strokeDashoffset={seg.offset}
              initial={
                instant
                  ? false
                  : { opacity: 0, strokeDashoffset: seg.offset + seg.dashLength }
              }
              animate={{
                opacity: isDimmed ? 0.35 : 1,
                strokeDashoffset: seg.offset,
              }}
              transition={
                instant
                  ? { duration: 0 }
                  : {
                      strokeDashoffset: {
                        duration: 0.6,
                        delay: idx * 0.09,
                        ease: [0.2, 0.8, 0.2, 1],
                      },
                      opacity: { duration: 0.2 },
                    }
              }
              role="button"
              tabIndex={0}
              aria-pressed={isHovered}
              aria-label={`${seg.label}: ${seg.percentage}%`}
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              onClick={() => setHoveredIndex(isHovered ? null : idx)}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setHoveredIndex(isHovered ? null : idx);
                }
              }}
              className="cursor-pointer transition-[stroke-width] duration-150"
            >
              <title>{`${seg.label}: ${formatCurrency(seg.amount)} (${seg.percentage}%)`}</title>
            </motion.circle>
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
        <span className="text-[11px] uppercase tracking-wider text-emerald-200/80 font-medium truncate max-w-[120px]">
          {activeSlice ? activeSlice.label : 'Total Spend'}
        </span>
        <span className="text-xl sm:text-2xl font-extrabold text-white tabular-nums mt-0.5">
          {activeSlice ? formatCurrency(activeSlice.amount) : formatCurrency(totalSpent)}
        </span>
        <span className="text-xs font-semibold text-[#C6F352] tabular-nums mt-0.5">
          {activeSlice
            ? `${activeSlice.percentage}% of total`
            : `${slices.length} ${pluralize(slices.length, 'category')}`}
        </span>
      </div>
    </div>
  );
};

/**
 * Staggered category bar chart using GPU-accelerated scaleX transforms, synced with donut hover.
 */
export const StaggeredBarChart: React.FC<{
  slices: WrappedCategorySlice[];
  skipAnimation?: boolean;
  hoveredIndex?: number | null;
  onHoverIndex?: (index: number | null) => void;
}> = ({ slices, skipAnimation = false, hoveredIndex = null, onHoverIndex }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const maxAmount = Math.max(...slices.map((s) => s.amount), 1);

  return (
    <div className="space-y-2.5 w-full">
      {slices.map((slice, idx) => {
        const ratio = Math.max(0.06, slice.amount / maxAmount);
        const isHighlighted = hoveredIndex === idx;
        const isDimmed = hoveredIndex !== null && !isHighlighted;
        return (
          <motion.div
            key={slice.category}
            layout
            initial={instant ? false : { opacity: 0, x: -14 }}
            animate={{
              opacity: isDimmed ? 0.5 : 1,
              x: isHighlighted && !instant ? 4 : 0,
            }}
            transition={
              instant
                ? { duration: 0 }
                : {
                    opacity: { duration: 0.2 },
                    x: { type: 'spring', stiffness: 360, damping: 28 },
                    default: { duration: 0.4, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] },
                  }
            }
            onMouseEnter={() => onHoverIndex?.(idx)}
            onMouseLeave={() => onHoverIndex?.(null)}
            className={`rounded-xl px-3 py-2.5 border transition-colors cursor-pointer ${
              isHighlighted
                ? 'border-white/25 bg-white/[0.08]'
                : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.05]'
            }`}
          >
            <div className="flex items-center justify-between text-xs sm:text-sm mb-1.5">
              <span className="font-medium text-white flex items-center gap-2 min-w-0">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/10"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate">{slice.label}</span>
              </span>
              <span className="text-emerald-100/95 tabular-nums font-semibold shrink-0 ml-2">
                {formatCurrency(slice.amount)}{' '}
                <span className="ml-1 inline-flex items-center rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-bold text-[#C6F352]">
                  {slice.percentage}%
                </span>
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <motion.div
                className="h-full rounded-full origin-left"
                style={{ backgroundColor: slice.color }}
                initial={instant ? { scaleX: ratio } : { scaleX: 0 }}
                animate={{ scaleX: ratio }}
                transition={
                  instant
                    ? { duration: 0 }
                    : { duration: 0.7, delay: 0.12 + idx * 0.08, ease: [0.22, 1, 0.36, 1] }
                }
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

/**
 * Responsive Money-Flow Visualization with GSAP-animated directional SVG paths,
 * interactive filter pills, and crisp native typography on mobile and desktop.
 */
export const MoneyFlowSvg: React.FC<{
  flows: WrappedMoneyFlow[];
  skipAnimation?: boolean;
  onFilterInteraction?: () => void;
}> = ({ flows, skipAnimation = false, onFilterInteraction }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<'all' | 'paid' | 'outstanding'>('all');

  const paidFlows = flows.filter((f) => f.kind === 'paid');
  const outstandingFlows = flows.filter((f) => f.kind === 'outstanding');
  const visibleFlows =
    filter === 'all' ? flows : filter === 'paid' ? paidFlows : outstandingFlows;

  useEffect(() => {
    if (instant || visibleFlows.length === 0 || !containerRef.current) return;
    let cancelled = false;
    let ctx: { revert: () => void } | null = null;

    import('gsap')
      .then(({ gsap }) => {
        if (cancelled || !containerRef.current) return;
        ctx = gsap.context(() => {
          gsap.fromTo(
            '.wrapped-flow-path',
            { strokeDashoffset: 32 },
            {
              strokeDashoffset: 0,
              duration: 1.35,
              repeat: -1,
              ease: 'none',
            },
          );
        }, containerRef);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [visibleFlows.length, filter, instant]);

  if (flows.length === 0) {
    return (
      <div className="rounded-2xl border border-white/15 bg-white/5 p-6 text-center text-sm text-emerald-100/80">
        No money transfers or open balances recorded this month.
      </div>
    );
  }

  const maxAmount = Math.max(...flows.map((f) => f.amount), 1);

  return (
    <div ref={containerRef} className="space-y-4 w-full">
      {/* Interactive Legend / Filter Pills */}
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            onFilterInteraction?.();
            setFilter('all');
          }}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border transition-colors cursor-pointer ${
            filter === 'all'
              ? 'border-white/40 bg-white/15 text-white font-semibold'
              : 'border-white/10 bg-white/[0.04] text-emerald-100/75 hover:bg-white/10'
          }`}
        >
          All ({flows.length})
        </button>
        <button
          type="button"
          onClick={() => {
            onFilterInteraction?.();
            setFilter('paid');
          }}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border transition-colors cursor-pointer ${
            filter === 'paid'
              ? 'border-[#C6F352]/70 bg-[#C6F352]/15 text-[#C6F352] font-semibold'
              : 'border-white/10 bg-white/[0.04] text-emerald-100/75 hover:bg-white/10'
          }`}
        >
          <span className="inline-block w-2 h-2 rounded-full bg-[#C6F352]" />
          Actual Payments ({paidFlows.length})
        </button>
        <button
          type="button"
          onClick={() => {
            onFilterInteraction?.();
            setFilter('outstanding');
          }}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 border transition-colors cursor-pointer ${
            filter === 'outstanding'
              ? 'border-[#FBBF24]/70 bg-[#FBBF24]/15 text-[#FBBF24] font-semibold'
              : 'border-white/10 bg-white/[0.04] text-emerald-100/75 hover:bg-white/10'
          }`}
        >
          <span className="inline-block w-2 h-2 rounded-full bg-[#FBBF24]" />
          Outstanding ({outstandingFlows.length})
        </button>
      </div>

      {/* Accessible Flow Cards with Animated SVG Connectors */}
      {visibleFlows.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center text-xs sm:text-sm text-emerald-100/75">
          No {filter === 'paid' ? 'confirmed payments' : 'outstanding balances'} in this view.
        </div>
      ) : (
        <div className="space-y-2.5" role="list" aria-label="Money flow between group members">
          {visibleFlows.map((flow, idx) => {
            const strokeWidth = 2 + (flow.amount / maxAmount) * 3.5;
            const isPaid = flow.kind === 'paid';
            const strokeColor = isPaid ? '#C6F352' : '#FBBF24';
            const label = `${flow.fromName} ${isPaid ? 'paid' : 'owes'} ${flow.toName} ${formatCurrency(flow.amount)}`;

            return (
              <motion.div
                key={flow.id}
                role="listitem"
                aria-label={label}
                initial={instant ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                whileHover={instant ? undefined : { scale: 1.01 }}
                transition={
                  instant
                    ? { duration: 0 }
                    : { duration: 0.35, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }
                }
                className={`flex items-center justify-between gap-2 sm:gap-4 rounded-2xl border px-3.5 py-3 transition-colors ${
                  isPaid
                    ? 'border-[#C6F352]/20 bg-[#12291F]/80 hover:border-[#C6F352]/40'
                    : 'border-[#FBBF24]/20 bg-[#1A261B]/80 hover:border-[#FBBF24]/40'
                }`}
              >
                {/* Sender */}
                <div className="flex items-center gap-2.5 min-w-0 w-[30%] sm:w-[28%]">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1F3B2F] text-xs font-bold text-white border-2"
                    style={{ borderColor: strokeColor }}
                  >
                    {flow.fromName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {flow.fromName}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-emerald-200/70">
                      {isPaid ? 'Paid' : 'Owes'}
                    </p>
                  </div>
                </div>

                {/* Animated Connector + Amount Pill */}
                <div className="relative flex-1 flex flex-col items-center justify-center min-w-[96px]">
                  <span
                    className="relative z-10 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums border bg-[#0E1E17] shadow-sm"
                    style={{ borderColor: strokeColor, color: strokeColor }}
                  >
                    {formatCurrency(flow.amount)}
                  </span>
                  <svg
                    viewBox="0 0 180 22"
                    className="w-full h-5 -mt-1 overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <marker
                        id={`arrow-${flow.id}`}
                        viewBox="0 0 10 10"
                        refX="8"
                        refY="5"
                        markerWidth="5"
                        markerHeight="5"
                        orient="auto"
                      >
                        <path d="M 0 1 L 10 5 L 0 9 z" fill={strokeColor} />
                      </marker>
                    </defs>
                    <path
                      d="M 6 12 Q 90 4 170 12"
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeDasharray={isPaid ? '10 6' : '5 5'}
                      className="wrapped-flow-path"
                      markerEnd={`url(#arrow-${flow.id})`}
                    />
                  </svg>
                </div>

                {/* Receiver */}
                <div className="flex items-center justify-end gap-2.5 min-w-0 w-[30%] sm:w-[28%] text-right">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {flow.toName}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-emerald-200/70">
                      {isPaid ? 'Received' : 'Owed'}
                    </p>
                  </div>
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1F3B2F] text-xs font-bold text-white border-2"
                    style={{ borderColor: strokeColor }}
                  >
                    {flow.toName.slice(0, 2).toUpperCase()}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};
