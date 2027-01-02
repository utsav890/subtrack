import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShieldAlert, Wrench } from 'lucide-react';
import { Button } from './Button';

interface MaintenanceScreenProps {
  message?: string;
  onRetry?: () => Promise<void> | void;
}

export const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({
  message,
  onRetry,
}) => {
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    if (!onRetry) {
      window.location.reload();
      return;
    }
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-outline-variant bg-surface-container-lowest p-6 sm:p-8 shadow-card text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-container text-on-warning-container">
          <Wrench className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-container/70 px-3 py-1 text-label-sm font-label text-on-warning-container">
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
            Scheduled maintenance
          </span>
          <h1 className="text-headline-md font-display text-on-surface">
            SubTrack will be right back
          </h1>
          <p className="text-body-sm text-on-surface-variant leading-relaxed">
            {message ||
              'SubTrack is currently undergoing scheduled maintenance. Please check back shortly.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <Button
            type="button"
            loading={retrying}
            onClick={handleRetry}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            className="w-full sm:w-auto min-h-11"
          >
            Check again
          </Button>
          <Link
            to="/login"
            className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl border border-outline-variant bg-surface-container-low px-4 text-label-md font-label text-on-surface hover:bg-surface-container transition-colors"
          >
            Super Admin sign in
          </Link>
        </div>
      </div>
    </div>
  );
};
