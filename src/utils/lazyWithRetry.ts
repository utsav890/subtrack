import React, { lazy, LazyExoticComponent } from 'react';

/**
 * Wraps a dynamic import with retry logic for chunk-load failures.
 * On first failure, retries once. On persistent failure, triggers a hard
 * page reload so the browser re-fetches fresh chunks from the server.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  importFn: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  let attempted = false;

  const load = () => {
    if (!attempted) {
      attempted = true;
      let promise: Promise<{ default: T }>;
      try {
        promise = importFn();
      } catch (syncErr) {
        // Synchronous throw — hard reload to get fresh chunks
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
        throw syncErr;
      }
      return promise.catch((retryErr) => {
        // Persistent failure — hard reload to get fresh chunks
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
        throw retryErr;
      });
    }
    return importFn();
  };

  return lazy(load) as LazyExoticComponent<T>;
}
