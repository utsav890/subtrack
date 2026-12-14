import React from 'react';

export const AuthLayout: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, subtitle, children, footer }) => {
  return (
    <div className="min-h-screen bg-surface flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="h-10 w-10 rounded-xl bg-primary text-on-primary flex items-center justify-center text-sm font-semibold font-display mb-3">
            ST
          </div>
          <span className="text-sm font-semibold text-on-surface font-display">SubTrack</span>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Private group expenses, simply split.
          </p>
        </div>

        <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm">
          <div className="mb-5">
            <h1 className="text-xl font-semibold text-on-surface font-display">{title}</h1>
            <p className="text-xs text-on-surface-variant mt-1">{subtitle}</p>
          </div>
          {children}
        </div>

        {footer && <div className="text-center text-xs text-on-surface-variant">{footer}</div>}
      </div>
    </div>
  );
};