import React from 'react';
import { getInitials } from '../../utils/format';

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeMap = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  size = 'md',
  className = '',
}) => {
  return (
    <div
      aria-label={name}
      className={[
        'rounded-full inline-flex items-center justify-center font-medium shrink-0 select-none border',
        sizeMap[size],
        'bg-surface-container-high text-on-surface border-outline-variant',
        className,
      ].join(' ')}
    >
      {getInitials(name)}
    </div>
  );
};