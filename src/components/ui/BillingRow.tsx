import React from 'react';
import { Avatar } from './Avatar';
import { StatusBadge } from './StatusBadge';
import { formatINR, formatMonthDay } from '../../utils/format';
import type { BillingItem } from '../../types/domain';

export interface BillingRowProps {
  memberName: string;
  subscriptionName: string;
  item: BillingItem;
  action?: React.ReactNode;
}

export const BillingRow: React.FC<BillingRowProps> = ({
  memberName,
  subscriptionName,
  item,
  action,
}) => {
  return (
    <div className="flex items-center justify-between gap-3 py-3 px-4 border-b border-[#E8EBE7] last:border-b-0">
      <div className="flex items-center gap-3 min-w-0">
        <Avatar name={memberName} size="sm" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#202522] truncate">{memberName}</p>
          <p className="text-xs text-[#59615B] truncate">
            {subscriptionName} · Due {formatMonthDay(item.dueDate)}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <StatusBadge status={item.status} />
        <span className="text-sm font-semibold text-[#202522] money min-w-[56px] text-right">
          {formatINR(item.amount)}
        </span>
        {action && <div className="ml-1">{action}</div>}
      </div>
    </div>
  );
};
