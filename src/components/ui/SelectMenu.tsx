import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectMenuOption {
  value: string;
  label: string;
}

export interface SelectMenuProps {
  /** Accessible name for the trigger, for example "Filter by member". */
  label: string;
  /** Heading shown at the top of the phone bottom sheet. Defaults to label. */
  sheetTitle?: string;
  value: string;
  options: SelectMenuOption[];
  onChange: (value: string) => void;
  className?: string;
}

const ease = [0.22, 1, 0.36, 1] as const;

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(max-width: 639px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  return isMobile;
}

/**
 * In-app select: a styled trigger that opens a bottom sheet on phones and a
 * small dropdown on desktop. It replaces the phone's native picker so the
 * menu follows the app colors and motion.
 */
export const SelectMenu: React.FC<SelectMenuProps> = ({
  label,
  sheetTitle,
  value,
  options,
  onChange,
  className = '',
}) => {
  const reducedMotion = Boolean(useReducedMotion());
  const isMobileViewport = useIsMobileViewport();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.('[data-select-menu]')) return;
      if (buttonRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeLabel =
    options.find((option) => option.value === value)?.label ?? options[0]?.label ?? '';
  const menuTitle = sheetTitle ?? label;

  const handleSelect = (next: string) => {
    setOpen(false);
    onChange(next);
  };

  const optionButtons = options.map((option) => {
    const active = option.value === value;
    return (
      <button
        key={option.value}
        type="button"
        role="option"
        aria-selected={active}
        onClick={() => handleSelect(option.value)}
        className={`flex w-full min-h-11 items-center justify-between gap-3 rounded-lg px-3 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 ${
          active
            ? 'bg-surface-container font-medium text-on-surface'
            : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
        }`}
      >
        <span className="truncate">{option.label}</span>
        {active ? (
          <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <span className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
      </button>
    );
  });

  return (
    <div className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${activeLabel}`}
        onClick={() => setOpen((current) => !current)}
        className={`w-full h-11 inline-flex items-center justify-between gap-2 rounded-lg border border-outline-variant bg-surface-container-low pl-3 pr-2.5 text-left text-body-sm text-on-surface outline-none transition-[border-color,box-shadow] duration-200 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15 cursor-pointer ${className}`}
      >
        <span className="truncate">{activeLabel}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-on-surface-variant transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {!isMobileViewport && (
        <AnimatePresence>
          {open && (
            <motion.div
              key="select-menu"
              data-select-menu
              role="listbox"
              aria-label={menuTitle}
              initial={reducedMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: 0.16, ease }}
              className="absolute left-0 top-full z-30 mt-1.5 w-max min-w-full max-w-[16rem] origin-top-left rounded-xl border border-outline-variant bg-surface-container-lowest p-1.5 shadow-popover"
            >
              <div className="space-y-0.5">{optionButtons}</div>
            </motion.div>
          )}
        </AnimatePresence>
      )}

      {isMobileViewport &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="select-sheet"
                initial={reducedMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 0.18, ease }}
                className="fixed inset-0 z-50 flex items-end"
              >
                <div
                  className="absolute inset-0 bg-black/30"
                  onClick={() => setOpen(false)}
                  aria-hidden="true"
                />
                <motion.div
                  data-select-menu
                  role="listbox"
                  aria-label={menuTitle}
                  initial={reducedMotion ? false : { y: 32 }}
                  animate={{ y: 0 }}
                  exit={reducedMotion ? undefined : { y: 32 }}
                  transition={{ duration: 0.26, ease }}
                  className="relative z-10 w-full rounded-t-2xl border-t border-outline-variant bg-surface-container-lowest text-on-surface shadow-popover pb-[max(1rem,env(safe-area-inset-bottom))]"
                >
                  <div className="flex justify-center pt-2.5 pb-1">
                    <span className="h-1 w-9 rounded-full bg-outline-variant" aria-hidden="true" />
                  </div>
                  <p className="px-5 pt-1 pb-2 text-label-sm font-label uppercase tracking-wide text-on-surface-variant">
                    {menuTitle}
                  </p>
                  <div className="px-2 space-y-0.5">{optionButtons}</div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
};
