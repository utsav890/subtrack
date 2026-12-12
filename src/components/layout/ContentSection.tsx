import React from 'react';

export interface ContentSectionProps {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  noPadding?: boolean;
  className?: string;
}

export const ContentSection: React.FC<ContentSectionProps> = ({
  title,
  description,
  actions,
  children,
  noPadding = false,
  className = '',
}) => {
  return (
    <section
      className={`rounded-xl border border-[#E8EBE7] bg-white overflow-hidden ${className}`}
    >
      {(title || actions) && (
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#E8EBE7] flex items-center justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-[#202522] font-display truncate">
                {title}
              </h2>
            )}
            {description && (
              <p className="text-xs text-[#59615B] mt-0.5 truncate">{description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
};
