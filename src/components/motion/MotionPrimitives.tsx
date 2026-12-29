import { type Variants } from 'framer-motion';
import { useEffect, useState } from 'react';

/** Shared spring config for subtle, natural motion. */
export const springConfig = { stiffness: 380, damping: 30 };

/** Shared fast ease-out config for quick snappy interactions. */
export const easeOutConfig = { duration: 0.22, ease: [0.22, 1, 0.36, 1] };

/** Fast spring for quick tap interactions. */
export const tapConfig = { stiffness: 500, damping: 30 };

/** Variants for fade + slide up entrance. */
export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0 },
};

/** Variants for fade + slide down entrance. */
export const fadeInDown: Variants = {
  hidden: { opacity: 0, y: -16 },
  visible: { opacity: 1, y: 0 },
};

/** Variants for fade in from right (used for drawers). */
export const slideInRight: Variants = {
  hidden: { x: '-100%', opacity: 0 },
  visible: { x: 0, opacity: 1 },
  exit: { x: '-100%', opacity: 0 },
};

/** Variants for fade in scale (used for modals). */
export const fadeInScale: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
};

/** Variants for toast/slide up from bottom. */
export const slideInUp: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 16 },
};

/** Variants for active pill highlight (shared-element across nav tabs). */
export const activePill: Variants = {
  hidden: { opacity: 0, x: -100 },
  visible: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -100 },
};

/** Stagger container for sequential list entrance. */
export const staggerContainer: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.03,
    },
  },
};

/** Individual item variant for stagger container. */
export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0 },
};

/** Tap scale variant for buttons and interactive cards. */
export const tapScale: Variants = {
  hover: { scale: 1.02 },
  tap: { scale: 0.98 },
};

/** Hover lift variant for cards. */
export const hoverLift: Variants = {
  rest: { y: 0 },
  hover: { y: -2 },
};

/** Animated counter that counts up from 0 to target value on mount. */
export const AnimatedCounter: React.FC<{
  value: number;
  className?: string;
  duration?: number;
  prefix?: string;
  suffix?: string;
}> = ({ value, className = '', duration = 1.5, prefix = '', suffix = '' }) => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const start = 0;
    const end = value;
    const startTime = performance.now();

    const animate = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / (duration * 1000), 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      const currentValue = Math.floor(start + (end - start) * easedProgress);
      setDisplayValue(currentValue);

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [value, duration]);

  return (
    <span className={className}>
      {prefix}
      {displayValue.toLocaleString()}
      {suffix}
    </span>
  );
};