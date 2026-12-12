import React from 'react';

export interface PageHeadingProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeading: React.FC<PageHeadingProps> = ({
  title,
  description,
  actions,
}) => {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 border-b border-[#E8EBE7]">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold text-[#202522] tracking-tight font-display">
          {title}
        </h1>
        {description && (
          <p className="text-sm text-[#59615B] mt-1">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
};
