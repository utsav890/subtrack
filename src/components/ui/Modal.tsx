import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { fadeInScale, slideInRight } from '../motion/MotionPrimitives';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  variant?: 'modal' | 'drawer';
  size?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = 'modal',
  size = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeOnEscapeRef.current = closeOnEscape;
  }, [closeOnEscape]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (closeOnEscapeRef.current) onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && (active === first || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
      previousFocus?.focus?.();
    };
  }, [open]);

  if (variant === 'drawer') {
    return createPortal(
      <AnimatePresence>
        {open && (
        <motion.div
          key="drawer"
          initial={prefersReducedMotion ? false : 'hidden'}
          animate={prefersReducedMotion ? { opacity: 1 } : 'visible'}
          exit={prefersReducedMotion ? { opacity: 0, transition: { duration: 0 } } : 'exit'}
          variants={slideInRight}
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
        >
          <div
            className="fixed inset-0 bg-black/30 transition-opacity"
            onClick={closeOnBackdrop ? onClose : undefined}
            aria-hidden="true"
          />
          <div
            ref={panelRef}
            tabIndex={-1}
            className="relative z-10 w-full max-w-md bg-surface-container-lowest text-on-surface h-full border-l border-outline-variant shadow-lg flex flex-col outline-none"
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-outline-variant">
              <div>
                <h2 id={titleId} className="text-base font-semibold text-on-surface font-display">{title}</h2>
                {description && <p id={descriptionId} className="text-xs text-on-surface-variant mt-0.5">{description}</p>}
              </div>
              <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
                <X className="h-4 w-4 text-on-surface-variant" />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">{children}</div>
            {footer && (
              <div className="px-5 py-3.5 border-t border-outline-variant bg-surface-container-low/60 flex items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </div>
        </motion.div>
        )}
      </AnimatePresence>,
      document.body
    );
  }

  return createPortal(
    <AnimatePresence>
      {open && (
      <motion.div
        key="modal"
        initial={prefersReducedMotion ? false : 'hidden'}
        animate={prefersReducedMotion ? { opacity: 1, scale: 1 } : 'visible'}
        exit={prefersReducedMotion ? { opacity: 0, transition: { duration: 0 } } : 'exit'}
        variants={fadeInScale}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
      >
        <div
          className="fixed inset-0 bg-black/30 transition-opacity"
          onClick={closeOnBackdrop ? onClose : undefined}
          aria-hidden="true"
        />
        <div
          ref={panelRef}
          tabIndex={-1}
          className={[
            'relative z-10 w-full bg-surface-container-lowest text-on-surface border border-outline-variant shadow-popover flex flex-col max-h-[90vh] outline-none',
            'rounded-t-2xl sm:rounded-xl',
            sizeClasses[size],
          ].join(' ')}
        >
          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-outline-variant">
            <div>
              <h2 id={titleId} className="text-base font-semibold text-on-surface font-display">{title}</h2>
              {description && <p id={descriptionId} className="text-xs text-on-surface-variant mt-0.5">{description}</p>}
            </div>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
              <X className="h-4 w-4 text-on-surface-variant" />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4">{children}</div>
          {footer && (
            <div className="px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-outline-variant bg-surface-container-low/60 flex items-center justify-end gap-2 rounded-b-xl">
              {footer}
            </div>
          )}
        </div>
      </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
