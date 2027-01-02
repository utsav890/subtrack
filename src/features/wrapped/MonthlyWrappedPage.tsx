import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { loadMonthlyWrappedData, type WrappedSummaryData } from './wrappedData';
import {
  AnimatedDonutChart,
  MoneyFlowSvg,
  StaggeredBarChart,
  WrappedCounter,
} from './WrappedPrimitives';
import { WrappedFinale } from './WrappedFinale';

const SCENE_COUNT = 5;
const AUTO_ADVANCE_MS = 6500;

const SCENE_BACKGROUNDS = [
  'from-[#0E1E17] via-[#152E23] to-[#11221B]',
  'from-[#11221B] via-[#183528] to-[#0F2019]',
  'from-[#0D1B15] via-[#163024] to-[#11221B]',
  'from-[#132920] via-[#1B392C] to-[#0F2019]',
  'from-[#0B1712] via-[#132A20] to-[#0D1D16]',
];

export const MonthlyWrappedPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const prefersReduced = useReducedMotion();

  const [data, setData] = useState<WrappedSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const [skipAnimations, setSkipAnimations] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [hoveredCategoryIndex, setHoveredCategoryIndex] = useState<number | null>(null);

  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadMonthlyWrappedData(user?.name || 'You')
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.name]);

  const goNext = useCallback(() => {
    setDirection(1);
    setSceneIndex((prev) => Math.min(SCENE_COUNT - 1, prev + 1));
  }, []);

  const goPrev = useCallback(() => {
    setDirection(-1);
    setSceneIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleReplay = useCallback(() => {
    setDirection(-1);
    setSceneIndex(0);
    setPaused(false);
    setSkipAnimations(false);
    setReplayKey((k) => k + 1);
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const onInteractiveElement =
        e.target instanceof Element &&
        Boolean(e.target.closest('button, a, input, textarea, select, [contenteditable="true"]'));
      if (e.key === 'ArrowRight' && !onInteractiveElement) {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' && !onInteractiveElement) {
        e.preventDefault();
        goPrev();
      } else if (
        (e.key === ' ' || e.code === 'Space') &&
        !onInteractiveElement
      ) {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'Escape') {
        navigate('/member/home');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, navigate]);

  // Optional auto-advance timer (paused on last scene, when paused, or reduced motion)
  useEffect(() => {
    if (paused || prefersReduced || loading || sceneIndex >= SCENE_COUNT - 1) return;
    const timer = window.setTimeout(() => {
      goNext();
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [paused, prefersReduced, loading, sceneIndex, goNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) goNext();
    else goPrev();
  };

  const instant = Boolean(prefersReduced || skipAnimations);

  const slideVariants = {
    enter: (dir: number) =>
      instant
        ? { opacity: 1, x: 0 }
        : { opacity: 0, x: dir > 0 ? 48 : -48 },
    center: { opacity: 1, x: 0 },
    exit: (dir: number) =>
      instant
        ? { opacity: 1, x: 0 }
        : { opacity: 0, x: dir > 0 ? -48 : 48 },
  };

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[#0F2019] text-white flex flex-col items-center justify-center p-6">
        <div className="w-10 h-10 rounded-xl bg-[#C6F352] text-[#11221B] flex items-center justify-center font-bold animate-pulse">
          ST
        </div>
        <p className="mt-4 text-sm text-emerald-100/80">Preparing your Monthly Wrapped...</p>
      </div>
    );
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`relative min-h-dvh h-dvh bg-gradient-to-br ${SCENE_BACKGROUNDS[sceneIndex]} text-white flex flex-col transition-colors duration-500 select-none overflow-hidden [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[#C6F352] motion-reduce:transition-none`}
    >
      {/* Subtle live ambient glows */}
      {!instant && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <motion.div
            className="absolute -top-24 -left-20 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_center,rgba(198,243,82,0.12),transparent_68%)] blur-3xl"
            animate={{ x: [0, 32, 0], y: [0, 18, 0], opacity: [0.45, 0.75, 0.45] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.div
            className="absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-[radial-gradient(circle_at_center,rgba(78,203,144,0.11),transparent_70%)] blur-3xl"
            animate={{ x: [0, -28, 0], y: [0, -20, 0], opacity: [0.4, 0.7, 0.4] }}
            transition={{ duration: 13, repeat: Infinity, ease: 'easeInOut' }}
          />
        </div>
      )}
      {/* Top Progress + Controls */}
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-[calc(1.25rem+env(safe-area-inset-top))] space-y-3 shrink-0">
        <div
          className="grid grid-cols-5 gap-1.5"
          role="group"
          aria-label="Wrapped story progress"
        >
          {Array.from({ length: SCENE_COUNT }).map((_, idx) => {
            const active = idx === sceneIndex;
            const passed = idx < sceneIndex;
            return (
              <button
                key={idx}
                type="button"
                aria-current={active ? 'step' : undefined}
                aria-label={`Scene ${idx + 1} of ${SCENE_COUNT}`}
                onClick={() => {
                  setDirection(idx >= sceneIndex ? 1 : -1);
                  setSceneIndex(idx);
                }}
                className="h-1.5 rounded-full bg-white/15 overflow-hidden cursor-pointer"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    passed || active ? 'bg-[#C6F352] w-full' : 'w-0'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold tracking-tight text-white">SubTrack Wrapped</span>
            <span className="text-emerald-200/70">· {data.monthLabel}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSkipAnimations((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 border text-xs transition-colors cursor-pointer ${
                skipAnimations
                  ? 'border-[#C6F352] bg-[#C6F352]/15 text-[#C6F352]'
                  : 'border-white/15 bg-white/5 text-emerald-100 hover:bg-white/10'
              }`}
              aria-pressed={skipAnimations}
              title="Skip scene animations"
            >
              <FastForward className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{skipAnimations ? 'Skipped' : 'Skip anim'}</span>
            </button>

            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 border border-white/15 bg-white/5 text-emerald-100 hover:bg-white/10 cursor-pointer"
              aria-label={paused ? 'Resume auto-advance' : 'Pause auto-advance'}
              title={paused ? 'Resume' : 'Pause'}
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 border border-white/15 bg-white/5 text-emerald-100 hover:bg-white/10 cursor-pointer"
              aria-label="Replay recap"
              title="Replay recap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/member/home')}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 border border-white/15 bg-white/5 text-emerald-100 hover:bg-white/10 cursor-pointer"
              aria-label="Exit Wrapped"
              title="Back to Home"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Story Stage */}
      <main className="flex-1 min-h-0 flex items-center justify-center px-4 sm:px-6 py-4 sm:py-8 overflow-x-hidden overflow-y-auto overscroll-contain">
        <div className="w-full max-w-3xl">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section
              key={`${sceneIndex}-${replayKey}`}
              custom={direction}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={
                instant
                  ? { duration: 0 }
                  : { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
              }
              aria-label={`Wrapped scene ${sceneIndex + 1}`}
            >
              {sceneIndex === 0 && (
                <div className="text-center space-y-4 sm:space-y-5">
                  <motion.div
                    initial={instant ? false : { opacity: 0, scale: 0.88, y: 14 }}
                    animate={
                      instant
                        ? { opacity: 1, scale: 1, y: 0 }
                        : { opacity: 1, scale: 1, y: [0, -6, 0], rotate: [0, -1.5, 1.5, 0] }
                    }
                    transition={
                      instant
                        ? { duration: 0 }
                        : {
                            opacity: { duration: 0.45 },
                            scale: { duration: 0.45 },
                            y: { duration: 4.8, repeat: Infinity, ease: 'easeInOut' },
                            rotate: { duration: 6, repeat: Infinity, ease: 'easeInOut' },
                          }
                    }
                    className="mx-auto h-24 w-24 sm:h-28 sm:w-28 rounded-3xl overflow-hidden border border-[#C6F352]/25 bg-[#0E2219] shadow-[0_20px_50px_-14px_rgba(198,243,82,0.3)]"
                  >
                    <img
                      src="/illustrations/wrapped-hero.webp"
                      alt=""
                      className="h-full w-full object-cover select-none"
                    />
                  </motion.div>
                  <motion.p
                    initial={instant ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={instant ? { duration: 0 } : { delay: 0.08 }}
                    className="text-xs uppercase tracking-[0.2em] text-[#C6F352] font-semibold"
                  >
                    {data.monthLabel} Recap
                  </motion.p>
                  <motion.h1
                    initial={instant ? false : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={instant ? { duration: 0 } : { delay: 0.18 }}
                    className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white"
                  >
                    Your month in shared &amp; personal spend
                  </motion.h1>
                  <motion.div
                    initial={instant ? false : { opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={instant ? { duration: 0 } : { delay: 0.28 }}
                    className="pt-1"
                  >
                    <p className="text-5xl sm:text-7xl font-black text-[#C6F352] tracking-tight tabular-nums">
                      <WrappedCounter value={data.totalSpent} skipAnimation={skipAnimations} />
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm text-emerald-100/90 tabular-nums">
                      <span className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1">
                        {data.expenseCount} {data.expenseCount === 1 ? 'expense' : 'expenses'}
                      </span>
                      <span className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1">
                        Shared <WrappedCounter value={data.sharedSpent} skipAnimation={skipAnimations} />
                      </span>
                      <span className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1">
                        Personal <WrappedCounter value={data.personalSpent} skipAnimation={skipAnimations} />
                      </span>
                    </div>
                  </motion.div>
                </div>
              )}

              {sceneIndex === 1 && (
                <div className="space-y-5">
                  <div className="text-center space-y-1.5">
                    <motion.p
                      initial={instant ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={instant ? { duration: 0 } : { delay: 0.05 }}
                      className="text-xs uppercase tracking-[0.2em] text-[#C6F352] font-semibold"
                    >
                      Spending Mix
                    </motion.p>
                    <motion.h2
                      initial={instant ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={instant ? { duration: 0 } : { delay: 0.12 }}
                      className="text-2xl sm:text-4xl font-bold text-white"
                    >
                      Where your rupees went
                    </motion.h2>
                    {data.categories.length > 0 && (
                      <motion.p
                        initial={instant ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={instant ? { duration: 0 } : { delay: 0.2 }}
                        className="text-xs sm:text-sm text-emerald-100/75"
                      >
                        Top category:{' '}
                        <span className="font-semibold text-[#C6F352]">
                          {data.categories[0].label} ({data.categories[0].percentage}%)
                        </span>
                      </motion.p>
                    )}
                  </div>

                  {data.categories.length === 0 ? (
                    <div className="rounded-3xl border border-white/15 bg-white/5 p-8 text-center text-emerald-100/80">
                      No categorized expenses recorded for this month yet.
                    </div>
                  ) : (
                    <motion.div
                      initial={instant ? false : { opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={instant ? { duration: 0 } : { delay: 0.18, duration: 0.35 }}
                      className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-5 sm:p-7 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)] grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-center"
                    >
                      <AnimatedDonutChart
                        slices={data.categories}
                        totalSpent={data.totalSpent}
                        skipAnimation={skipAnimations}
                        hoveredIndex={hoveredCategoryIndex}
                        onHoverIndex={setHoveredCategoryIndex}
                      />
                      <StaggeredBarChart
                        slices={data.categories}
                        skipAnimation={skipAnimations}
                        hoveredIndex={hoveredCategoryIndex}
                        onHoverIndex={setHoveredCategoryIndex}
                      />
                    </motion.div>
                  )}
                </div>
              )}

              {sceneIndex === 2 && (
                <div className="space-y-5">
                  <div className="text-center space-y-1.5">
                    <motion.p
                      initial={instant ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={instant ? { duration: 0 } : { delay: 0.05 }}
                      className="text-xs uppercase tracking-[0.2em] text-[#C6F352] font-semibold"
                    >
                      Money Flow
                    </motion.p>
                    <motion.h2
                      initial={instant ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={instant ? { duration: 0 } : { delay: 0.12 }}
                      className="text-2xl sm:text-4xl font-bold text-white"
                    >
                      Payments &amp; net balances
                    </motion.h2>
                    <motion.p
                      initial={instant ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={instant ? { duration: 0 } : { delay: 0.18 }}
                      className="text-xs sm:text-sm text-emerald-100/75"
                    >
                      Line thickness reflects transfer size. Mutual balances are netted automatically.
                    </motion.p>
                  </div>
                  <motion.div
                    initial={instant ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={instant ? { duration: 0 } : { delay: 0.18, duration: 0.35 }}
                    className="rounded-3xl border border-white/10 bg-white/[0.04] backdrop-blur-sm p-4 sm:p-6 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.45)]"
                  >
                    <MoneyFlowSvg
                      flows={data.flows}
                      skipAnimation={skipAnimations}
                      onFilterInteraction={() => setPaused(true)}
                    />
                  </motion.div>
                </div>
              )}

              {sceneIndex === 3 && (
                <div className="space-y-6 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <motion.div
                      initial={instant ? false : { opacity: 0, scale: 0.9 }}
                      animate={
                        instant
                          ? { opacity: 1, scale: 1 }
                          : { opacity: 1, scale: 1, y: [0, -5, 0] }
                      }
                      transition={
                        instant
                          ? { duration: 0 }
                          : { y: { duration: 4.5, repeat: Infinity, ease: 'easeInOut' } }
                      }
                      className="h-20 w-20 rounded-2xl overflow-hidden border border-[#C6F352]/25 bg-[#0E2219] shadow-[0_16px_40px_-12px_rgba(198,243,82,0.26)]"
                    >
                      <img
                        src="/illustrations/wrapped-flow.webp"
                        alt=""
                        className="h-full w-full object-cover select-none"
                      />
                    </motion.div>
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-[#C6F352] font-semibold">
                        Top Highlights
                      </p>
                      <h2 className="text-2xl sm:text-4xl font-bold text-white mt-1">
                        Your leading group &amp; category
                      </h2>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left">
                    <motion.div
                      layout
                      initial={instant ? false : { opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={instant ? undefined : { y: -3 }}
                      transition={instant ? { duration: 0 } : { delay: 0.08 }}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-sm p-5 shadow-lg"
                    >
                      <p className="text-xs uppercase tracking-wider text-emerald-200/80">
                        Top Category
                      </p>
                      <p className="text-xl font-bold text-[#C6F352] mt-2">
                        {data.topCategoryLabel}
                      </p>
                    </motion.div>

                    <motion.div
                      layout
                      initial={instant ? false : { opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={instant ? undefined : { y: -3 }}
                      transition={instant ? { duration: 0 } : { delay: 0.16 }}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-sm p-5 shadow-lg"
                    >
                      <p className="text-xs uppercase tracking-wider text-emerald-200/80">
                        Most Active Group
                      </p>
                      <p className="text-xl font-bold text-white mt-2 truncate">
                        {data.topGroupName}
                      </p>
                    </motion.div>

                    <motion.div
                      layout
                      initial={instant ? false : { opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={instant ? undefined : { y: -3 }}
                      transition={instant ? { duration: 0 } : { delay: 0.24 }}
                      className="rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-sm p-5 shadow-lg"
                    >
                      <p className="text-xs uppercase tracking-wider text-emerald-200/80">
                        Open Net Balance
                      </p>
                      <p className="text-xl font-bold text-white mt-2 tabular-nums">
                        <WrappedCounter
                          value={data.outstandingTotal}
                          skipAnimation={skipAnimations}
                        />
                      </p>
                    </motion.div>
                  </div>
                </div>
              )}

              {sceneIndex === 4 && (
                <WrappedFinale
                  data={data}
                  userName={user?.name || 'You'}
                  skipAnimation={skipAnimations}
                  onReplay={handleReplay}
                />
              )}
            </motion.section>
          </AnimatePresence>
        </div>
      </main>

      {/* Bottom Prev / Next Navigation */}
      <footer className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-2 pb-[env(safe-area-inset-bottom)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={sceneIndex === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-35 disabled:cursor-not-allowed hover:bg-white/15 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Previous
        </button>

        <span className="text-xs text-emerald-200/70 tabular-nums">
          {sceneIndex + 1} / {SCENE_COUNT}
        </span>

        {sceneIndex < SCENE_COUNT - 1 ? (
          <button
            type="button"
            onClick={goNext}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C6F352] text-[#11221B] px-5 py-2.5 text-sm font-semibold hover:bg-[#d2f772] transition-colors cursor-pointer"
          >
            Next
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => navigate('/member/home')}
            className="inline-flex items-center gap-2 rounded-xl bg-white text-[#11221B] px-5 py-2.5 text-sm font-semibold hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            Done
          </button>
        )}
      </footer>
    </div>
  );
};
