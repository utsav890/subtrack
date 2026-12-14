import React from 'react';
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
  icon: string;
}

const statusMap: Record<BadgeStatus, StatusConfig> = {
  paid: {
    label: 'Paid',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'check_circle',
  },
  completed: {
    label: 'Completed',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'check_circle',
  },
  active: {
    label: 'Active',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'check_circle',
  },
  acknowledged: {
    label: 'Acknowledged',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'check_circle',
  },
  pending: {
    label: 'Pending',
    classes: 'bg-warning-container text-on-warning-container border-transparent',
    icon: 'schedule',
  },
  scheduled: {
    label: 'Scheduled',
    classes: 'bg-warning-container text-on-warning-container border-transparent',
    icon: 'schedule',
  },
  invited: {
    label: 'Invited',
    classes: 'bg-warning-container text-on-warning-container border-transparent',
    icon: 'schedule',
  },
  open: {
    label: 'Open',
    classes: 'bg-warning-container text-on-warning-container border-transparent',
    icon: 'schedule',
  },
  overdue: {
    label: 'Overdue',
    classes: 'bg-danger-container text-on-danger-container border-transparent',
    icon: 'error',
  },
  failed: {
    label: 'Failed',
    classes: 'bg-danger-container text-on-danger-container border-transparent',
    icon: 'error',
  },
  waived: {
    label: 'Waived',
    classes: 'bg-surface-container-high text-text-on-surface-container-high border-transparent',
    icon: 'remove_circle',
  },
  paused: {
    label: 'Paused',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'pause_circle',
  },
  sent: {
    label: 'Sent',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'send',
  },
  cancelled: {
    label: 'Cancelled',
    classes: 'bg-surface-container-high text-text-on-surface-container-high border-transparent line-through',
    icon: 'cancel',
  },
  refunded: {
    label: 'Refunded',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'undo',
  },
  inactive: {
    label: 'Inactive',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'radio_button_unchecked',
  },
  closed: {
    label: 'Closed',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'check_circle',
  },
  draft: {
    label: 'Draft',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'edit',
  },
  archived: {
    label: 'Archived',
    classes: 'bg-surface-container-high text-on-surface-variant border-transparent',
    icon: 'archive',
  },
  pending_verification: {
    label: 'Awaiting verification',
    classes: 'bg-warning-container text-on-warning-container border-transparent',
    icon: 'schedule',
  },
  approved: {
    label: 'Approved',
    classes: 'bg-success-container text-on-success-container border-transparent',
    icon: 'check_circle',
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-danger-container text-on-danger-container border-transparent',
    icon: 'error',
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
        'inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-sm font-label text-label-md whitespace-nowrap',
        cfg.classes,
        className,
      ].join(' ')}
    >
      {showIcon && (
        <span className="material-symbols-outlined text-[14px] shrink-0" aria-hidden="true">
          {cfg.icon}
        </span>
      )}
      <span>{cfg.label}</span>
    </span>
  );
};