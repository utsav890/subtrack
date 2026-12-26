import { motion, type Variants } from 'framer-motion';

/** Shared motion variants used across SubTrack pages. */

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
};

export const listItemVariants: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
};

export const hoverCardVariants: Variants = {
  rest: { y: 0 },
  hover: { y: -4 },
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
export const StaggerGroup: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <motion.div
    variants={{
      initial: {},
      animate: {
        transition: { staggerChildren: 0.06, delayChildren: 0.02 },
      },
    }}
    initial="initial"
    animate="animate"
    className={className}
  >
    {children}
  </motion.div>
);

/** A card that lifts slightly on hover and scales on tap. */
export const HoverCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  whileTapScale?: number;
}> = ({ children, className = '', whileTapScale = 0.97 }) => (
  <motion.div
    variants={hoverCardVariants}
    whileHover="hover"
    whileTap={{ scale: whileTapScale }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Page shell: fade + slide up content wrapper keyed by route. */
export const PageWrap: React.FC<{
  pageKey?: string | number;
  className?: string;
  children: React.ReactNode;
}> = ({ pageKey, className = '', children }) => (
  <motion.div
    key={pageKey}
    initial={false}
    variants={pageVariants}
    animate="animate"
    transition={{ duration: 0.18, ease: 'easeOut' }}
    className={className}
  >
    {children}
  </motion.div>
);

