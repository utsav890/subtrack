import React from 'react';

export interface LoadingSkeletonProps {
  variant?: 'list' | 'table' | 'cards' | 'overview';
  rows?: number;
}

const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`rounded bg-surface-container-high shimmer ${className}`}
    style={{
      background: 'linear-gradient(90deg, var(--color-surface-container-high) 25%, var(--color-outline-variant) 50%, var(--color-surface-container-high) 75%)',
      backgroundSize: '200% 100%',
      animation: 'shimmer 1.5s infinite linear',
    }}
  />
);

export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  variant = 'list',
  rows = 4,
}) => {
  if (variant === 'cards') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 flex flex-col gap-2.5">
            <Bone className="h-3 w-20" />
            <Bone className="h-6 w-24" />
            <Bone className="h-3 w-28" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'overview') {
    return (
      <div className="space-y-6">
        <LoadingSkeleton variant="cards" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl border border-outline-variant bg-surface-container-lowest p-4 space-y-3">
            <Bone className="h-4 w-40" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <Bone className="h-8 w-8 rounded-full" />
                  <div className="space-y-1.5">
                    <Bone className="h-3.5 w-28" />
                    <Bone className="h-3 w-36" />
                  </div>
                </div>
                <Bone className="h-5 w-16" />
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-4 space-y-3">
            <Bone className="h-4 w-32" />
            <Bone className="h-24 w-full" />
            <Bone className="h-9 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className="rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden">
        <div className="px-4 py-3 border-b border-outline-variant bg-surface-container-low flex gap-6">
          <Bone className="h-3 w-24" />
          <Bone className="h-3 w-28" />
          <Bone className="h-3 w-20" />
          <Bone className="h-3 w-16 ml-auto" />
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 py-3.5 border-b border-outline-variant last:border-b-0 flex items-center gap-4">
            <Bone className="h-8 w-8 rounded-full shrink-0" />
            <div className="flex-1 space-y-1.5">
              <Bone className="h-3.5 w-36" />
              <Bone className="h-3 w-48" />
            </div>
            <Bone className="h-5 w-16 rounded-full" />
            <Bone className="h-4 w-14" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-outline-variant bg-surface-container-lowest divide-y divide-outline-variant">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Bone className="h-8 w-8 rounded-full" />
            <div className="space-y-1.5">
              <Bone className="h-3.5 w-32" />
              <Bone className="h-3 w-44" />
            </div>
          </div>
          <Bone className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
};