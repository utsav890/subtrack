import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { APP_VERSION } from '../../lib/appVersion';
import { AnimatePresence, motion } from 'motion/react';
import { slideInUp } from '../motion/MotionPrimitives';

const STORAGE_KEY = 'subtrack_app_version';
const SW_UPDATE_CHECK_INTERVAL_MS = 60 * 1000;

export const UpdateNotification: React.FC = () => {
  const [show, setShow] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const intervalRef = useRef<number | null>(null);

  const handleRefresh = () => {
    setShow(false);
    registrationRef.current?.waiting?.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  };

  const setupUpdateListeners = useCallback(
    (registration: ServiceWorkerRegistration) => {
      registrationRef.current = registration;

      if (registration.waiting) {
        setShow(true);
      }

      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;

        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && registration.waiting) {
            setShow(true);
          }
        });
      });

      registration.addEventListener('controllerchange', () => {
        setShow(false);
      });
    },
    [],
  );

  const checkForUpdates = useCallback(async () => {
    if (!('serviceWorker' in navigator)) return;

    try {
      const registration = await navigator.serviceWorker.ready;
      setupUpdateListeners(registration);
      await registration.update();
    } catch {
      // Service worker not available yet
    }
  }, [setupUpdateListeners]);

  // Detect version change: if APP_VERSION differs from stored version, show update
  useEffect(() => {
    const storedVersion = localStorage.getItem(STORAGE_KEY);
    if (storedVersion && storedVersion !== APP_VERSION) {
      setShow(true);
    }
    localStorage.setItem(STORAGE_KEY, APP_VERSION);
  }, [APP_VERSION]);

  useEffect(() => {
    checkForUpdates();

    intervalRef.current = window.setInterval(checkForUpdates, SW_UPDATE_CHECK_INTERVAL_MS);

    return () => {
      if (intervalRef.current !== null) {
        window.clearInterval(intervalRef.current);
      }
    };
  }, [checkForUpdates]);

  if (!show) return null;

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
            New version {APP_VERSION} available
          </p>
          <p className="text-body-xs text-on-surface-variant">
            Refresh to load the latest changes.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={handleRefresh}>
          Refresh
        </Button>
      </motion.div>
    </AnimatePresence>
  );
};
