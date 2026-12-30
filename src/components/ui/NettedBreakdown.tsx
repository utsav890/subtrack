import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import type { NettedBreakdownItem } from '../../types/domain';
import { formatCurrency, formatShortDate } from '../../utils/format';

interface NettedBreakdownProps {
  breakdown?: NettedBreakdownItem[];
  grossForwardAmount?: number;
  grossOffsetAmount?: number;
  netAmount?: number;
  fromMemberName?: string;
  toMemberName?: string;
}

function statusLabel(item: NettedBreakdownItem): string {
  const key = String(item.paymentStatus || '').toUpperCase();
  if (key === 'PAID') return 'Settled';
  if (key === 'AWAITING_CONFIRMATION') return 'Awaiting confirmation';
  if (key === 'PARTIAL') return 'Partially paid';
  if (key === 'UNPAID') return 'Unpaid';
  if (item.remainingAmount === 0) return 'Settled';
  if ((item.pendingAmount ?? 0) > 0) return 'Awaiting confirmation';
  if ((item.confirmedAmount ?? 0) > 0) return 'Partially paid';
  return 'Unpaid';
}

export const NettedBreakdown: React.FC<NettedBreakdownProps> = ({
  breakdown,
  grossForwardAmount,
  grossOffsetAmount,
  netAmount,
  fromMemberName,
  toMemberName,
}) => {
  const [expanded, setExpanded] = useState(false);
  const prefersReducedMotion = Boolean(useReducedMotion());

  if (!breakdown || breakdown.length === 0) return null;

  const forwardTotal = breakdown
    .filter((item) => item.direction === 'FORWARD')
    .reduce((sum, item) => sum + Number(item.remainingAmount ?? 0), 0);
  const offsetTotal = breakdown
    .filter((item) => item.direction === 'OFFSET')
    .reduce((sum, item) => sum + Number(item.remainingAmount ?? 0), 0);
  const derivedNet = Math.round((forwardTotal - offsetTotal) * 100) / 100;
  const expectedNet = netAmount === undefined ? derivedNet : Number(netAmount);
  const reconciles = Math.abs(derivedNet - expectedNet) < 0.005;
  const hasOffset = (grossOffsetAmount ?? 0) > 0 || offsetTotal > 0 || forwardTotal > 0;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1 min-h-11 sm:min-h-0 -my-3 sm:my-0 text-label-sm font-label text-primary hover:underline cursor-pointer"
        aria-expanded={expanded}
      >
        {expanded ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" />
            Hide breakdown ({breakdown.length} {breakdown.length === 1 ? 'obligation' : 'obligations'})
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" />
            View breakdown ({breakdown.length} {breakdown.length === 1 ? 'obligation' : 'obligations'})
          </>
        )}
      </button>

      <AnimatePresence initial={false}>
      {expanded && (
        <motion.div
          key="breakdown"
          initial={prefersReducedMotion ? false : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
        <div className="mt-2 rounded-lg border border-outline-variant bg-surface-container-low p-3 space-y-3 text-body-sm">
          {/* Reconciliation summary */}
          <div className="space-y-1.5 rounded-md bg-surface-container-lowest p-2.5 text-body-xs">
            {hasOffset && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-on-surface-variant">
                  <span>
                    {fromMemberName || 'Payer'} owed:{' '}
                    <strong className="text-on-surface tabular-nums">
                      {formatCurrency(grossForwardAmount ?? forwardTotal)}
                    </strong>
                  </span>
                  <span>
                    Offset ({toMemberName || 'Receiver'} owed):{' '}
                    <strong className="text-success tabular-nums">
                      -{formatCurrency(grossOffsetAmount ?? offsetTotal)}
                    </strong>
                  </span>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant pt-1.5 text-on-surface">
              <span>
                Consolidated amount ({fromMemberName || 'Debtor'} → {toMemberName || 'Creditor'}):
              </span>
              <strong className="tabular-nums">{formatCurrency(expectedNet)}</strong>
            </div>
            <div className="flex items-center gap-1.5 text-on-surface-variant">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${reconciles ? 'text-success' : 'text-danger'}`}
                aria-hidden="true"
              />
              <span>
                {reconciles
                  ? 'Breakdown totals match the consolidated amount.'
                  : `Breakdown totals ${formatCurrency(derivedNet)} do not match the consolidated amount.`}
              </span>
            </div>
          </div>

          {/* Obligation rows */}
          <div className="space-y-2.5">
            {breakdown.map((item) => (
              <div
                key={item.settlementId}
                className="rounded-md border border-outline-variant/60 bg-surface-container-lowest p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-body-sm font-medium text-on-surface">
                      {item.expenseTitle}
                    </p>
                    <p className="text-body-xs text-on-surface-variant">
                      {formatShortDate(item.date)} · {item.fromMemberName} → {item.toMemberName}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-body-sm font-medium tabular-nums ${
                      item.direction === 'OFFSET' ? 'text-success' : 'text-on-surface'
                    }`}
                  >
                    {item.direction === 'OFFSET' ? '-' : '+'}
                    {formatCurrency(item.remainingAmount)}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-body-xs text-on-surface-variant">
                  <span>
                    Original amount{' '}
                    <strong className="font-medium text-on-surface tabular-nums">
                      {formatCurrency(item.expenseAmount ?? item.originalAmount)}
                    </strong>
                  </span>
                  <span>
                    Debtor’s outstanding share{' '}
                    <strong className="font-medium text-on-surface tabular-nums">
                      {formatCurrency(item.remainingAmount)}
                    </strong>
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-label-sm font-label ${
                      statusLabel(item) === 'Awaiting confirmation'
                        ? 'bg-warning-container text-on-warning-container'
                        : statusLabel(item) === 'Unpaid'
                          ? 'bg-surface-container-high text-on-surface-variant'
                          : 'bg-success-container text-on-success-container'
                    }`}
                  >
                    {statusLabel(item)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
};
