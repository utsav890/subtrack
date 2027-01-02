import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  icon?: React.ReactNode; // Alias for leftIcon
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-on-accent shadow-xs hover:brightness-95 active:brightness-90 border border-transparent focus-visible:ring-2 focus-visible:ring-accent/30',
  secondary:
    'bg-primary text-on-primary shadow-xs hover:bg-secondary active:bg-primary focus-visible:ring-2 focus-visible:ring-primary/20',
  tertiary:
    'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container active:bg-surface-container-low focus-visible:ring-2 focus-visible:ring-primary/20',
  ghost:
    'bg-transparent text-on-surface border border-transparent hover:bg-surface-container active:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-primary/20',
  destructive:
    'bg-danger text-on-danger hover:opacity-90 active:opacity-70 border border-transparent focus-visible:ring-2 focus-visible:ring-danger/30',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 min-h-11 px-gutter-md text-label-lg font-label rounded-xl gap-gutter-sm sm:min-h-0',
  md: 'h-10 min-h-11 px-gutter-lg text-label-lg font-label rounded-xl gap-gutter-sm sm:min-h-0',
  lg: 'h-11 min-h-11 px-gutter-xl text-label-lg font-label rounded-xl gap-gutter-sm',
  icon: 'h-10 w-10 min-h-11 min-w-11 p-0 rounded-xl justify-center sm:min-h-0 sm:min-w-0',
};

const Spinner = ({ className = '' }: { className?: string }) => (
  <svg
    className={`w-4 h-4 animate-spin ${className}`}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
  >
    <path
      d="M4 4v5h5M4 4c0 1.105 0 2.21.113 3.293M4 4c0-1.105 0-2.21.113-3.293M4 20c0 1.105 0 2.21.113 3.293M4 20c0-1.105 0-2.21.113-3.293M20 4v5h-5M20 4c0 1.105 0 2.21-.113 3.293M20 4c0-1.105 0-2.21-.113-3.293M20 20c0 1.105 0 2.21-.113 3.293M20 20c0-1.105 0-2.21-.113-3.293M12 4v16M4 12h16"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      icon,
      children,
      className = '',
      type = 'button',
      ...props
    },
    ref
  ) => {
    const prefersReducedMotion = useReducedMotion();
    const isDisabled = disabled || loading;
    const effectiveLeftIcon = icon || leftIcon;

    return (
      <motion.button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        whileHover={isDisabled || prefersReducedMotion ? undefined : { scale: 1.015 }}
        whileTap={isDisabled || prefersReducedMotion ? undefined : { scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 450, damping: 28 }}
        className={[
          'inline-flex items-center justify-center whitespace-nowrap transition-colors duration-state-change outline-none select-none cursor-pointer',
          'disabled:bg-surface-container-high disabled:text-on-surface-variant disabled:border-outline-variant disabled:opacity-100 disabled:cursor-not-allowed',
          variantClasses[variant],
          sizeClasses[size],
          className,
        ].join(' ')}
        {...(props as any)}
      >
        {loading ? (
          <Spinner className="h-4 w-4" />
        ) : (
          effectiveLeftIcon && <span className="shrink-0 inline-flex">{effectiveLeftIcon}</span>
        )}
        {size !== 'icon' && children && (
          <span className="inline-flex items-center justify-center gap-1.5">{children}</span>
        )}
        {size === 'icon' && !loading && children}
        {!loading && rightIcon && <span className="shrink-0 inline-flex">{rightIcon}</span>}
      </motion.button>
    );
  }
);

Button.displayName = 'Button';