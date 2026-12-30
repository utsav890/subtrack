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
  const baseClasses = 'rounded-xl bg-surface-container-lowest transition-shadow duration-state-change';
  const variantClasses = {
    default: 'border border-outline-variant',
    outlined: 'border-2 border-outline-variant',
    elevated: 'shadow-md border-none',
  };

  return (
    <div
      className={`${baseClasses} ${variantClasses[variant]} ${className} ${
        interactive ? 'hover:border-accent hover:shadow-lg hover:bg-surface-container-low' : ''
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