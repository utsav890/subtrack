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
      className={`rounded-md border border-outline-variant bg-surface-container-lowest overflow-hidden ${className}`}
    >
      {(title || actions) && (
        <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-md">
          <div className="min-w-0">
            {title && (
              <h2 className="text-title-md font-title text-on-surface truncate">
                {title}
              </h2>
            )}
            {description && (
              <p className="text-body-sm font-body text-on-surface-variant mt-gutter-xs truncate">{description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-gutter-sm shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-gutter-lg'}>{children}</div>
    </section>
  );
};