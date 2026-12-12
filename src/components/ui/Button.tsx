import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#253D32] text-white hover:bg-[#1D3128] active:bg-[#16261F] border border-transparent focus-visible:ring-2 focus-visible:ring-[#253D32]/30',
  secondary:
    'bg-white text-[#202522] border border-[#E8EBE7] hover:bg-[#F6F7F5] active:bg-[#EEF0ED] focus-visible:ring-2 focus-visible:ring-[#253D32]/20',
  ghost:
    'bg-transparent text-[#202522] border border-transparent hover:bg-[#F6F7F5] active:bg-[#EEF0ED] focus-visible:ring-2 focus-visible:ring-[#253D32]/20',
  destructive:
    'bg-[#B93E37] text-white border border-transparent hover:bg-[#A3342E] active:bg-[#8E2A24] focus-visible:ring-2 focus-visible:ring-[#B93E37]/30',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs font-medium rounded-lg gap-1.5',
  md: 'h-9 px-4 text-sm font-medium rounded-lg gap-2',
  lg: 'h-11 px-5 text-sm font-medium rounded-lg gap-2',
  icon: 'h-9 w-9 p-0 rounded-lg justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      children,
      className = '',
      type = 'button',
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={[
          'inline-flex items-center justify-center whitespace-nowrap transition-colors duration-150 outline-none select-none cursor-pointer',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(' ')}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0 inline-flex">{leftIcon}</span>
        )}
        {size !== 'icon' && children && (
          <span className="inline-flex items-center justify-center gap-1.5">{children}</span>
        )}
        {size === 'icon' && !loading && children}
        {!loading && rightIcon && <span className="shrink-0 inline-flex">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
