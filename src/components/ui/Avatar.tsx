import React, { useEffect, useState } from 'react';
import {
  Sprout,
  Wallet,
  Sparkles,
  Compass,
  Coffee,
  Music,
  Gamepad2,
  Flame,
} from 'lucide-react';
import { getInitials } from '../../utils/format';

export interface AvatarPreset {
  id: string;
  label: string;
  bgClass: string;
  textClass: string;
  imageSrc?: string;
  Icon: React.FC<{ className?: string }>;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'preset:sprout', label: 'Sprout', bgClass: 'bg-[#E6F1E9]', textClass: 'text-[#253D32]', imageSrc: '/avatars/sprout.webp', Icon: Sprout },
  { id: 'preset:wallet', label: 'Wallet', bgClass: 'bg-[#DDF796]', textClass: 'text-[#14291F]', imageSrc: '/avatars/wallet.webp', Icon: Wallet },
  { id: 'preset:sparkles', label: 'Sparkles', bgClass: 'bg-[#253D32]', textClass: 'text-[#C6F352]', imageSrc: '/avatars/sparkles.webp', Icon: Sparkles },
  { id: 'preset:compass', label: 'Compass', bgClass: 'bg-[#E0F2FE]', textClass: 'text-[#075985]', imageSrc: '/avatars/compass.webp', Icon: Compass },
  { id: 'preset:coffee', label: 'Coffee', bgClass: 'bg-[#FEF3C7]', textClass: 'text-[#92400E]', imageSrc: '/avatars/coffee.webp', Icon: Coffee },
  { id: 'preset:music', label: 'Music', bgClass: 'bg-[#FCE7F3]', textClass: 'text-[#9D174D]', imageSrc: '/avatars/music.webp', Icon: Music },
  { id: 'preset:gamepad', label: 'Arcade', bgClass: 'bg-[#EDE9FE]', textClass: 'text-[#5B21B6]', imageSrc: '/avatars/gamepad.webp', Icon: Gamepad2 },
  { id: 'preset:flame', label: 'Flame', bgClass: 'bg-[#FFEDD5]', textClass: 'text-[#9A3412]', Icon: Flame },
];

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeMap = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
};

const iconSizeMap = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
  lg: 'h-5 w-5',
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const preset = src ? AVATAR_PRESETS.find((p) => p.id === src) : undefined;

  if (preset) {
    if (preset.imageSrc && !imgError) {
      return (
        <img
          src={preset.imageSrc}
          alt={name}
          onError={() => setImgError(true)}
          className={[
            'rounded-full object-cover shrink-0 select-none border border-outline-variant/70 shadow-2xs',
            sizeMap[size],
            className,
          ].join(' ')}
        />
      );
    }
    const PresetIcon = preset.Icon;
    return (
      <div
        aria-label={name}
        className={[
          'rounded-full inline-flex items-center justify-center shrink-0 select-none border border-outline-variant/60',
          sizeMap[size],
          preset.bgClass,
          preset.textClass,
          className,
        ].join(' ')}
      >
        <PresetIcon className={iconSizeMap[size]} aria-hidden="true" />
      </div>
    );
  }

  if (src && /^https?:\/\//i.test(src) && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgError(true)}
        className={[
          'rounded-full object-cover shrink-0 select-none border border-outline-variant',
          sizeMap[size],
          className,
        ].join(' ')}
      />
    );
  }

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
