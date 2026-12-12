import React, { useState } from 'react';
import { Checkbox } from './FormControls';
import { formatINR } from '../../utils/format';

export type SplitMode = 'equal' | 'exact' | 'percentage' | 'shares';

export interface SplitMember {
  user_id: string;
  display_name: string;
}

interface SplitCalculatorProps {
  totalAmount: number;
  members: SplitMember[];
  selectedIds: Record<string, boolean>;
  onSelectedIdsChange: (next: Record<string, boolean>) => void;
  shares: Record<string, string>;
  onSharesChange: (next: Record<string, string>) => void;
}

function distributePaise(totalPaise: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || totalPaise <= 0) return weights.map(() => 0);

  const raw = weights.map((w) => (totalPaise * w) / sum);
  const floored = raw.map((v) => Math.floor(v));
  let remainder = totalPaise - floored.reduce((a, b) => a + b, 0);

  const order = raw
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floored[order[i % order.length].idx] += 1;
  }
  return floored;
}

export const SplitCalculator: React.FC<SplitCalculatorProps> = ({
  totalAmount,
  members,
  selectedIds,
  onSelectedIdsChange,
  shares,
  onSharesChange,
}) => {
  const [mode, setMode] = useState<SplitMode>('exact');
  const [modeInputs, setModeInputs] = useState<Record<string, string>>({});

  const selectedMembers = members.filter((m) => selectedIds[m.user_id]);
  const totalPaise = Math.max(0, Math.round((totalAmount || 0) * 100));

  const applyEqual = (nextSelected: Record<string, boolean>) => {
    const chosen = members.filter((m) => nextSelected[m.user_id]);
    if (chosen.length === 0 || totalPaise <= 0) return;
    const paiseList = distributePaise(
      totalPaise,
      chosen.map(() => 1)
    );
    const nextShares = { ...shares };
    chosen.forEach((m, idx) => {
      nextShares[m.user_id] = (paiseList[idx] / 100).toFixed(2).replace(/\.00$/, '');
    });
    onSharesChange(nextShares);
  };

  const applyWeights = (
    nextMode: 'percentage' | 'shares',
    nextInputs: Record<string, string>,
    nextSelected: Record<string, boolean>
  ) => {
    const chosen = members.filter((m) => nextSelected[m.user_id]);
    if (chosen.length === 0 || totalPaise <= 0) return;
    const weights = chosen.map((m) => {
      const val = Number(nextInputs[m.user_id]);
      return Number.isFinite(val) && val > 0 ? val : 0;
    });
    const paiseList = distributePaise(totalPaise, weights);
    const nextShares = { ...shares };
    chosen.forEach((m, idx) => {
      nextShares[m.user_id] = (paiseList[idx] / 100).toFixed(2).replace(/\.00$/, '');
    });
    onSharesChange(nextShares);
    if (nextMode === 'percentage') {
      // keep inputs as entered
    }
  };

  const handleModeChange = (nextMode: SplitMode) => {
    setMode(nextMode);
    if (nextMode === 'equal') {
      applyEqual(selectedIds);
    } else if (nextMode === 'percentage') {
      const count = selectedMembers.length;
      const pctInit: Record<string, string> = {};
      if (count > 0) {
        const even = (100 / count).toFixed(2).replace(/\.00$/, '');
        selectedMembers.forEach((m) => {
          pctInit[m.user_id] = modeInputs[m.user_id] ?? even;
        });
      }
      setModeInputs(pctInit);
      applyWeights('percentage', pctInit, selectedIds);
    } else if (nextMode === 'shares') {
      const shareInit: Record<string, string> = {};
      selectedMembers.forEach((m) => {
        shareInit[m.user_id] = modeInputs[m.user_id] ?? '1';
      });
      setModeInputs(shareInit);
      applyWeights('shares', shareInit, selectedIds);
    }
  };

  const assignedTotal = selectedMembers.reduce(
    (sum, m) => sum + (Number(shares[m.user_id]) || 0),
    0
  );
  const pctTotal =
    mode === 'percentage'
      ? selectedMembers.reduce((sum, m) => sum + (Number(modeInputs[m.user_id]) || 0), 0)
      : 100;

  const amountMismatch = totalAmount > 0 && Math.abs(assignedTotal - totalAmount) > 0.01;
  const pctMismatch = mode === 'percentage' && Math.abs(pctTotal - 100) > 0.1;

  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#202522]">Split between members</span>
        <div
          className="inline-flex items-center rounded-lg bg-[#F6F7F5] p-0.5 border border-[#E8EBE7]"
          role="group"
          aria-label="Split mode"
        >
          {(
            [
              { id: 'equal', label: 'Equal =' },
              { id: 'exact', label: 'Exact ₹' },
              { id: 'percentage', label: '%' },
              { id: 'shares', label: 'Shares 1x' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleModeChange(opt.id)}
              className={`px-2 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                mode === opt.id
                  ? 'bg-[#253D32] text-white font-medium'
                  : 'text-[#59615B] hover:text-[#202522]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-[#E8EBE7] divide-y divide-[#E8EBE7]">
        {members.map((m) => {
          const checked = Boolean(selectedIds[m.user_id]);
          const rupeeVal = shares[m.user_id] ?? '';
          return (
            <div key={m.user_id} className="px-3 py-2 flex items-center justify-between gap-3">
              <Checkbox
                checked={checked}
                onChange={(nextChecked) => {
                  const nextSel = { ...selectedIds, [m.user_id]: nextChecked };
                  onSelectedIdsChange(nextSel);
                  if (mode === 'equal') {
                    applyEqual(nextSel);
                  } else if (mode === 'percentage' || mode === 'shares') {
                    applyWeights(mode, modeInputs, nextSel);
                  }
                }}
                label={m.display_name}
              />

              <div className="flex items-center gap-2">
                {mode === 'equal' && (
                  <span className="text-sm font-medium tabular-nums text-[#202522]">
                    {checked ? formatINR(Number(rupeeVal || 0)) : '₹0'}
                  </span>
                )}

                {mode === 'exact' && (
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!checked}
                    placeholder="0"
                    aria-label={`Contribution for ${m.display_name}`}
                    value={rupeeVal}
                    onChange={(e) =>
                      onSharesChange({ ...shares, [m.user_id]: e.target.value })
                    }
                    className="w-24 h-7 rounded border border-[#E8EBE7] px-2 text-right text-sm money outline-none focus:border-[#253D32] disabled:bg-[#F6F7F5] disabled:opacity-50"
                  />
                )}

                {(mode === 'percentage' || mode === 'shares') && (
                  <>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        step={mode === 'percentage' ? '0.1' : '1'}
                        disabled={!checked}
                        aria-label={`${
                          mode === 'percentage' ? 'Percentage' : 'Shares'
                        } for ${m.display_name}`}
                        value={modeInputs[m.user_id] ?? (mode === 'shares' ? '1' : '0')}
                        onChange={(e) => {
                          const nextIn = { ...modeInputs, [m.user_id]: e.target.value };
                          setModeInputs(nextIn);
                          applyWeights(mode, nextIn, selectedIds);
                        }}
                        className="w-16 h-7 rounded border border-[#E8EBE7] px-2 text-right text-xs money outline-none focus:border-[#253D32] disabled:bg-[#F6F7F5] disabled:opacity-50"
                      />
                      <span className="text-xs text-[#59615B]">
                        {mode === 'percentage' ? '%' : 'x'}
                      </span>
                    </div>
                    <span className="w-16 text-right text-xs font-medium tabular-nums text-[#202522]">
                      {checked ? formatINR(Number(rupeeVal || 0)) : '₹0'}
                    </span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
        <span
          className={
            amountMismatch || pctMismatch
              ? 'text-[#9A6700] font-medium'
              : 'text-[#59615B]'
          }
        >
          {pctMismatch
            ? `Percentages total ${pctTotal.toFixed(1)}% (must equal 100%)`
            : amountMismatch
            ? 'Assigned shares do not match total plan cost'
            : 'Assigned shares match total'}
        </span>
        <span className="font-medium tabular-nums text-[#202522]">
          {formatINR(assignedTotal)} / {formatINR(totalAmount || 0)} assigned
        </span>
      </div>
    </div>
  );
};
