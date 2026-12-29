import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { NettedBreakdownItem } from '../../types/domain';
import { formatCurrency } from '../../utils/format';

interface NettedBreakdownProps {
  breakdown?: NettedBreakdownItem[];
  grossForwardAmount?: number;
  grossOffsetAmount?: number;
  fromMemberName?: string;
  toMemberName?: string;
}

export const NettedBreakdown: React.FC<NettedBreakdownProps> = ({
  breakdown,
  grossForwardAmount,
  grossOffsetAmount,
  fromMemberName,
  toMemberName,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!breakdown || breakdown.length === 0) return null;
  const hasOffset = (grossOffsetAmount ?? 0) > 0;

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1 text-label-sm font-label text-primary hover:underline cursor-pointer"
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

      {expanded && (
        <div className="mt-2 rounded-lg border border-outline-variant bg-surface-container-low p-3 space-y-2 text-body-sm">
          {hasOffset && grossForwardAmount !== undefined && grossOffsetAmount !== undefined && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-variant text-xs text-on-surface-variant">
              <span>
                {fromMemberName || 'Payer'} owed: <strong className="text-on-surface">{formatCurrency(grossForwardAmount)}</strong>
              </span>
              <span>
                Offset ({toMemberName || 'Receiver'} owed): <strong className="text-success">-{formatCurrency(grossOffsetAmount)}</strong>
              </span>
            </div>
          )}
          <div className="space-y-1.5">
            {breakdown.map((item) => (
              <div
                key={item.settlementId}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 truncate text-on-surface-variant">
                  <span className="font-medium text-on-surface">{item.expenseTitle}</span>
                  {' · '}
                  <span>
                    {item.fromMemberName} → {item.toMemberName}
                  </span>
                </div>
                <span
                  className={`shrink-0 font-medium tabular-nums ${
                    item.direction === 'OFFSET' ? 'text-success' : 'text-on-surface'
                  }`}
                >
                  {item.direction === 'OFFSET' ? '-' : '+'}
                  {formatCurrency(item.remainingAmount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
