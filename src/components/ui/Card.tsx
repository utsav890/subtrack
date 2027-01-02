import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { hoverCardVariants } from './Motion';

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
  const prefersReducedMotion = useReducedMotion();
  const baseClasses = 'rounded-2xl bg-surface-container-lowest transition-[box-shadow,border-color,background-color] duration-200 ease-out';
  const variantClasses = {
    default: 'border border-outline-variant shadow-card',
    outlined: 'border-2 border-outline-variant shadow-card',
    elevated: 'shadow-popover border-none',
  };
  const cardClass = `${baseClasses} ${variantClasses[variant]} ${className} ${
    interactive ? 'hover:border-accent/70 hover:shadow-card-hover hover:bg-surface-container-low' : ''
  }`;

  if (!interactive) return <div className={cardClass}>{children}</div>;

  return (
    <motion.div
      variants={hoverCardVariants}
      initial="rest"
      whileHover={prefersReducedMotion ? undefined : 'hover'}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.988 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      className={cardClass}
    >
      {children}
    </motion.div>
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