import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDownLeft, ArrowUpRight, Repeat } from 'lucide-react';
import {
  FinIllustration,
  categoryArt,
  illustrationToneClasses,
  type IllustrationKind,
  type IllustrationTone,
} from '../illustrations/FinIllustrations';
import { CategoryIcon } from '../ui/CategoryIcon';
import { formatDisplayText } from '../../utils/format';

/** Shared pastel card surface for financial context cards. */
export const PastelPanel: React.FC<{
  tone?: IllustrationTone;
  className?: string;
  children: React.ReactNode;
  as?: 'div' | 'section';
}> = ({ tone = 'mint', className = '', children }) => (
  <div
    className={[
      'relative overflow-hidden rounded-2xl border border-black/[0.04] dark:border-white/[0.06]',
      illustrationToneClasses[tone],
      tone === 'mint' ? 'text-on-mint' : tone === 'peach' ? 'text-on-peach' : tone === 'sky' ? 'text-on-sky' : tone === 'lavender' ? 'text-on-lavender' : tone === 'cream' ? 'text-on-cream' : 'text-on-accent-tint',
      className,
    ].join(' ')}
  >
    {children}
  </div>
);

/** Soft decorative blobs for hero cards with subtle live breathing motion. Purely decorative. */
export const PastelDecoration: React.FC<{ tone?: IllustrationTone }> = ({ tone = 'mint' }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const dot =
    tone === 'peach'
      ? 'bg-peach-strong'
      : tone === 'sky'
        ? 'bg-sky-strong'
        : tone === 'lavender'
          ? 'bg-lavender-strong'
          : 'bg-sage-strong';
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <motion.span
        className={`absolute -right-8 -top-10 h-28 w-28 sm:h-36 sm:w-36 rounded-full ${dot} opacity-[0.11]`}
        animate={prefersReducedMotion ? undefined : { scale: [1, 1.12, 1], x: [0, 8, 0], y: [0, -6, 0] }}
        transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.span
        className={`absolute -bottom-12 -left-8 h-24 w-24 sm:h-32 sm:w-32 rounded-full ${dot} opacity-[0.09]`}
        animate={prefersReducedMotion ? undefined : { scale: [1, 1.1, 1], x: [0, -6, 0], y: [0, 6, 0] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.span
        className={`absolute right-12 top-6 h-2 w-2 rounded-full ${dot} opacity-25`}
        animate={prefersReducedMotion ? undefined : { scale: [1, 1.35, 1], opacity: [0.22, 0.45, 0.22] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.span
        className={`absolute right-6 top-16 h-1.5 w-1.5 rounded-full ${dot} opacity-30`}
        animate={prefersReducedMotion ? undefined : { scale: [1, 1.3, 1], opacity: [0.25, 0.5, 0.25] }}
        transition={{ duration: 5.4, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
      />
    </div>
  );
};

/** Small illustrated tile for rows and cards. */
export const IllustrationBadge: React.FC<{
  kind?: IllustrationKind;
  category?: string | null;
  title?: string | null;
  tone?: IllustrationTone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ kind, category, title, tone, size = 'md', className = '' }) => {
  const art = category ? categoryArt(category) : null;
  const resolvedKind = kind || art?.kind || 'coins';
  const resolvedTone = tone || art?.tone || 'cream';
  const box =
    size === 'sm' ? 'h-9 w-9 rounded-xl p-1' : size === 'lg' ? 'h-16 w-16 rounded-2xl p-1.5' : 'h-11 w-11 rounded-xl p-1';
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${illustrationToneClasses[resolvedTone]} ${box} ${className}`}
      aria-hidden="true"
    >
      {category || title ? (
        <CategoryIcon category={category} title={title} className="h-4/5 w-4/5 text-current opacity-90" />
      ) : (
        <FinIllustration kind={resolvedKind} className="h-full w-full" />
      )}
    </span>
  );
};

/** Compact animated sparkline. Shows the shape of real values only. */
export const Sparkline: React.FC<{
  values: number[];
  className?: string;
  strokeClass?: string;
  height?: number;
}> = ({ values, className = '', strokeClass = 'text-current', height = 36 }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const points = values.length > 1 ? values : values.length === 1 ? [0, values[0]] : [];
  if (points.length < 2) return null;
  const max = Math.max(...points, 1);
  const width = 120;
  const stepX = width / (points.length - 1);
  const coords = points.map((value, index) => {
    const x = index * stepX;
    const y = height - 4 - (Math.max(0, value) / max) * (height - 8);
    return { x, y };
  });
  const line = coords.map((point, index) => `${index === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`w-full overflow-visible ${strokeClass} ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      <path d={area} fill="currentColor" opacity="0.12" />
      <motion.path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={prefersReducedMotion ? false : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.8, ease: [0.22, 1, 0.36, 1] }}
      />
      {!prefersReducedMotion && (
        <motion.circle
          cx={last.x}
          cy={last.y}
          r="4.5"
          fill="currentColor"
          animate={{ r: [3.2, 6.4, 3.2], opacity: [0.42, 0.08, 0.42] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <circle cx={last.x} cy={last.y} r="2.8" fill="currentColor" />
    </svg>
  );
};

/** Segmented progress bar: number of filled segments reflects the percent. */
export const SegmentedProgress: React.FC<{
  percent: number;
  segments?: number;
  tone?: 'mint' | 'peach' | 'sky' | 'lavender';
  label?: string;
  className?: string;
}> = ({ percent, segments = 12, tone = 'mint', label, className = '' }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const safePercent = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const filled = Math.round((safePercent / 100) * segments);
  const fill =
    tone === 'peach'
      ? 'bg-peach-strong'
      : tone === 'sky'
        ? 'bg-sky-strong'
        : tone === 'lavender'
          ? 'bg-lavender-strong'
          : 'bg-sage-strong';
  return (
    <div
      className={`flex items-center gap-1 ${className}`}
      role="progressbar"
      aria-label={label || 'Progress'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safePercent)}
    >
      {Array.from({ length: segments }).map((_, index) => {
        const on = index < filled;
        return (
          <motion.span
            key={index}
            className={`h-2 flex-1 rounded-full ${on ? fill : 'bg-current opacity-15'}`}
            initial={prefersReducedMotion ? false : { scaleX: on ? 0 : 1 }}
            animate={{ scaleX: 1, opacity: on ? 1 : 0.15 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.25, delay: on ? index * 0.025 : 0, ease: [0.22, 1, 0.36, 1] }
            }
            style={{ transformOrigin: 'left center' }}
            aria-hidden="true"
          />
        );
      })}
    </div>
  );
};

export type TransactionTone = 'expense' | 'incoming' | 'settlement' | 'neutral';

/**
 * Transaction row with distinct visual treatment per financial context:
 * expenses use a peach surface, incoming payments mint, settlement transfers
 * sky blue. Amounts keep their sign so direction is always clear.
 */
export const TransactionRow: React.FC<{
  title: string;
  meta?: React.ReactNode;
  amount: number;
  amountText?: string;
  tone?: TransactionTone;
  category?: string | null;
  to?: string;
  onClick?: () => void;
  trailing?: React.ReactNode;
}> = ({
  title,
  meta,
  amount,
  amountText,
  tone = 'expense',
  category,
  to,
  onClick,
  trailing,
}) => {
  const toneConfig: Record<TransactionTone, { tile: string; amountClass: string; pill: string; Icon: React.ElementType | null }> = {
    expense: {
      tile: 'bg-peach text-on-peach',
      amountClass: 'text-on-surface',
      pill: 'bg-peach/70 text-on-peach',
      Icon: null,
    },
    incoming: {
      tile: 'bg-mint text-on-mint',
      amountClass: 'text-success',
      pill: 'bg-mint text-on-mint',
      Icon: ArrowDownLeft,
    },
    settlement: {
      tile: 'bg-sky text-on-sky',
      amountClass: 'text-on-surface',
      pill: 'bg-sky text-on-sky',
      Icon: Repeat,
    },
    neutral: {
      tile: 'bg-cream text-on-cream',
      amountClass: 'text-on-surface',
      pill: 'bg-cream text-on-cream',
      Icon: null,
    },
  };
  const config = toneConfig[tone];
  const ToneIcon = config.Icon;
  const formatted = amountText ?? `${amount < 0 ? '-' : ''}₹${Math.abs(amount).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const content = (
    <div className="flex items-center gap-gutter-sm min-w-0 flex-1">
      <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${config.tile}`}>
        {category || tone === 'expense' ? (
          <CategoryIcon category={category} title={title} className="h-[22px] w-[22px]" aria-hidden="true" />
        ) : ToneIcon ? (
          <ToneIcon className="h-[18px] w-[18px]" aria-hidden="true" />
        ) : (
          <ArrowUpRight className="h-[18px] w-[18px]" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="block truncate text-body-md font-medium text-on-surface">{formatDisplayText(title)}</span>
          {tone === 'incoming' && (
            <span className={`hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${config.pill}`}>
              Received
            </span>
          )}
          {tone === 'settlement' && (
            <span className={`hidden sm:inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${config.pill}`}>
              Settlement
            </span>
          )}
        </span>
        {meta && (
          <span className="block line-clamp-2 whitespace-normal break-words text-body-xs leading-4 text-on-surface-variant">
            {meta}
          </span>
        )}
      </span>
      <span className={`text-body-md font-medium money tabular-nums shrink-0 ${config.amountClass}`}>{formatted}</span>
      {trailing}
    </div>
  );

  const prefersReducedMotion = Boolean(useReducedMotion());
  const base =
    'flex items-center gap-3 rounded-xl px-2.5 py-2.5 min-h-11 transition-colors hover:bg-surface-container-low';

  if (to) {
    return (
      <motion.div
        whileHover={prefersReducedMotion ? undefined : { x: 2 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
      >
        <Link to={to} className={base}>
          {content}
        </Link>
      </motion.div>
    );
  }
  if (onClick) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        whileHover={prefersReducedMotion ? undefined : { x: 2 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
        transition={{ type: 'spring', stiffness: 450, damping: 32 }}
        className={`w-full text-left cursor-pointer ${base}`}
      >
        {content}
      </motion.button>
    );
  }
  return <div className={base}>{content}</div>;
};

export default PastelPanel;
