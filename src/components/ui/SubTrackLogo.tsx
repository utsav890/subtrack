import React, { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export type SubTrackLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface SubTrackLogoProps {
  size?: SubTrackLogoSize;
  animated?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<SubTrackLogoSize, string> = {
  xs: 'h-6 w-6 rounded-lg',
  sm: 'h-8 w-8 rounded-xl',
  md: 'h-11 w-11 rounded-2xl',
  lg: 'h-16 w-16 rounded-2xl',
  xl: 'h-20 w-20 rounded-[22px]',
};

/**
 * Reusable SubTrack geometric brand mark (forest-green squircle with
 * intertwined lime and mint-cream split-track ribbons).
 */
export const SubTrackLogo: React.FC<SubTrackLogoProps> = ({
  size = 'sm',
  animated = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const prefersReducedMotion = Boolean(useReducedMotion());
  const bgId = `st-logo-bg-${uid}`;
  const glowId = `st-logo-glow-${uid}`;
  const limeId = `st-logo-lime-${uid}`;
  const creamId = `st-logo-cream-${uid}`;

  const svg = (
    <svg
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
      className="h-full w-full"
    >
      <defs>
        <radialGradient id={bgId} cx="32%" cy="24%" r="82%">
          <stop offset="0%" stopColor="#1E4D38" />
          <stop offset="55%" stopColor="#133325" />
          <stop offset="100%" stopColor="#0B1F16" />
        </radialGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#C9F36A" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#C9F36A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={limeId} x1="156" y1="154" x2="342" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D9FA84" />
          <stop offset="100%" stopColor="#B8EB4B" />
        </linearGradient>
        <linearGradient id={creamId} x1="170" y1="358" x2="356" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DCEFE2" />
          <stop offset="100%" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>

      <rect width="512" height="512" rx="124" fill={`url(#${bgId})`} />
      <rect
        x="4"
        y="4"
        width="504"
        height="504"
        rx="120"
        stroke="#C9F36A"
        strokeOpacity="0.22"
        strokeWidth="6"
      />
      <circle cx="200" cy="160" r="195" fill={`url(#${glowId})`} />

      <path
        d="M 170 358 H 290 C 334 358 356 334 356 307 C 356 280 334 256 290 256 H 244"
        stroke={`url(#${creamId})`}
        strokeWidth="48"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <path
        d="M 248 256 H 274"
        stroke="#102C1F"
        strokeWidth="64"
        strokeLinecap="round"
      />

      <path
        d="M 342 154 H 222 C 178 154 156 178 156 205 C 156 232 178 256 222 256 H 268"
        stroke={`url(#${limeId})`}
        strokeWidth="48"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (animated && !prefersReducedMotion) {
    return (
      <motion.div
        whileHover={{ scale: 1.04, rotate: -2 }}
        transition={{ type: 'spring', stiffness: 360, damping: 22 }}
        className={`relative shrink-0 overflow-hidden shadow-card ${SIZE_CLASSES[size]} ${className}`}
      >
        {svg}
      </motion.div>
    );
  }

  return (
    <div
      className={`relative shrink-0 overflow-hidden shadow-xs ${SIZE_CLASSES[size]} ${className}`}
    >
      {svg}
    </div>
  );
};
