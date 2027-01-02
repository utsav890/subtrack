import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Check, Copy, RotateCcw, Sparkles } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { WrappedCounter } from './WrappedPrimitives';
import type { WrappedSummaryData } from './wrappedData';

const SPARK_POSITIONS = [
  { x: 18, y: 22, delay: 0.1 },
  { x: 82, y: 18, delay: 0.2 },
  { x: 12, y: 74, delay: 0.3 },
  { x: 88, y: 72, delay: 0.25 },
  { x: 50, y: 10, delay: 0.15 },
];

export const WrappedFinale: React.FC<{
  data: WrappedSummaryData;
  userName: string;
  skipAnimation?: boolean;
  onReplay: () => void;
}> = ({ data, userName, skipAnimation = false, onReplay }) => {
  const prefersReduced = useReducedMotion();
  const instant = Boolean(prefersReduced || skipAnimation);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (instant || !rootRef.current) return;
    let cancelled = false;
    let ctx: { revert: () => void } | null = null;

    import('gsap')
      .then(({ gsap }) => {
        if (cancelled || !rootRef.current) return;
        ctx = gsap.context(() => {
          const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
          tl.from('.finale-badge', { y: -12, opacity: 0, duration: 0.4 })
            .from('.finale-card', { scale: 0.94, y: 18, opacity: 0, duration: 0.55 }, '-=0.2')
            .from('.finale-stat', { y: 14, opacity: 0, duration: 0.4, stagger: 0.08 }, '-=0.25')
            .from(
              '.finale-spark',
              { scale: 0, opacity: 0, duration: 0.45, stagger: 0.06, ease: 'back.out(1.7)' },
              '-=0.35',
            );
        }, rootRef);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [instant]);

  const handleCopySummary = async () => {
    const summaryText = [
      `SubTrack Monthly Wrapped — ${data.monthLabel}`,
      `${userName}'s Total Spend: ${formatCurrency(data.totalSpent)}`,
      `Top Category: ${data.topCategoryLabel}`,
      `Top Group: ${data.topGroupName}`,
      `Expenses Logged: ${data.expenseCount} · Settled: ${data.settledCount}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div ref={rootRef} className="relative w-full max-w-lg mx-auto">
      {/* Subtle decorative celebration sparks */}
      {!instant && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {SPARK_POSITIONS.map((spark, idx) => (
            <span
              key={idx}
              className="finale-spark absolute w-2 h-2 rounded-full bg-[#C6F352]/70"
              style={{ left: `${spark.x}%`, top: `${spark.y}%` }}
            />
          ))}
        </div>
      )}

      <div className="finale-badge flex justify-center mb-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C6F352]/15 border border-[#C6F352]/40 px-3 py-1 text-xs font-semibold text-[#C6F352]">
          <Sparkles className="h-3.5 w-3.5" />
          {data.monthLabel} Wrapped
        </span>
      </div>

      <div className="finale-card relative overflow-hidden rounded-3xl border border-[#C6F352]/20 bg-gradient-to-br from-[#173127] via-[#11251D] to-[#0D1B15] p-6 sm:p-8 shadow-2xl text-left">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-emerald-200/80">SubTrack Recap</p>
            <h2 className="text-xl font-bold text-white mt-0.5">{userName}</h2>
          </div>
          <div className="h-12 w-12 rounded-2xl overflow-hidden border border-[#C6F352]/30 bg-[#0E2219] shadow-md shrink-0">
            <img
              src="/illustrations/wrapped-hero.webp"
              alt=""
              className="h-full w-full object-cover select-none"
            />
          </div>
        </div>

        <div className="py-6 border-b border-white/10">
          <p className="text-xs uppercase tracking-wider text-emerald-200/70">Total Monthly Spend</p>
          <p className="text-4xl sm:text-5xl font-extrabold text-[#C6F352] mt-1 tracking-tight">
            <WrappedCounter value={data.totalSpent} skipAnimation={skipAnimation} />
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-5">
          <div className="finale-stat rounded-xl bg-white/5 p-3.5 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/70">Top Category</p>
            <p className="text-sm font-semibold text-white mt-1 truncate">{data.topCategoryLabel}</p>
          </div>
          <div className="finale-stat rounded-xl bg-white/5 p-3.5 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/70">Top Group</p>
            <p className="text-sm font-semibold text-white mt-1 truncate">{data.topGroupName}</p>
          </div>
          <div className="finale-stat rounded-xl bg-white/5 p-3.5 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/70">Expenses</p>
            <p className="text-sm font-semibold text-white mt-1 tabular-nums">{data.expenseCount}</p>
          </div>
          <div className="finale-stat rounded-xl bg-white/5 p-3.5 border border-white/10">
            <p className="text-[11px] uppercase tracking-wider text-emerald-200/70">Settled</p>
            <p className="text-sm font-semibold text-[#C6F352] mt-1 tabular-nums">
              {data.settledCount}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleCopySummary}
          className="inline-flex items-center gap-2 rounded-xl bg-[#C6F352] text-[#11221B] px-5 py-2.5 text-sm font-semibold hover:bg-[#d2f772] transition-colors cursor-pointer"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied Recap' : 'Copy Share Card'}
        </button>
        <button
          type="button"
          onClick={onReplay}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 text-white px-5 py-2.5 text-sm font-medium hover:bg-white/15 transition-colors cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          Replay
        </button>
      </div>
    </div>
  );
};
