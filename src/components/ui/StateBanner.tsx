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
    box: 'bg-[#FBECEB] border-[#F2C7C4] text-[#202522]',
    icon: <AlertCircle className="h-4 w-4 text-[#D75C54] shrink-0 mt-0.5" />,
  },
  warning: {
    box: 'bg-[#FDF6E7] border-[#F3DFB4] text-[#202522]',
    icon: <AlertCircle className="h-4 w-4 text-[#D69B35] shrink-0 mt-0.5" />,
  },
  success: {
    box: 'bg-[#E6F1E9] border-[#C8E2D0] text-[#202522]',
    icon: <CheckCircle2 className="h-4 w-4 text-[#26845B] shrink-0 mt-0.5" />,
  },
  info: {
    box: 'bg-[#F6F7F5] border-[#E8EBE7] text-[#202522]',
    icon: <Info className="h-4 w-4 text-[#253D32] shrink-0 mt-0.5" />,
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
          {description && <p className="text-xs text-[#59615B] mt-0.5">{description}</p>}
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
