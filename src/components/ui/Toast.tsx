import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToast, type ToastVariant } from '../../context/ToastContext';

const iconMap: Record<ToastVariant, React.ReactNode> = {
  success: <CheckCircle2 className="h-4 w-4 text-[#26845B] shrink-0" />,
  error: <AlertCircle className="h-4 w-4 text-[#D75C54] shrink-0" />,
  warning: <AlertCircle className="h-4 w-4 text-[#D69B35] shrink-0" />,
  info: <Info className="h-4 w-4 text-[#253D32] shrink-0" />,
};

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto rounded-xl border border-[#E8EBE7] bg-white px-4 py-3 shadow-md flex items-start gap-3"
        >
          <div className="mt-0.5">{iconMap[t.variant]}</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[#202522]">{t.title}</p>
            {t.description && (
              <p className="text-xs text-[#59615B] mt-0.5">{t.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss"
            className="text-[#59615B] hover:text-[#202522] p-0.5 rounded cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
