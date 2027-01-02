import { useEffect, useRef } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Variants } from 'framer-motion';
import { formatCurrency } from '../../utils/format';

/** Shared motion variants used across SubTrack pages. */

/** Soft decelerating curve used for page and card openings. */
const pageEase = [0.22, 1, 0.36, 1] as const;

/**
 * Animated currency value. Counts from the previous value to the new value
 * once when the value changes. With reduced motion the final value shows at
 * once and no animation runs.
 */
export const AnimatedCurrency: React.FC<{
  value: number;
  className?: string;
  showPlusSign?: boolean;
  duration?: number;
}> = ({ value, className = '', showPlusSign = false, duration = 0.7 }) => {
  const prefersReducedMotion = useReducedMotion();
  const safeValue = Number.isFinite(value) ? value : 0;
  const format = (amount: number) =>
    `${showPlusSign && amount > 0 ? '+' : ''}${formatCurrency(Math.round(amount * 100) / 100)}`;
  const motionValue = useMotionValue(safeValue);
  const text = useTransform(motionValue, (latest) => format(latest));
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (prefersReducedMotion) {
      motionValue.set(safeValue);
      return;
    }
    const controls = animate(motionValue, safeValue, {
      duration: hasAnimated.current ? 0.4 : duration,
      ease: [0.22, 1, 0.36, 1],
    });
    hasAnimated.current = true;
    return () => controls.stop();
  }, [safeValue, prefersReducedMotion, motionValue, duration]);

  // Reduced motion or the first render: show the final value immediately.
  if (prefersReducedMotion) {
    return <span className={className}>{format(safeValue)}</span>;
  }

  return <motion.span className={className}>{text}</motion.span>;
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 14, scale: 0.988 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.32, ease: pageEase },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.992,
    transition: { duration: 0.16, ease: 'easeIn' },
  },
};

export const memberPageVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.992 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.28, ease: pageEase },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
};

export const listItemVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
};

export const memberListItemVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.16, ease: 'easeOut' },
  },
};

export const hoverCardVariants: Variants = {
  rest: { y: 0 },
  hover: { y: -2, transition: { duration: 0.14, ease: 'easeOut' } },
};

export const fadeInVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
};

/**
 * Staggered container for lists. Direct motion children animate in sequence.
 * Usage: <StaggerGroup><motion.div variants={listItemVariants} ... />...</StaggerGroup>
 */
export const StaggerGroup: React.FC<{
  children: React.ReactNode;
  className?: string;
  respectReducedMotion?: boolean;
}> = ({
  children,
  className = '',
  respectReducedMotion = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const shouldReduceMotion = respectReducedMotion && prefersReducedMotion;

  return (
    <motion.div
      variants={{
        initial: {},
        animate: {
          transition: shouldReduceMotion
            ? {}
            : { staggerChildren: 0.06, delayChildren: 0.02 },
        },
      }}
      initial={shouldReduceMotion ? false : 'initial'}
      animate="animate"
      className={className}
    >
      {children}
    </motion.div>
  );
};

/** A card that lifts slightly on hover and scales on tap. */
export const HoverCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  whileTapScale?: number;
}> = ({ children, className = '', whileTapScale = 0.99 }) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      variants={hoverCardVariants}
      whileHover={prefersReducedMotion ? undefined : 'hover'}
      whileTap={
        prefersReducedMotion
          ? undefined
          : { scale: whileTapScale, transition: { duration: 0.12, ease: 'easeOut' } }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};

/** Page shell: fade + slide up content wrapper keyed by route. */
export const PageWrap: React.FC<{
  pageKey?: string | number;
  className?: string;
  children: React.ReactNode;
}> = ({ pageKey, className = '', children }) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      key={pageKey}
      initial={false}
      variants={prefersReducedMotion ? undefined : pageVariants}
      animate="animate"
      transition={
        prefersReducedMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
};
