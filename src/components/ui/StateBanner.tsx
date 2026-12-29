import React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { Button } from './Button';

export interface StateBannerProps {
  variant: 'error' | 'success' | 'info' | 'warning';
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  /** Compact layout for tight mobile headers and preview bars. */
  compact?: boolean;
}

const styles = {
  error: {
    box: 'bg-danger-container border-danger/30 text-on-danger-container',
    icon: <AlertCircle className="h-4 w-4 text-danger shrink-0 mt-0.5" />,
  },
  warning: {
    box: 'bg-warning-container border-warning/30 text-on-warning-container',
    icon: <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />,
  },
  success: {
    box: 'bg-success-container border-success/30 text-on-success-container',
    icon: <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />,
  },
  info: {
    box: 'bg-surface-container-low border-outline-variant text-on-surface',
    icon: <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />,
  },
};

export const StateBanner: React.FC<StateBannerProps> = ({
  variant,
  title,
  description,
  actionLabel,
  onAction,
  className = '',
  compact = false,
}) => {
  const s = styles[variant];
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border flex items-center justify-between ${compact ? 'px-3 py-2 gap-2' : 'px-4 py-3 flex-col sm:flex-row sm:items-center gap-3'} ${s.box} ${className}`}
    >
      <div className={`flex items-start min-w-0 ${compact ? 'gap-2' : 'gap-2.5'}`}>
        {s.icon}
        <div className="min-w-0">
          <p className={`font-medium ${compact ? 'text-body-sm leading-tight' : 'text-sm'}`}>{title}</p>
          {description && (
            <p className={`text-on-surface-variant ${compact ? 'text-body-xs leading-tight mt-0.5' : 'text-xs mt-0.5'}`}>
              {description}
            </p>
          )}
        </div>
      </div>
      {actionLabel && onAction && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onAction}
          className={`shrink-0 ${compact ? 'px-gutter-sm' : 'self-start sm:self-center'}`}
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
