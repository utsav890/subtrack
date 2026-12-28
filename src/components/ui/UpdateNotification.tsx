import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { APP_BUILD_ID, APP_VERSION, type AppVersionInfo } from '../../lib/appVersion';
import { AnimatePresence, motion } from 'framer-motion';
import { slideInUp } from '../motion/MotionPrimitives';

const UPDATE_CHECK_INTERVAL_MS = 60 * 1000;
const WAITING_WORKER_TIMEOUT_MS = 4000;
const WORKER_ACTIVATION_TIMEOUT_MS = 2000;

async function fetchLatestVersion(): Promise<AppVersionInfo | null> {
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<AppVersionInfo>;
    if (typeof data.buildId !== 'string' || data.buildId.length === 0) return null;
    return {
      version: typeof data.version === 'string' ? data.version : APP_VERSION,
      buildId: data.buildId,
      buildDate: typeof data.buildDate === 'string' ? data.buildDate : '',
    };
  } catch {
    return null;
  }
}

function activateWaitingWorker(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    if (!('serviceWorker' in navigator)) {
      resolve();
      return;
    }

    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', finish);
      window.clearTimeout(timer);
      resolve();
    };

    navigator.serviceWorker.addEventListener('controllerchange', finish);
    timer = window.setTimeout(finish, WORKER_ACTIVATION_TIMEOUT_MS);
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

async function findWaitingWorker(
  registration: ServiceWorkerRegistration,
): Promise<ServiceWorker | null> {
  if (registration.waiting) return registration.waiting;

  await registration.update().catch(() => undefined);
  if (registration.waiting) return registration.waiting;
  if (!registration.installing) return null;

  return new Promise((resolve) => {
    let timer = 0;
    const finish = (worker: ServiceWorker | null) => {
      registration.removeEventListener('updatefound', handleUpdateFound);
      window.clearTimeout(timer);
      resolve(worker);
    };
    const watchInstalling = (installing: ServiceWorker) => {
      if (installing.state === 'installed') {
        finish(registration.waiting ?? installing);
        return;
      }
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          finish(registration.waiting ?? installing);
        } else if (installing.state === 'redundant') {
          finish(null);
        }
      });
    };
    const handleUpdateFound = () => {
      if (registration.installing) watchInstalling(registration.installing);
    };
    if (registration.installing) {
      watchInstalling(registration.installing);
    }
    timer = window.setTimeout(() => finish(registration.waiting ?? null), WAITING_WORKER_TIMEOUT_MS);
    registration.addEventListener('updatefound', handleUpdateFound);
  });
}

async function clearAppCaches() {
  if (!('caches' in window)) return;
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith('workbox-') || key.includes('precache'))
      .map((key) => caches.delete(key)),
  );
}

export const UpdateNotification: React.FC = () => {
  const [show, setShow] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [latestVersion, setLatestVersion] = useState<AppVersionInfo | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const markUpdateAvailable = useCallback((version: AppVersionInfo | null) => {
    if (version && version.buildId === APP_BUILD_ID) return;
    setLatestVersion(version);
    setShow(true);
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (!('serviceWorker' in navigator)) return;
    try {
      let registration = registrationRef.current ?? (await navigator.serviceWorker.getRegistration()) ?? null;
      if (registration) {
        registrationRef.current = registration;
        void registration.update().catch(() => undefined);
        if (registration.waiting) {
          markUpdateAvailable(null);
        }
      }
    } catch {
      // Service worker API not available yet.
    }

    const latest = await fetchLatestVersion();
    if (latest && latest.buildId !== APP_BUILD_ID) {
      markUpdateAvailable(latest);
    }
  }, [markUpdateAvailable]);

  // Register the service worker in prompt mode. A new worker waits until
  // the user refreshes from the update banner.
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

    let cancelled = false;
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((registration) => {
        if (cancelled) return;
        registrationRef.current = registration;
        if (registration.waiting) markUpdateAvailable(null);
        void registration.update().catch(() => undefined);
      })
      .catch((error) => {
        console.warn('Service worker registration failed', error);
      });

    return () => {
      cancelled = true;
    };
  }, [markUpdateAvailable]);

  // Poll /version.json so a new deployment is detected even before the
  // browser checks for a new service worker.
  useEffect(() => {
    if (!import.meta.env.PROD) return;

    const checkWhenVisible = () => {
      if (document.visibilityState === 'visible') void checkForUpdates();
    };

    void checkForUpdates();
    const intervalId = window.setInterval(checkWhenVisible, UPDATE_CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', checkWhenVisible);
    window.addEventListener('online', checkWhenVisible);
    window.addEventListener('focus', checkWhenVisible);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', checkWhenVisible);
      window.removeEventListener('online', checkWhenVisible);
      window.removeEventListener('focus', checkWhenVisible);
    };
  }, [checkForUpdates]);

  const handleRefresh = async () => {
    if (updating) return;
    setUpdating(true);

    try {
      if ('serviceWorker' in navigator) {
        const registration =
          registrationRef.current ??
          (await navigator.serviceWorker.getRegistration()) ??
          null;

        if (registration) {
          const waiting = await findWaitingWorker(registration);
          if (waiting) {
            await activateWaitingWorker(waiting);
          } else {
            // No waiting worker: remove stale app cache and worker, then
            // reload from the network. User data in localStorage is kept.
            await registration.unregister().catch(() => false);
            await clearAppCaches().catch(() => undefined);
          }
        } else {
          await clearAppCaches().catch(() => undefined);
        }
      } else {
        await clearAppCaches().catch(() => undefined);
      }
    } catch {
      // The reload below still fetches the latest app shell.
    }

    window.location.reload();
  };

  if (!show) return null;

  const versionLabel =
    latestVersion?.version && latestVersion.version !== APP_VERSION
      ? ` ${latestVersion.version}`
      : '';

  return (
    <AnimatePresence>
      <motion.div
        initial="hidden"
        animate="visible"
        exit="exit"
        variants={slideInUp}
        className="fixed left-4 right-4 z-50 flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg"
        style={{
          bottom: 'calc(4rem + env(safe-area-inset-bottom) + 1rem)',
        }}
        role="status"
        aria-live="polite"
      >
        <div className="flex-1 min-w-0">
          <p className="text-body-sm font-medium text-on-surface">
            New version{versionLabel} available
          </p>
          <p className="text-body-xs text-on-surface-variant">
            Refresh to load the latest changes.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={updating}>
          {updating ? 'Updating…' : 'Refresh'}
        </Button>
      </motion.div>
    </AnimatePresence>
  );
};
