import { useCallback, useEffect, useState } from 'react';
import { Button } from './Button';

interface UpdateNotificationProps {
  onUpdate: () => void;
}

export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  onUpdate,
}) => {
  const [show, setShow] = useState(false);

  const checkForUpdates = useCallback(async () => {
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready;
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              setShow(true);
            }
          });
        });
        // Proactively check for updates
        await registration.update();
      } catch {
        // Service worker not available or not registered yet
      }
    }
  }, []);

  useEffect(() => {
    checkForUpdates();
  }, [checkForUpdates]);

  const handleRefresh = () => {
    setShow(false);
    onUpdate();
  };

  if (!show) return null;

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-50 flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm bg-surface-container-lowest border border-outline-variant rounded-xl shadow-lg"
      role="status"
      aria-live="polite"
    >
      <div className="flex-1 min-w-0">
        <p className="text-body-sm font-medium text-on-surface">
          A new version of SubTrack is available.
        </p>
        <p className="text-body-xs text-on-surface-variant">
          Refresh to load the latest changes.
        </p>
      </div>
      <Button variant="ghost" size="sm" onClick={handleRefresh}>
        Refresh
      </Button>
    </div>
  );
};
