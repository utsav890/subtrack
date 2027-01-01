import React from 'react';
import { LoadingSkeleton } from './LoadingSkeleton';

export interface AppLoaderProps {
  /** Short status text shown under the mark. */
  label?: string;
  /** Fullscreen session check or a compact inline loader. */
  variant?: 'fullscreen' | 'inline';
}

const LoaderMark: React.FC<{ size?: 'sm' | 'md' }> = ({ size = 'md' }) => {
  const isSmall = size === 'sm';
  return (
    <div
      aria-hidden="true"
      className={`relative flex items-center justify-center ${isSmall ? 'h-14 w-14' : 'h-20 w-20'}`}
    >
      <span className="app-loader-glow absolute -inset-3 rounded-full bg-accent/30 blur-xl" />
      <span className="app-loader-ring absolute -inset-1 rounded-full border-2 border-transparent border-t-primary border-r-primary/40" />
      <span
        className={`relative flex items-center justify-center rounded-2xl bg-primary text-on-primary shadow-popover ${
          isSmall ? 'h-11 w-11' : 'h-16 w-16'
        }`}
      >
        <span
          className={`font-display font-bold tracking-tight ${
            isSmall ? 'text-xs' : 'text-lg'
          }`}
        >
          ST
        </span>
      </span>
    </div>
  );
};

/**
 * Branded loading state. Use "fullscreen" while the session is checked and
 * "inline" inside a page section.
 */
export const AppLoader: React.FC<AppLoaderProps> = ({
  label = 'Loading SubTrack…',
  variant = 'fullscreen',
}) => {
  if (variant === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center justify-center gap-3 py-10"
      >
        <LoaderMark size="sm" />
        <p className="text-body-sm font-medium text-on-surface-variant">{label}</p>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-surface px-6 text-center"
    >
      <LoaderMark />
      <div>
        <p className="text-title-lg font-display font-semibold text-on-surface">SubTrack</p>
        <p className="mt-1 text-body-sm text-on-surface-variant">{label}</p>
      </div>
      <div
        aria-hidden="true"
        className="h-1 w-32 overflow-hidden rounded-full bg-surface-container-high"
      >
        <span className="app-loader-bar block h-full w-1/2 rounded-full bg-primary" />
      </div>
    </div>
  );
};

/**
 * Route-level fallback shown while a lazy page chunk loads. It keeps the page
 * layout steady with an overview skeleton and a slim loading line on top.
 */
export const PageLoadingFallback: React.FC = () => (
  <div aria-busy="true" className="relative mx-auto w-full max-w-4xl py-3 sm:py-4">
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden rounded-full bg-surface-container-high"
    >
      <span className="page-progress-bar block h-full w-1/3 rounded-full bg-primary" />
    </div>
    <LoadingSkeleton variant="overview" />
    <span role="status" aria-live="polite" className="visually-hidden">
      Loading page…
    </span>
  </div>
);
