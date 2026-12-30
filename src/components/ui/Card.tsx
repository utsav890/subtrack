import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'outlined' | 'elevated';
  interactive?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  variant = 'default',
  interactive = false,
}) => {
  const baseClasses = 'rounded-xl bg-surface-container-lowest transition-[box-shadow,border-color,background-color] duration-200 ease-out';
  const variantClasses = {
    default: 'border border-outline-variant shadow-card',
    outlined: 'border-2 border-outline-variant shadow-card',
    elevated: 'shadow-popover border-none',
  };

  return (
    <div
      className={`${baseClasses} ${variantClasses[variant]} ${className} ${
        interactive ? 'hover:border-accent/70 hover:shadow-card-hover hover:bg-surface-container-low' : ''
      }`}
    >
      {children}
    </div>
  );
};

export const CardHeader: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`px-gutter-lg py-gutter-md border-b border-outline-variant ${className}`}>
    {children}
  </div>
);

export const CardContent: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`px-gutter-lg py-gutter-md ${className}`}>{children}</div>
);

export const CardFooter: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div className={`px-gutter-lg py-gutter-md border-t border-outline-variant bg-surface-container-low/50 ${className}`}>
    {children}
  </div>
);