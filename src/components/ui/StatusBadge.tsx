import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  MinusCircle,
  XCircle,
  PauseCircle,
  Send,
} from 'lucide-react';
import type {
  BillingStatus,
  Payment,
  ReminderStatus,
  SubscriptionStatus,
} from '../../types/domain';

export type BadgeStatus =
  | BillingStatus
  | SubscriptionStatus
  | ReminderStatus
  | Payment['status']
  | 'invited'
  | 'inactive'
  | 'open'
  | 'closed'
  | 'draft'
  | 'archived'
  | 'pending_verification'
  | 'approved'
  | 'rejected';

interface StatusConfig {
  label: string;
  classes: string;
  icon?: React.ReactNode;
}

const statusMap: Record<BadgeStatus, StatusConfig> = {
  paid: {
    label: 'Paid',
    classes: 'bg-[#E6F1E9] text-[#1C6444] border-[#C8E2D0]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  completed: {
    label: 'Completed',
    classes: 'bg-[#E6F1E9] text-[#1C6444] border-[#C8E2D0]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  active: {
    label: 'Active',
    classes: 'bg-[#E6F1E9] text-[#1C6444] border-[#C8E2D0]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  acknowledged: {
    label: 'Acknowledged',
    classes: 'bg-[#E6F1E9] text-[#1C6444] border-[#C8E2D0]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  pending: {
    label: 'Pending',
    classes: 'bg-[#FDF6E7] text-[#85580A] border-[#F3DFB4]',
    icon: <Clock className="h-3 w-3" />,
  },
  scheduled: {
    label: 'Scheduled',
    classes: 'bg-[#FDF6E7] text-[#85580A] border-[#F3DFB4]',
    icon: <Clock className="h-3 w-3" />,
  },
  invited: {
    label: 'Invited',
    classes: 'bg-[#FDF6E7] text-[#85580A] border-[#F3DFB4]',
    icon: <Clock className="h-3 w-3" />,
  },
  open: {
    label: 'Open',
    classes: 'bg-[#FDF6E7] text-[#85580A] border-[#F3DFB4]',
    icon: <Clock className="h-3 w-3" />,
  },
  overdue: {
    label: 'Overdue',
    classes: 'bg-[#FBECEB] text-[#D75C54] border-[#F2C7C4]',
    icon: <AlertCircle className="h-3 w-3" />,
  },
  failed: {
    label: 'Failed',
    classes: 'bg-[#FBECEB] text-[#D75C54] border-[#F2C7C4]',
    icon: <AlertCircle className="h-3 w-3" />,
  },
  waived: {
    label: 'Waived',
    classes: 'bg-[#F6F7F5] text-[#4C554F] border-[#E8EBE7]',
    icon: <MinusCircle className="h-3 w-3" />,
  },
  paused: {
    label: 'Paused',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <PauseCircle className="h-3 w-3" />,
  },
  sent: {
    label: 'Sent',
    classes: 'bg-[#E6F1E9] text-[#253D32] border-[#C8E2D0]',
    icon: <Send className="h-3 w-3" />,
  },
  cancelled: {
    label: 'Cancelled',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7] line-through decoration-[#59615B]/60',
    icon: <XCircle className="h-3 w-3" />,
  },
  refunded: {
    label: 'Refunded',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <MinusCircle className="h-3 w-3" />,
  },
  inactive: {
    label: 'Inactive',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <MinusCircle className="h-3 w-3" />,
  },
  closed: {
    label: 'Closed',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  draft: {
    label: 'Draft',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <Clock className="h-3 w-3" />,
  },
  archived: {
    label: 'Archived',
    classes: 'bg-[#F6F7F5] text-[#59615B] border-[#E8EBE7]',
    icon: <MinusCircle className="h-3 w-3" />,
  },
  pending_verification: {
    label: 'Payment pending verification',
    classes: 'bg-[#FDF6E7] text-[#85580A] border-[#F3DFB4]',
    icon: <Clock className="h-3 w-3" />,
  },
  approved: {
    label: 'Approved',
    classes: 'bg-[#E6F1E9] text-[#1C6444] border-[#C8E2D0]',
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-[#FBECEB] text-[#D75C54] border-[#F2C7C4]',
    icon: <AlertCircle className="h-3 w-3" />,
  },
};

export interface StatusBadgeProps {
  status: BadgeStatus;
  showIcon?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  showIcon = true,
  className = '',
}) => {
  const cfg = statusMap[status];

  return (
    <span
      className={[
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap',
        cfg.classes,
        className,
      ].join(' ')}
    >
      {showIcon && cfg.icon && <span className="shrink-0">{cfg.icon}</span>}
      <span>{cfg.label}</span>
    </span>
  );
};
