import React, { lazy, LazyExoticComponent } from 'react';

const CHUNK_RELOAD_KEY = 'subtrack_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function tryReloadOnceForChunk(): void {
  if (typeof window === 'undefined') return;
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

/**
 * Wraps a dynamic import with retry logic for chunk-load failures.
 * On first failure, retries once. On persistent failure, triggers a hard
 * page reload (at most once per 15s) so the browser re-fetches fresh chunks.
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
        tryReloadOnceForChunk();
        throw syncErr;
      }
      return promise.catch((retryErr) => {
        tryReloadOnceForChunk();
        throw retryErr;
      });
    }
    return importFn();
  };

  return lazy(load) as LazyExoticComponent<T>;
}
