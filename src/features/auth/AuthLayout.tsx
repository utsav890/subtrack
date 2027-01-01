import React from 'react';
import { motion, useReducedMotion, type Variants } from 'framer-motion';

const authContainer: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08, delayChildren: 0.04 },
  },
};

const authItem: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
  },
};

const authMark: Variants = {
  hidden: { opacity: 0, scale: 0.6, rotate: -10 },
  visible: {
    opacity: 1,
    scale: 1,
    rotate: 0,
    transition: { type: 'spring', stiffness: 340, damping: 18 },
  },
};

const authCard: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.46, ease: [0.22, 1, 0.36, 1] },
  },
};

export const AuthLayout: React.FC<{
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, subtitle, children, footer }) => {
  const prefersReducedMotion = useReducedMotion();
  const reduce = Boolean(prefersReducedMotion);

  return (
    <div className="relative min-h-screen bg-surface flex flex-col justify-center items-center px-4 py-10 overflow-hidden">
      {/* Soft ambient glow behind the brand mark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-72 w-[28rem] -translate-x-1/2 rounded-full bg-accent/25 blur-3xl"
      />

      <motion.div
        variants={authContainer}
        initial={reduce ? false : 'hidden'}
        animate="visible"
        className="relative w-full max-w-md space-y-6"
      >
        <motion.div variants={authItem} className="flex flex-col items-center text-center">
          <motion.div
            variants={authMark}
            className="relative h-10 w-10 rounded-xl bg-primary text-on-primary flex items-center justify-center text-sm font-semibold font-display mb-3 shadow-card"
          >
            ST
            <span
              aria-hidden="true"
              className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface"
            />
          </motion.div>
          <span className="text-sm font-semibold text-on-surface font-display">SubTrack</span>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Private group expenses, simply split.
          </p>
        </motion.div>

        <motion.div
          variants={authCard}
          className="rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm"
        >
          <div className="mb-5">
            <h1 className="text-xl font-semibold text-on-surface font-display">{title}</h1>
            <p className="text-xs text-on-surface-variant mt-1">{subtitle}</p>
          </div>
          {children}
        </motion.div>

        {footer && (
          <motion.div variants={authItem} className="text-center text-xs text-on-surface-variant">
            {footer}
          </motion.div>
        )}
      </motion.div>
    </div>
  );
};
