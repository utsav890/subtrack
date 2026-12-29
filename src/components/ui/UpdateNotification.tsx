import { useCallback, useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { APP_BUILD_ID, APP_VERSION, type AppVersionInfo } from '../../lib/appVersion';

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

  const shouldReduceMotion = useReducedMotion() ?? false;

  const versionLabel =
    latestVersion?.version && latestVersion.version !== APP_VERSION
      ? ` ${latestVersion.version}`
      : '';

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="pwa-update-notification"
          initial={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 36, scale: 0.96 }
          }
          animate={
            shouldReduceMotion
              ? { opacity: 1 }
              : { opacity: 1, y: 0, scale: 1 }
          }
          exit={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 28, scale: 0.97 }
          }
          transition={
            shouldReduceMotion
              ? { duration: 0.15 }
              : { type: 'spring', stiffness: 360, damping: 28, mass: 0.9 }
          }
          className="fixed left-4 right-4 sm:left-auto sm:right-6 sm:w-full sm:max-w-[420px] z-50 overflow-hidden rounded-2xl border border-[#2A4C3C]/85 bg-[#12261E] px-4 py-3.5 shadow-[0_20px_48px_-12px_rgba(7,20,14,0.65),0_0_28px_-4px_rgba(198,243,82,0.14)]"
          style={{
            bottom: 'calc(4rem + env(safe-area-inset-bottom) + 1rem)',
          }}
          role="status"
          aria-live="polite"
        >
          {/* Subtle background ambient light movement */}
          {!shouldReduceMotion && (
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute -top-12 -left-10 h-36 w-56 rounded-full bg-[radial-gradient(circle_at_center,rgba(198,243,82,0.16),transparent_68%)] blur-xl"
              animate={{
                x: [-12, 24, -12],
                opacity: [0.45, 0.75, 0.45],
              }}
              transition={{
                duration: 7,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          )}

          {/* Soft pulsing border glow */}
          {!shouldReduceMotion && (
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-2xl border border-[#C6F352]/30"
              animate={{ opacity: [0.2, 0.55, 0.2] }}
              transition={{
                duration: 3.6,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          )}

          <div className="relative flex items-center justify-between gap-3.5">
            {/* Animated icon with glow, rotating lime orbit, and floating motion */}
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2E5744] bg-[#183529]">
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 rounded-full bg-[#C6F352]/20 blur-md"
                animate={
                  shouldReduceMotion
                    ? undefined
                    : { scale: [0.9, 1.18, 0.9], opacity: [0.35, 0.75, 0.35] }
                }
                transition={{
                  duration: 3,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              />
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0.5 rounded-full border border-dashed border-[#C6F352]/45"
                animate={shouldReduceMotion ? undefined : { rotate: 360 }}
                transition={{
                  duration: 10,
                  repeat: Infinity,
                  ease: 'linear',
                }}
              />
              <motion.span
                aria-hidden="true"
                className="relative flex items-center justify-center text-[#C6F352]"
                animate={shouldReduceMotion ? undefined : { y: [-1.5, 1.5, -1.5] }}
                transition={{
                  duration: 2.6,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              >
                <Download className="h-4 w-4" strokeWidth={2.25} />
              </motion.span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold tracking-tight text-[#F4F8F5]">
                New version{versionLabel} available
              </p>
              <p className="text-[12px] leading-snug text-[#9EB5A8]">
                Refresh to load the latest changes.
              </p>
            </div>

            <motion.button
              type="button"
              onClick={handleRefresh}
              disabled={updating}
              whileHover={shouldReduceMotion || updating ? undefined : { scale: 1.03 }}
              whileTap={shouldReduceMotion || updating ? undefined : { scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 450, damping: 25 }}
              className="relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-xl bg-[#C6F352] px-3.5 py-2 text-[12.5px] font-semibold text-[#0F2119] shadow-[0_4px_14px_rgba(198,243,82,0.28)] transition-colors hover:bg-[#D2F76E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F352] focus-visible:ring-offset-2 focus-visible:ring-offset-[#12261E] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {!shouldReduceMotion && !updating && (
                <motion.span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 w-10 -skew-x-12 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                  animate={{ x: ['-160%', '260%'] }}
                  transition={{
                    duration: 2.2,
                    repeat: Infinity,
                    repeatDelay: 2.4,
                    ease: 'easeInOut',
                  }}
                />
              )}
              <motion.span
                aria-hidden="true"
                className="relative flex items-center"
                animate={
                  shouldReduceMotion || updating ? undefined : { y: [0, 1.5, 0] }
                }
                transition={{
                  duration: 1.8,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2.4} />
              </motion.span>
              <span className="relative">{updating ? 'Updating…' : 'Update'}</span>
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
