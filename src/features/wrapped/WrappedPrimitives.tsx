import React, { useEffect, useRef, useState } from 'react';
import { motion, useSpring, useTransform, useReducedMotion } from 'framer-motion';
import { formatCurrency } from '../../utils/format';
import type { WrappedCategorySlice, WrappedMoneyFlow } from './wrappedData';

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
    const rounded = Math.round(latest);
    return isCurrency ? `${formatCurrency(rounded)}${suffix}` : `${rounded}${suffix}`;
  });

  if (instant) {
    return (
      <span className={`tabular-nums ${className}`}>
        {isCurrency ? `${formatCurrency(Math.round(value))}${suffix}` : `${Math.round(value)}${suffix}`}
      </span>
    );
  }

  return <motion.span className={`tabular-nums ${className}`}>{formatted}</motion.span>;
};

/**
 * Animated SVG Donut Chart with interactive hover states and accessible labels.
 */
export const AnimatedDonutChart: React.FC<{
  slices: WrappedCategorySlice[];
  totalSpent: number;
  skipAnimation?: boolean;
}> = ({ slices, totalSpent, skipAnimation = false }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  const segments = slices.reduce<
    Array<WrappedCategorySlice & { dashLength: number; offset: number }>
  >((acc, slice) => {
    const prevUsed = acc.reduce((sum, item) => sum + item.dashLength, 0);
    const ratio = totalSpent > 0 ? slice.amount / totalSpent : 0;
    const dashLength = ratio * circumference;
    acc.push({
      ...slice,
      dashLength,
      offset: -prevUsed,
    });
    return acc;
  }, []);

  const activeSlice = hoveredIndex !== null ? segments[hoveredIndex] : null;

  return (
    <div className="relative flex items-center justify-center">
      <svg
        viewBox="0 0 180 180"
        className="w-48 h-48 sm:w-56 sm:h-56 -rotate-90"
        role="img"
        aria-label={`Monthly spending breakdown donut chart totaling ${formatCurrency(totalSpent)}`}
      >
        <circle
          cx="90"
          cy="90"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.10)"
          strokeWidth="20"
        />
        {segments.map((seg, idx) => {
          const isHovered = hoveredIndex === idx;
          return (
            <motion.circle
              key={seg.category}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={isHovered ? 24 : 20}
              strokeLinecap="butt"
              strokeDasharray={`${seg.dashLength} ${circumference}`}
              strokeDashoffset={seg.offset}
              initial={instant ? false : { opacity: 0, pathLength: 0 }}
              animate={{ opacity: 1, pathLength: 1 }}
              transition={
                instant
                  ? { duration: 0 }
                  : { duration: 0.7, delay: idx * 0.1, ease: [0.22, 1, 0.36, 1] }
              }
              onMouseEnter={() => setHoveredIndex(idx)}
              onMouseLeave={() => setHoveredIndex(null)}
              className="cursor-pointer transition-[stroke-width] duration-150"
            >
              <title>{`${seg.label}: ${formatCurrency(seg.amount)} (${seg.percentage}%)`}</title>
            </motion.circle>
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
        <span className="text-[11px] uppercase tracking-wider text-emerald-200/75">
          {activeSlice ? activeSlice.label : 'Total Spend'}
        </span>
        <span className="text-xl sm:text-2xl font-bold text-white tabular-nums mt-0.5">
          {activeSlice ? formatCurrency(activeSlice.amount) : formatCurrency(totalSpent)}
        </span>
        {activeSlice && (
          <span className="text-xs font-semibold text-[#C6F352] tabular-nums">
            {activeSlice.percentage}%
          </span>
        )}
      </div>
    </div>
  );
};

/**
 * Staggered category bar chart using GPU-accelerated scaleX transforms.
 */
export const StaggeredBarChart: React.FC<{
  slices: WrappedCategorySlice[];
  skipAnimation?: boolean;
}> = ({ slices, skipAnimation = false }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const maxAmount = Math.max(...slices.map((s) => s.amount), 1);

  return (
    <div className="space-y-3 w-full">
      {slices.map((slice, idx) => {
        const ratio = Math.max(0.06, slice.amount / maxAmount);
        return (
          <motion.div
            key={slice.category}
            layout
            initial={instant ? false : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={
              instant
                ? { duration: 0 }
                : { duration: 0.4, delay: idx * 0.08, ease: [0.22, 1, 0.36, 1] }
            }
            className="space-y-1 group"
          >
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="font-medium text-white flex items-center gap-2">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                {slice.label}
              </span>
              <span className="text-emerald-100/90 tabular-nums font-medium">
                {formatCurrency(slice.amount)}{' '}
                <span className="text-[#C6F352] text-xs">({slice.percentage}%)</span>
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
              <motion.div
                className="h-full rounded-full origin-left"
                style={{ backgroundColor: slice.color }}
                initial={instant ? { scaleX: ratio } : { scaleX: 0 }}
                animate={{ scaleX: ratio }}
                transition={
                  instant
                    ? { duration: 0 }
                    : { duration: 0.65, delay: 0.15 + idx * 0.08, ease: [0.22, 1, 0.36, 1] }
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
 * SVG Money-Flow Visualization with GSAP-animated directional paths.
 * Distinguishes actual confirmed payments (solid lime) vs outstanding balances (dashed amber).
 */
export const MoneyFlowSvg: React.FC<{
  flows: WrappedMoneyFlow[];
  skipAnimation?: boolean;
}> = ({ flows, skipAnimation = false }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (instant || flows.length === 0 || !svgRef.current) return;
    let cancelled = false;
    let ctx: { revert: () => void } | null = null;

    import('gsap')
      .then(({ gsap }) => {
        if (cancelled || !svgRef.current) return;
        ctx = gsap.context(() => {
          gsap.fromTo(
            '.wrapped-flow-path',
            { strokeDashoffset: 36 },
            {
              strokeDashoffset: 0,
              duration: 1.4,
              repeat: -1,
              ease: 'none',
            },
          );
          gsap.from('.wrapped-flow-node', {
            scale: 0.85,
            opacity: 0,
            duration: 0.45,
            stagger: 0.08,
            ease: 'power2.out',
          });
        }, svgRef);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [flows, instant]);

  if (flows.length === 0) {
    return (
      <div className="rounded-2xl border border-white/15 bg-white/5 p-6 text-center text-sm text-emerald-100/80">
        No money transfers or open balances recorded this month.
      </div>
    );
  }

  const maxAmount = Math.max(...flows.map((f) => f.amount), 1);
  const rowHeight = 68;
  const height = Math.max(120, flows.length * rowHeight + 16);

  return (
    <div className="space-y-3 w-full">
      <div className="flex items-center justify-center gap-6 text-xs text-emerald-100/85">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-5 h-0.5 bg-[#C6F352]" />
          Actual Payment
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-5 h-0.5 border-t-2 border-dashed border-[#FBBF24]" />
          Outstanding Balance
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 560 ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="Money flow between group members"
      >
        <defs>
          <marker
            id="arrow-paid"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#C6F352" />
          </marker>
          <marker
            id="arrow-outstanding"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#FBBF24" />
          </marker>
        </defs>

        {flows.map((flow, idx) => {
          const y = 40 + idx * rowHeight;
          const strokeWidth = 2 + (flow.amount / maxAmount) * 4;
          const isPaid = flow.kind === 'paid';
          const strokeColor = isPaid ? '#C6F352' : '#FBBF24';
          const label = `${flow.fromName} ${isPaid ? 'paid' : 'owes'} ${flow.toName} ${formatCurrency(flow.amount)}`;

          return (
            <g key={flow.id} className="wrapped-flow-node" aria-label={label}>
              <title>{label}</title>
              {/* From avatar */}
              <circle cx="54" cy={y} r="20" fill="#1F3B2F" stroke={strokeColor} strokeWidth="2" />
              <text
                x="54"
                y={y + 4}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="600"
              >
                {flow.fromName.slice(0, 2).toUpperCase()}
              </text>
              <text x="54" y={y + 32} textAnchor="middle" fill="#D1FAE5" fontSize="11">
                {flow.fromName.slice(0, 12)}
              </text>

              {/* Flow curve */}
              <path
                d={`M 82 ${y} C 190 ${y - 16}, 370 ${y + 16}, 472 ${y}`}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeDasharray={isPaid ? '10 6' : '6 6'}
                className="wrapped-flow-path"
                markerEnd={isPaid ? 'url(#arrow-paid)' : 'url(#arrow-outstanding)'}
              />

              {/* Amount badge */}
              <rect
                x="230"
                y={y - 14}
                width="100"
                height="24"
                rx="12"
                fill="#11221B"
                stroke={strokeColor}
                strokeWidth="1"
              />
              <text
                x="280"
                y={y + 2}
                textAnchor="middle"
                fill={strokeColor}
                fontSize="11"
                fontWeight="700"
              >
                {formatCurrency(flow.amount)}
              </text>

              {/* To avatar */}
              <circle cx="506" cy={y} r="20" fill="#1F3B2F" stroke={strokeColor} strokeWidth="2" />
              <text
                x="506"
                y={y + 4}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="600"
              >
                {flow.toName.slice(0, 2).toUpperCase()}
              </text>
              <text x="506" y={y + 32} textAnchor="middle" fill="#D1FAE5" fontSize="11">
                {flow.toName.slice(0, 12)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
