import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useToast, type ToastVariant } from '../../context/ToastContext';

const iconMap: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-success shrink-0" />,
  error: <AlertCircle className="h-4 w-4 text-danger shrink-0" />,
  warning: <AlertCircle className="h-4 w-4 text-warning shrink-0" />,
  info: <Info className="h-4 w-4 text-primary shrink-0" />,
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToast();
  const prefersReducedMotion = Boolean(useReducedMotion());

  return (
    <div
      aria-live="polite"
      className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+1rem)] lg:bottom-5 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout={prefersReducedMotion ? false : 'position'}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
            }
            className="pointer-events-auto rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 shadow-popover flex items-start gap-3"
          >
            <div className="mt-0.5">{iconMap[t.variant]}</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-on-surface break-words">{t.title}</p>
              {t.description && (
                <p className="text-xs text-on-surface-variant mt-0.5 break-words">{t.description}</p>
              )}
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    const action = t.action;
                    dismissToast(t.id);
                    action?.onClick();
                  }}
                  className="mt-1.5 inline-flex min-h-8 items-center rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-surface-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                >
                  {t.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss"
              className="inline-flex h-8 w-8 -m-1.5 items-center justify-center rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
