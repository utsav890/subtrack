import React from 'react';

export interface PageHeadingProps {
  title: string;
  subtitle?: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeading: React.FC<PageHeadingProps> = ({
  title,
  subtitle,
  description,
  actions,
}) => {
  return (
    <header className="flex flex-wrap items-end justify-between gap-gutter-md pb-gutter-lg border-b border-outline-variant">
      <div>
        <h1 className="text-headline-lg font-headline text-on-surface">{title}</h1>
        {subtitle && <p className="text-body-md font-body text-on-surface-variant mt-gutter-xs">{subtitle}</p>}
        {description && (
          <p className="text-body-md font-body text-on-surface-variant mt-gutter-xs">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-gutter-sm flex-wrap">{actions}</div>}
    </header>
  );
};