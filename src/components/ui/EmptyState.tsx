import React from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={[
        'flex flex-col items-center justify-center text-center py-10 px-6 rounded-xl border border-dashed border-[#E8EBE7] bg-[#F6F7F5]/60',
        className,
      ].join(' ')}
    >
      <div className="h-10 w-10 rounded-full bg-white border border-[#E8EBE7] flex items-center justify-center text-[#59615B] mb-3">
        {icon || <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-[#202522]">{title}</h3>
      <p className="text-xs text-[#59615B] max-w-sm mt-1 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
