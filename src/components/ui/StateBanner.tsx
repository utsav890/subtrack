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
}) => {
  const s = styles[variant];
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s.box} ${className}`}
    >
      <div className="flex items-start gap-2.5">
        {s.icon}
        <div>
          <p className="text-sm font-medium">{title}</p>
          {description && <p className="text-xs text-on-surface-variant mt-0.5">{description}</p>}
        </div>
      </div>
      {actionLabel && onAction && (
        <Button variant="secondary" size="sm" onClick={onAction} className="self-start sm:self-center">
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
