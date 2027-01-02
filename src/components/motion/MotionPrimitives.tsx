import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Variants } from 'framer-motion';
import { useEffect } from 'react';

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
  visible: { x: 0, opacity: 1, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } },
  exit: { x: '-100%', opacity: 0, transition: { duration: 0.18, ease: 'easeIn' } },
};

/** Variants for fade in scale (used for modals). */
export const fadeInScale: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.16, ease: 'easeIn' } },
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

/** Animated counter that counts from its current value to the latest target. */
export const AnimatedCounter: React.FC<{
  value: number;
  className?: string;
  duration?: number;
  prefix?: string;
  suffix?: string;
}> = ({ value, className = '', duration = 1.5, prefix = '', suffix = '' }) => {
  const prefersReducedMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const motionValue = useMotionValue(prefersReducedMotion ? safeValue : 0);
  const formattedValue = useTransform(motionValue, (latest) => Math.round(latest).toLocaleString());

  useEffect(() => {
    if (prefersReducedMotion) {
      motionValue.set(safeValue);
      return;
    }
    const controls = animate(motionValue, safeValue, {
      duration,
      ease: [0.22, 1, 0.36, 1],
    });
    return () => controls.stop();
  }, [duration, motionValue, prefersReducedMotion, safeValue]);

  if (prefersReducedMotion) {
    return (
      <span className={className}>
        {prefix}
        {Math.round(safeValue).toLocaleString()}
        {suffix}
      </span>
    );
  }

  return (
    <span className={className}>
      {prefix}
      <motion.span>{formattedValue}</motion.span>
      {suffix}
    </span>
  );
};