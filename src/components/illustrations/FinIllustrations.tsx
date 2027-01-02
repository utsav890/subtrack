import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * SubTrack illustration system.
 *
 * Lightweight inline SVG illustrations with rounded shapes, soft shadows and
 * a small depth layer. Every illustration shares one visual language: muted
 * outlines, flat pastel fills and a single soft highlight. The set has no
 * external assets and no emoji.
 */

export type IllustrationKind =
  | 'wallet'
  | 'coins'
  | 'bag'
  | 'coffee'
  | 'car'
  | 'suitcase'
  | 'calendar'
  | 'piggy'
  | 'handshake'
  | 'gift';

export type IllustrationTone = 'mint' | 'peach' | 'sky' | 'lavender' | 'cream' | 'lime';

export const illustrationToneClasses: Record<IllustrationTone, string> = {
  mint: 'bg-mint',
  peach: 'bg-peach',
  sky: 'bg-sky',
  lavender: 'bg-lavender',
  cream: 'bg-cream',
  lime: 'bg-lime-soft',
};

interface IllustrationProps {
  kind: IllustrationKind;
  className?: string;
  /** Gentle floating motion. Off with prefers-reduced-motion. */
  animated?: boolean;
  title?: string;
}

function WalletArt() {
  return (
    <>
      <ellipse cx="52" cy="88" rx="34" ry="6" fill="#1F3A2E" opacity="0.12" />
      <rect x="14" y="28" width="76" height="54" rx="14" fill="#2F6B52" />
      <rect x="14" y="28" width="76" height="16" rx="8" fill="#3F8A6B" />
      <rect x="20" y="44" width="64" height="32" rx="10" fill="#2A5D47" />
      <circle cx="74" cy="60" r="9" fill="#C9F36A" />
      <circle cx="74" cy="60" r="4" fill="#1F3A2E" />
      <path d="M28 24h34a10 10 0 0 1 10 10H28z" fill="#4E9B7A" opacity="0.7" />
      <rect x="24" y="34" width="18" height="4" rx="2" fill="#FFFFFF" opacity="0.35" />
    </>
  );
}

function CoinsArt() {
  return (
    <>
      <ellipse cx="52" cy="88" rx="32" ry="6" fill="#1F3A2E" opacity="0.12" />
      <ellipse cx="40" cy="76" rx="22" ry="9" fill="#E9A23B" />
      <ellipse cx="40" cy="72" rx="22" ry="9" fill="#FFD27A" />
      <ellipse cx="40" cy="72" rx="15" ry="5.5" fill="#F5B64D" />
      <ellipse cx="66" cy="62" rx="22" ry="9" fill="#E9A23B" />
      <ellipse cx="66" cy="58" rx="22" ry="9" fill="#FFE3A3" />
      <ellipse cx="66" cy="58" rx="15" ry="5.5" fill="#FFD27A" />
      <ellipse cx="54" cy="42" rx="20" ry="8.5" fill="#E6B45C" />
      <ellipse cx="54" cy="38" rx="20" ry="8.5" fill="#FFF1C9" />
      <path d="M49 35.5h10M49 39h10M54 33v10" stroke="#C98A2E" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="80" y="28" width="7" height="7" rx="2" fill="#C9F36A" transform="rotate(18 83 31)" />
    </>
  );
}

function BagArt() {
  return (
    <>
      <ellipse cx="52" cy="90" rx="30" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <path d="M36 36c0-10 7-16 16-16s16 6 16 16" fill="none" stroke="#E07A4F" strokeWidth="5" strokeLinecap="round" />
      <path d="M22 36h60l6 44a10 10 0 0 1-10 11H26a10 10 0 0 1-10-11z" fill="#F3A377" />
      <path d="M28 42h48l4.5 36a5 5 0 0 1-5 5.5H28.5a5 5 0 0 1-5-5.5z" fill="#FFD3BC" />
      <rect x="44" y="56" width="16" height="16" rx="5" fill="#E07A4F" />
      <circle cx="32" cy="50" r="2.4" fill="#FFFFFF" opacity="0.65" />
    </>
  );
}

function CoffeeArt() {
  return (
    <>
      <ellipse cx="52" cy="90" rx="30" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <path d="M28 44h44v22a16 16 0 0 1-16 16h-12a16 16 0 0 1-16-16z" fill="#FFFFFF" />
      <path d="M28 44h44v10H28z" fill="#E07A4F" opacity="0.9" />
      <path d="M72 50h6a8 8 0 0 1 0 16h-7" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
      <path d="M40 34c-3-4 3-6 0-10M52 34c-3-4 3-6 0-10M64 34c-3-4 3-6 0-10" fill="none" stroke="#F3A377" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="50" cy="82" rx="20" ry="4" fill="#F6E7DA" />
    </>
  );
}

function CarArt() {
  return (
    <>
      <ellipse cx="52" cy="86" rx="36" ry="6" fill="#1F3A2E" opacity="0.12" />
      <path d="M16 62c0-5 3-8 8-9l8-14c2-4 6-6 10-6h20c4 0 8 2 10 6l8 14c5 1 8 4 8 9v10a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4z" fill="#5C93C9" />
      <path d="M32 40h16v14H25z" fill="#DCEBFA" />
      <path d="M54 40h12l7 14H54z" fill="#DCEBFA" />
      <circle cx="32" cy="76" r="9" fill="#2C3E55" />
      <circle cx="32" cy="76" r="4" fill="#C4DDF7" />
      <circle cx="72" cy="76" r="9" fill="#2C3E55" />
      <circle cx="72" cy="76" r="4" fill="#C4DDF7" />
      <rect x="22" y="58" width="10" height="5" rx="2.5" fill="#FFE3A3" />
      <rect x="74" y="58" width="10" height="5" rx="2.5" fill="#FF9B8A" />
    </>
  );
}

function SuitcaseArt() {
  return (
    <>
      <ellipse cx="52" cy="90" rx="34" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <path d="M40 32V24a6 6 0 0 1 6-6h12a6 6 0 0 1 6 6v8" fill="none" stroke="#3E7A5E" strokeWidth="5" strokeLinecap="round" />
      <rect x="16" y="30" width="72" height="50" rx="12" fill="#4E9B7A" />
      <rect x="16" y="30" width="72" height="14" rx="7" fill="#6FB897" />
      <rect x="34" y="30" width="6" height="50" fill="#3E7A5E" opacity="0.55" />
      <rect x="64" y="30" width="6" height="50" fill="#3E7A5E" opacity="0.55" />
      <rect x="44" y="48" width="16" height="12" rx="4" fill="#C9F36A" />
      <circle cx="80" cy="26" r="4" fill="#FFD27A" />
    </>
  );
}

function CalendarArt() {
  return (
    <>
      <ellipse cx="52" cy="90" rx="32" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <rect x="16" y="24" width="72" height="60" rx="14" fill="#FFFFFF" />
      <rect x="16" y="24" width="72" height="22" rx="12" fill="#8B76D6" />
      <rect x="30" y="16" width="6" height="16" rx="3" fill="#5E49A8" />
      <rect x="68" y="16" width="6" height="16" rx="3" fill="#5E49A8" />
      <circle cx="34" cy="58" r="4" fill="#D8CEFF" />
      <circle cx="52" cy="58" r="4" fill="#D8CEFF" />
      <circle cx="70" cy="58" r="4" fill="#D8CEFF" />
      <circle cx="34" cy="72" r="4" fill="#E7E1FA" />
      <circle cx="52" cy="72" r="4" fill="#C9F36A" />
      <rect x="44" y="60" width="16" height="16" rx="6" fill="none" stroke="#8B76D6" strokeWidth="2" opacity="0.55" />
    </>
  );
}

function PiggyArt() {
  return (
    <>
      <ellipse cx="52" cy="88" rx="34" ry="6" fill="#1F3A2E" opacity="0.12" />
      <path d="M22 60c0-15 13-26 30-26 16 0 28 9 30 22l8 2c3 1 4 3 4 6v6c0 3-2 5-5 5h-7c-5 8-14 13-25 13H40c-10 0-18-6-18-16z" fill="#F3A377" />
      <path d="M22 52c4-9 13-16 24-18-9 4-16 10-19 18z" fill="#FFD3BC" opacity="0.8" />
      <rect x="38" y="34" width="20" height="6" rx="3" fill="#D96F45" />
      <path d="M28 46l-8-4v10z" fill="#D96F45" />
      <circle cx="74" cy="54" r="3.4" fill="#5A2A14" />
      <path d="M50 42h12" stroke="#D96F45" strokeWidth="4" strokeLinecap="round" />
      <rect x="44" y="66" width="16" height="16" rx="6" fill="#FFE3D3" />
      <path d="M49 74h6M52 71v6" stroke="#D96F45" strokeWidth="2.2" strokeLinecap="round" />
    </>
  );
}

function HandshakeArt() {
  return (
    <>
      <ellipse cx="52" cy="88" rx="36" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <path d="M14 56l16-14 20 8 8 10-10 12-14-4-8 8z" fill="#2F6B52" />
      <path d="M90 56L74 42l-20 8-8 10 10 12 14-4 8 8z" fill="#4E9B7A" />
      <path d="M38 54l14 12 14-12" fill="none" stroke="#C9F36A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="52" cy="34" r="6" fill="#FFD27A" />
      <rect x="24" y="66" width="10" height="5" rx="2.5" fill="#C9F36A" opacity="0.8" />
    </>
  );
}

function GiftArt() {
  return (
    <>
      <ellipse cx="52" cy="90" rx="32" ry="5.5" fill="#1F3A2E" opacity="0.12" />
      <rect x="20" y="46" width="64" height="38" rx="10" fill="#6FA8D6" />
      <rect x="16" y="38" width="72" height="16" rx="8" fill="#8CBFE9" />
      <rect x="46" y="38" width="12" height="46" fill="#FFD27A" />
      <path d="M52 38c-10 0-16-4-16-10 0-5 8-6 11-2 3 3 5 8 5 12z" fill="#FFD27A" />
      <path d="M52 38c10 0 16-4 16-10 0-5-8-6-11-2-3 3-5 8-5 12z" fill="#FFE3A3" />
      <rect x="28" y="58" width="12" height="4" rx="2" fill="#FFFFFF" opacity="0.4" />
    </>
  );
}

const ART: Record<IllustrationKind, () => React.ReactElement> = {
  wallet: WalletArt,
  coins: CoinsArt,
  bag: BagArt,
  coffee: CoffeeArt,
  car: CarArt,
  suitcase: SuitcaseArt,
  calendar: CalendarArt,
  piggy: PiggyArt,
  handshake: HandshakeArt,
  gift: GiftArt,
};

const HERO_CLAY_ART: Partial<Record<IllustrationKind, string>> = {
  wallet: '/illustrations/wallet-hero.webp',
  coins: '/illustrations/coins-hero.webp',
  piggy: '/illustrations/piggy-hero.webp',
  suitcase: '/illustrations/suitcase-hero.webp',
  calendar: '/illustrations/calendar-hero.webp',
};

export const FinIllustration: React.FC<IllustrationProps> = ({
  kind,
  className = '',
  animated = false,
  title,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [imgFailed, setImgFailed] = useState(false);
  const Art = ART[kind] || ART.wallet;
  const shouldAnimate = animated && !prefersReducedMotion;
  const claySrc = animated && !imgFailed ? HERO_CLAY_ART[kind] : undefined;

  return (
    <motion.span
      className={`inline-flex items-center justify-center shrink-0 ${claySrc ? 'rounded-2xl overflow-hidden shadow-card ring-1 ring-black/[0.06] dark:ring-white/[0.10]' : ''} ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      initial={false}
      animate={
        shouldAnimate
          ? { y: [0, -5, 0], rotate: [0, -2, 1.5, 0], scale: [1, 1.025, 1] }
          : { y: 0, rotate: 0, scale: 1 }
      }
      transition={
        shouldAnimate
          ? { duration: 4.6, repeat: Infinity, ease: 'easeInOut' }
          : { duration: 0 }
      }
    >
      {claySrc ? (
        <img
          src={claySrc}
          alt={title || ''}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover select-none"
          loading="eager"
          decoding="async"
        />
      ) : (
        <svg viewBox="0 0 104 96" className="h-full w-full" fill="none" xmlns="http://www.w3.org/2000/svg">
          <Art />
        </svg>
      )}
    </motion.span>
  );
};

/** Category to illustration and tone map used across lists and detail pages. */
export const CATEGORY_ART: Record<string, { kind: IllustrationKind; tone: IllustrationTone }> = {
  food: { kind: 'coffee', tone: 'peach' },
  shopping: { kind: 'bag', tone: 'peach' },
  transport: { kind: 'car', tone: 'sky' },
  entertainment: { kind: 'gift', tone: 'lavender' },
  bills: { kind: 'calendar', tone: 'lavender' },
  utilities: { kind: 'calendar', tone: 'lavender' },
  education: { kind: 'calendar', tone: 'sky' },
  travel: { kind: 'suitcase', tone: 'mint' },
  health: { kind: 'gift', tone: 'mint' },
  other: { kind: 'coins', tone: 'cream' },
};

export function categoryArt(category?: string | null) {
  const key = String(category || 'other').toLowerCase();
  return CATEGORY_ART[key] || CATEGORY_ART.other;
}

export default FinIllustration;
