import { motion, useReducedMotion, type Variants } from 'framer-motion';

/** Shared motion variants used across SubTrack pages. */

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
};

export const memberPageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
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
