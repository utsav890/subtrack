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
    <header className="flex flex-col items-stretch gap-gutter-md pb-gutter-lg border-b border-outline-variant sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-balance text-headline-lg font-headline text-on-surface">{title}</h1>
        {subtitle && <p className="text-body-md font-body text-on-surface-variant mt-gutter-xs max-w-2xl">{subtitle}</p>}
        {description && (
          <p className="text-body-md font-body text-on-surface-variant mt-gutter-xs max-w-2xl">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0 max-sm:w-full">
          {actions}
        </div>
      )}
    </header>
  );
};