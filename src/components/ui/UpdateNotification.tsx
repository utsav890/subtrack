import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { APP_BUILD_ID, APP_VERSION, type AppVersionInfo } from '../../lib/appVersion';

const UPDATE_CHECK_INTERVAL_MS = 60 * 1000;
const WAITING_WORKER_TIMEOUT_MS = 4000;
const WORKER_ACTIVATION_TIMEOUT_MS = 2000;
const UPDATE_SNOOZE_MS = 30 * 60 * 1000;
const UPDATE_COMPLETE_PAUSE_MS = 900;
const UPDATE_COMPLETE_PAUSE_REDUCED_MS = 250;

type UpdatePhase = 'available' | 'updating' | 'complete';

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

/**
 * Tell the waiting worker to activate. Resolves true only when the
 * browser confirms the new worker took control (controllerchange).
 */
function activateWaitingWorker(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    if (!('serviceWorker' in navigator)) {
      resolve(false);
      return;
    }

    let settled = false;
    let timer = 0;
    const finish = (activated: boolean) => {
      if (settled) return;
      settled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.clearTimeout(timer);
      resolve(activated);
    };
    const handleControllerChange = () => finish(true);

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    timer = window.setTimeout(() => finish(false), WORKER_ACTIVATION_TIMEOUT_MS);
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

/** Pause nonessential motion while the card is offscreen or the tab is hidden. */
function useCardActive(ref: { current: HTMLElement | null }, active: boolean): boolean {
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  );

  useEffect(() => {
    const node = ref.current;
    if (!active || !node || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setInView(entry.isIntersecting);
      },
      { threshold: 0.1 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [active, ref]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => setTabVisible(document.visibilityState !== 'hidden');
    handleVisibility();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  return active && inView && tabVisible;
}

const UpdateIcon: React.FC<{ phase: UpdatePhase; animate: boolean }> = ({ phase, animate }) => {
  return (
    <div
      className={`relative flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border transition-colors duration-300 ${
        phase === 'complete'
          ? 'border-[#C6F352]/50 bg-[#1A3C2B]'
          : 'border-[#2E5744] bg-[#173127]'
      }`}
    >
      {phase === 'available' && (
        <>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-1.5 rounded-full bg-[#C6F352]/25 blur-md"
            animate={
              animate
                ? { scale: [0.85, 1.15, 0.85], opacity: [0.35, 0.7, 0.35] }
                : { scale: 1, opacity: 0.4 }
            }
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0.5 rounded-full border border-dashed border-[#C6F352]/45"
            animate={animate ? { rotate: 360 } : undefined}
            transition={{ duration: 11, repeat: Infinity, ease: 'linear' }}
          />
          <motion.span
            aria-hidden="true"
            className="relative flex items-center justify-center text-[#C6F352]"
            animate={animate ? { y: [-1.5, 1.5, -1.5] } : undefined}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <Download className="h-[18px] w-[18px]" strokeWidth={2.3} />
          </motion.span>
          {animate && (
            <>
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute -right-1 -top-1 h-1.5 w-1.5 rotate-45 rounded-[1px] bg-[#E6FF9A]"
                animate={{ opacity: [0, 0, 1, 0, 0], scale: [0.3, 0.3, 1, 0.7, 0.3] }}
                transition={{ duration: 4.8, repeat: Infinity, delay: 0.5, ease: 'easeInOut' }}
              />
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-0.5 -left-1 h-1 w-1 rounded-full bg-[#C6F352]/80"
                animate={{ opacity: [0, 0, 0.9, 0, 0], scale: [0.4, 0.4, 1, 0.6, 0.4] }}
                transition={{ duration: 5.6, repeat: Infinity, delay: 1.9, ease: 'easeInOut' }}
              />
            </>
          )}
        </>
      )}

      {phase === 'updating' && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0.5 rounded-full border border-[#C6F352]/20"
          />
          <motion.span
            aria-hidden="true"
            className="h-5 w-5 rounded-full border-2 border-[#C6F352]/25 border-t-[#C6F352]"
            animate={animate ? { rotate: 360 } : undefined}
            transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
          />
        </>
      )}

      {phase === 'complete' && (
        <>
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 rounded-full bg-[#C6F352]/20 blur-md"
            animate={
              animate
                ? { scale: [0.9, 1.15, 1], opacity: [0.5, 0.8, 0.55] }
                : { opacity: 0.5 }
            }
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="relative h-6 w-6 text-[#C6F352]"
            initial={animate ? { scale: 0.7, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
            <motion.path
              d="M8 12.3l2.6 2.6L16.2 9.3"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={animate ? { pathLength: 0 } : false}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.42, ease: 'easeOut', delay: 0.08 }}
            />
          </motion.svg>
        </>
      )}
    </div>
  );
};

export const UpdateNotification: React.FC = () => {
  const [show, setShow] = useState(false);
  const [phase, setPhase] = useState<UpdatePhase>('available');
  const [latestVersion, setLatestVersion] = useState<AppVersionInfo | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef<UpdatePhase>('available');
  const deferredUntilRef = useRef(0);
  const shouldReduceMotion = useReducedMotion() ?? false;

  const setUpdatePhase = useCallback((next: UpdatePhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const markUpdateAvailable = useCallback((version: AppVersionInfo | null) => {
    if (version && version.buildId === APP_BUILD_ID) return;
    if (phaseRef.current !== 'available') return;
    if (Date.now() < deferredUntilRef.current) return;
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
    if (phaseRef.current !== 'available') return;
    setUpdatePhase('updating');

    let confirmed = false;
    try {
      if ('serviceWorker' in navigator) {
        const registration =
          registrationRef.current ??
          (await navigator.serviceWorker.getRegistration()) ??
          null;

        if (registration) {
          const waiting = await findWaitingWorker(registration);
          if (waiting) {
            confirmed = await activateWaitingWorker(waiting);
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

    // Only show the success state after the browser confirms the new worker
    // took control. Other paths reload directly, exactly as before.
    if (confirmed) {
      setUpdatePhase('complete');
      await new Promise<void>((resolve) => {
        window.setTimeout(
          resolve,
          shouldReduceMotion ? UPDATE_COMPLETE_PAUSE_REDUCED_MS : UPDATE_COMPLETE_PAUSE_MS,
        );
      });
    }

    window.location.reload();
  };

  const handleDefer = useCallback(() => {
    if (phaseRef.current !== 'available') return;
    deferredUntilRef.current = Date.now() + UPDATE_SNOOZE_MS;
    setShow(false);
  }, []);

  const cardActive = useCardActive(cardRef, show && !shouldReduceMotion);
  const animateNow = !shouldReduceMotion && cardActive;

  const versionLabel =
    latestVersion?.version && latestVersion.version !== APP_VERSION
      ? `v${latestVersion.version}`
      : '';

  const title =
    phase === 'available'
      ? 'A new SubTrack update is ready'
      : phase === 'updating'
        ? 'Updating SubTrack…'
        : 'Update complete';

  const description =
    phase === 'available'
      ? 'Refresh to load the latest features and fixes.'
      : phase === 'updating'
        ? 'Applying the latest update. The app will reload when it is ready.'
        : 'SubTrack is up to date. Reloading now…';

  const interactiveMotion = animateNow
    ? { whileHover: { scale: 1.025 }, whileTap: { scale: 0.97 } }
    : {};

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="pwa-update-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: shouldReduceMotion ? 0.12 : 0.2, ease: 'easeOut' }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0A1711]/45 p-4 backdrop-blur-[3px]"
        >
          <motion.div
            ref={cardRef}
            key="pwa-update-notification"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 18, scale: 0.94 }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 12, scale: 0.95 }
            }
            transition={
              shouldReduceMotion
                ? { duration: 0.15 }
                : { type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }
            }
            role="status"
            aria-live="polite"
            aria-atomic="true"
            aria-busy={phase === 'updating'}
            className="relative w-full max-w-[380px] sm:max-w-[404px] overflow-hidden rounded-[26px] border border-[#2F5946] bg-[#11251D] shadow-[0_28px_72px_-16px_rgba(4,14,10,0.82),0_0_40px_-10px_rgba(198,243,82,0.22)]"
          >
            {/* Ambient background light movement */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute -left-16 -top-20 h-52 w-72 rounded-full bg-[radial-gradient(circle_at_center,rgba(198,243,82,0.16),transparent_68%)] blur-2xl"
              animate={
                animateNow
                  ? { x: [-10, 26, -10], opacity: [0.35, 0.6, 0.35] }
                  : { x: 0, opacity: 0.4 }
              }
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            />

            {/* Subtle animated lime highlight along the top edge */}
            {animateNow && (
              <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-0 h-px w-1/3 bg-gradient-to-r from-transparent via-[#C6F352]/80 to-transparent"
                animate={{ x: ['-110%', '330%'] }}
                transition={{
                  duration: 5.5,
                  repeat: Infinity,
                  repeatDelay: 1.2,
                  ease: 'easeInOut',
                }}
              />
            )}

            {/* Soft pulsing border glow */}
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[26px] border border-[#C6F352]/25"
              animate={animateNow ? { opacity: [0.25, 0.65, 0.25] } : { opacity: 0.35 }}
              transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
            />

            <div className="relative flex flex-col gap-4 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <UpdateIcon phase={phase} animate={animateNow} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-[#2E5744] bg-[#173127] px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-[#CFE0D5]">
                        App update
                      </span>
                      {phase === 'available' && versionLabel && (
                        <span className="inline-flex items-center rounded-full border border-[#C6F352]/30 bg-[#C6F352]/12 px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-[#D6F77B]">
                          {versionLabel}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {phase === 'available' && (
                  <motion.button
                    type="button"
                    onClick={handleDefer}
                    aria-label="Dismiss update notification"
                    whileTap={animateNow ? { scale: 0.9 } : undefined}
                    transition={{ type: 'spring', stiffness: 450, damping: 25 }}
                    className="-mr-1 -mt-1 inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#9AB2A4] transition-colors hover:bg-white/10 hover:text-[#F4F8F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F352] focus-visible:ring-offset-2 focus-visible:ring-offset-[#11251D]"
                  >
                    <X className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                  </motion.button>
                )}
              </div>

              <div className="min-w-0">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={phase}
                    initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                    animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0.12 }
                        : { duration: 0.18, ease: 'easeOut' }
                    }
                  >
                    <p className="text-[16px] font-semibold leading-6 tracking-tight text-[#F4F8F5]">
                      {title}
                    </p>
                    <p className="mt-1 text-[13px] leading-[1.5] text-[#B3C7BC]">
                      {description}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              <div className="relative min-h-11">
                <AnimatePresence mode="wait" initial={false}>
                  {phase === 'available' && (
                    <motion.div
                      key="actions"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0.12 }
                          : { duration: 0.18, ease: 'easeOut' }
                      }
                      className="flex items-center gap-2.5"
                    >
                      <motion.button
                        type="button"
                        onClick={handleRefresh}
                        whileHover={interactiveMotion.whileHover}
                        whileTap={interactiveMotion.whileTap}
                        transition={{ type: 'spring', stiffness: 450, damping: 26 }}
                        className="relative inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl bg-[#C6F352] px-4 text-[13.5px] font-semibold text-[#0F2119] shadow-[0_4px_14px_rgba(198,243,82,0.28)] transition-colors hover:bg-[#D2F76E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F352] focus-visible:ring-offset-2 focus-visible:ring-offset-[#11251D]"
                      >
                        {animateNow && (
                          <motion.span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 w-10 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                            animate={{ x: ['-160%', '320%'] }}
                            transition={{
                              duration: 2.2,
                              repeat: Infinity,
                              repeatDelay: 2.6,
                              ease: 'easeInOut',
                            }}
                          />
                        )}
                        <Download className="relative h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                        <span className="relative">Update now</span>
                      </motion.button>

                      <motion.button
                        type="button"
                        onClick={handleDefer}
                        whileHover={animateNow ? { scale: 1.02 } : undefined}
                        whileTap={animateNow ? { scale: 0.97 } : undefined}
                        transition={{ type: 'spring', stiffness: 450, damping: 26 }}
                        className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-[#2E5744] bg-[#173127]/80 px-4 text-[13px] font-medium text-[#D6E6DC] transition-colors hover:border-[#3A6A54] hover:bg-[#1C3A2D] hover:text-[#F4F8F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F352] focus-visible:ring-offset-2 focus-visible:ring-offset-[#11251D]"
                      >
                        Later
                      </motion.button>
                    </motion.div>
                  )}

                  {phase === 'updating' && (
                    <motion.div
                      key="updating"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0.12 }
                          : { duration: 0.18, ease: 'easeOut' }
                      }
                    >
                      <button
                        type="button"
                        disabled
                        aria-busy="true"
                        className="inline-flex min-h-11 w-full cursor-wait items-center justify-center gap-2 rounded-xl border border-[#C6F352]/25 bg-[#C6F352]/10 px-4 text-[13.5px] font-semibold text-[#D6F77B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6F352] focus-visible:ring-offset-2 focus-visible:ring-offset-[#11251D] disabled:cursor-wait"
                      >
                        <motion.span
                          aria-hidden="true"
                          className="h-4 w-4 rounded-full border-2 border-[#C6F352]/25 border-t-[#C6F352]"
                          animate={animateNow ? { rotate: 360 } : undefined}
                          transition={{ duration: 0.85, repeat: Infinity, ease: 'linear' }}
                        />
                        Updating…
                      </button>
                    </motion.div>
                  )}

                  {phase === 'complete' && (
                    <motion.div
                      key="complete"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={
                        shouldReduceMotion
                          ? { duration: 0.12 }
                          : { duration: 0.18, ease: 'easeOut' }
                      }
                      className="flex min-h-11 items-center gap-2.5 text-[13px] font-medium text-[#B8E986]"
                    >
                      <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#C6F352]/15">
                        {animateNow ? (
                          <motion.span
                            aria-hidden="true"
                            className="absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#C6F352]/80 to-transparent"
                            animate={{ x: ['-100%', '220%'] }}
                            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-[#C6F352]/60"
                          />
                        )}
                      </span>
                      <span className="shrink-0">Reloading</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
