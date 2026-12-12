import React from 'react';
import { Avatar } from './Avatar';
import { StatusBadge } from './StatusBadge';
import { formatINR, formatShortDate } from '../../utils/format';
import type { Payment } from '../../types/domain';

export interface TransactionRowProps {
  memberName: string;
  subscriptionName: string;
  payment: Payment;
  onClick?: () => void;
}

export const TransactionRow: React.FC<TransactionRowProps> = ({
  memberName,
  subscriptionName,
  payment,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={[
        'flex items-center justify-between gap-3 py-3 px-4 border-b border-[#E8EBE7] last:border-b-0',
        onClick ? 'hover:bg-[#F6F7F5] cursor-pointer transition-colors' : '',
      ].join(' ')}
    >
      <div className="flex items-center gap-3 min-w-0">
        <Avatar name={memberName} size="sm" />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-medium text-[#202522] truncate">{memberName}</p>
            {payment.isSimulated && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F6F7F5] text-[#59615B] border border-[#E8EBE7]">
                Simulated
              </span>
            )}
          </div>
          <p className="text-xs text-[#59615B] truncate">
            {subscriptionName} · {payment.method} · {formatShortDate(payment.paidAt)}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <StatusBadge status={payment.status} showIcon={false} className="hidden sm:inline-flex" />
        <span className="text-sm font-semibold text-[#202522] money">
          {formatINR(payment.amount)}
        </span>
      </div>
    </div>
  );
};
