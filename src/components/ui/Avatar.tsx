import React from 'react';
import { getInitials } from '../../utils/format';

export interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'accent';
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
  tone = 'default',
  className = '',
}) => {
  return (
    <div
      aria-label={name}
      className={[
        'rounded-full inline-flex items-center justify-center font-medium shrink-0 select-none border',
        sizeMap[size],
        tone === 'accent'
          ? 'bg-[#E6F1E9] text-[#253D32] border-[#C8E2D0]'
          : 'bg-[#F6F7F5] text-[#202522] border-[#E8EBE7]',
        className,
      ].join(' ')}
    >
      {getInitials(name)}
    </div>
  );
};
