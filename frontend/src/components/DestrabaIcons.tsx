import type { ComfortTier, LearningTrack } from '../types/content';

interface IllustrationProps {
  className?: string;
  active?: boolean;
}

/**
 * Editorial acoustic wave monogram for Destraba header & badges.
 */
export function DestrabaLogoMark({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="13" width="3.5" height="10" rx="1.75" fill="currentColor" opacity="0.72" />
      <rect x="10.5" y="7" width="3.5" height="18" rx="1.75" fill="currentColor" />
      <rect x="17" y="10" width="3.5" height="14" rx="1.75" fill="currentColor" opacity="0.9" />
      <path
        d="M23.5 11.5C26.2 13.4 26.2 18.6 23.5 20.5"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M26.5 8.5C30.2 11.8 30.2 20.2 26.5 23.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}

/**
 * Custom animated duotone SVG illustrations for the 3 learning tracks.
 * Calm at rest; animate smoothly on parent `.group:hover`, `.group:active`, or `active={true}`.
 */
export function TrackIllustration({
  track,
  className = 'h-11 w-11',
  active = false,
}: IllustrationProps & { track: LearningTrack }) {
  const activeCls = active ? 'icon-is-active' : '';

  if (track === 'foundations') {
    // Warm amber/terracotta morning sun & coffee aura
    return (
      <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="44"
          height="44"
          rx="14"
          className="fill-amber-500/15 stroke-amber-500/30 light:fill-amber-100 light:stroke-amber-300"
          strokeWidth="1.5"
        />
        <g className="svg-sun-rays">
          <path
            d="M24 8.5V12M24 36V39.5M8.5 24H12M36 24H39.5M13.1 13.1L15.6 15.6M32.4 32.4L34.9 34.9M34.9 13.1L32.4 15.6M15.6 32.4L13.1 34.9"
            className="stroke-amber-400 light:stroke-amber-600"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
        <circle cx="24" cy="24" r="7.5" className="fill-amber-400 light:fill-amber-500" />
        <circle cx="21.5" cy="21.5" r="2.2" className="fill-amber-100/80" />
      </svg>
    );
  }

  if (track === 'everyday') {
    // Sky/turquoise travel plane gliding on a dotted flight arc
    return (
      <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="44"
          height="44"
          rx="14"
          className="fill-sky-500/15 stroke-sky-500/30 light:fill-sky-100 light:stroke-sky-300"
          strokeWidth="1.5"
        />
        <path
          d="M10 34C15.5 28.5 21.5 27.5 27 25.5"
          className="stroke-teal-400/75 light:stroke-teal-600/75"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="3 4"
        />
        <g className="svg-plane">
          <path
            d="M35.5 13.5L13.5 21.5L22.2 25.2L25.8 34L35.5 13.5Z"
            className="fill-sky-400 light:fill-sky-600"
            strokeLinejoin="round"
          />
          <path
            d="M22.2 25.2L35.5 13.5"
            className="stroke-sky-100 light:stroke-sky-50"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  // tech_remote: Studio headset + live acoustic wave in emerald/indigo
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="14"
        className="fill-emerald-500/15 stroke-emerald-500/30 light:fill-emerald-100 light:stroke-emerald-300"
        strokeWidth="1.5"
      />
      <rect
        x="11"
        y="15"
        width="26"
        height="17"
        rx="3.5"
        className="fill-indigo-500/20 stroke-emerald-400 light:fill-indigo-100 light:stroke-emerald-700"
        strokeWidth="1.8"
      />
      <path
        d="M8.5 35.5H39.5"
        className="stroke-emerald-400/80 light:stroke-emerald-700"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <g className="svg-signal">
        <rect x="17.5" y="21.5" width="2.4" height="5" rx="1.2" className="fill-emerald-300 light:fill-emerald-700" />
        <rect x="22.8" y="18.5" width="2.4" height="10" rx="1.2" className="fill-emerald-400 light:fill-emerald-600" />
        <rect x="28.1" y="20.5" width="2.4" height="7" rx="1.2" className="fill-indigo-300 light:fill-indigo-600" />
      </g>
    </svg>
  );
}

/**
 * Custom animated duotone SVG illustrations for the 3 support ladder tiers.
 */
export function TierIllustration({
  tier,
  className = 'h-10 w-10',
  active = false,
}: IllustrationProps & { tier: ComfortTier }) {
  const activeCls = active ? 'icon-is-active' : '';

  if (tier === 'guided') {
    // Tender unfolding sprout
    return (
      <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="44"
          height="44"
          rx="14"
          className="fill-emerald-500/15 stroke-emerald-500/30 light:fill-emerald-100 light:stroke-emerald-300"
          strokeWidth="1.5"
        />
        <path
          d="M15 36.5H33"
          className="stroke-emerald-500/50 light:stroke-emerald-600/50"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <g className="svg-sprout">
          <path
            d="M24 35V22"
            className="stroke-emerald-400 light:stroke-emerald-700"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M24 23C24 16.5 29.5 13 34.5 14C34.5 19.5 30.5 24 24 23Z"
            className="fill-emerald-400 light:fill-emerald-600"
          />
          <path
            d="M24 26C24 20.5 19.2 17.5 14.5 18.5C14.8 23.2 18.5 26.8 24 26Z"
            className="fill-teal-300 light:fill-teal-600"
          />
        </g>
      </svg>
    );
  }

  if (tier === 'assisted') {
    // Studio headphones with acoustic ripples
    return (
      <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
        <rect
          x="2"
          y="2"
          width="44"
          height="44"
          rx="14"
          className="fill-amber-500/15 stroke-amber-500/30 light:fill-amber-100 light:stroke-amber-300"
          strokeWidth="1.5"
        />
        <path
          d="M13.5 26V23C13.5 17.2 18.2 12.5 24 12.5C29.8 12.5 34.5 17.2 34.5 23V26"
          className="stroke-amber-400 light:stroke-amber-700"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect x="11.5" y="24" width="5" height="10" rx="2.5" className="fill-amber-400 light:fill-amber-600" />
        <rect x="31.5" y="24" width="5" height="10" rx="2.5" className="fill-amber-400 light:fill-amber-600" />
        <g className="svg-headphones-arc">
          <path
            d="M21 25.5C22.8 24 25.2 24 27 25.5"
            className="stroke-amber-300 light:stroke-amber-700"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M19.5 29.5C22.2 27.5 25.8 27.5 28.5 29.5"
            className="stroke-amber-300/70 light:stroke-amber-600/80"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  // pro: Minimalist ascending rocket
  return (
    <svg viewBox="0 0 48 48" fill="none" className={`${className} ${activeCls}`} aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="14"
        className="fill-indigo-500/15 stroke-indigo-500/30 light:fill-indigo-100 light:stroke-indigo-300"
        strokeWidth="1.5"
      />
      <g className="svg-rocket">
        <path
          d="M33.5 14.5C27 14.5 21.5 18 18.5 23.5L24.5 29.5C30 26.5 33.5 21 33.5 14.5Z"
          className="fill-indigo-400 light:fill-indigo-600"
        />
        <circle cx="27" cy="21" r="2.2" className="fill-indigo-100" />
        <path
          d="M18.5 23.5L13.5 24.5L16.5 27.5M24.5 29.5L23.5 34.5L20.5 31.5"
          className="stroke-indigo-300 light:stroke-indigo-700"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.5 32.5L12 36"
          className="stroke-amber-400 light:stroke-amber-600"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

const CONFETTI_SPECS = [
  { tx: '-92px', ty: '-44px', rot: '-140deg', color: '#10b981', delay: '0ms' },
  { tx: '-64px', ty: '-68px', rot: '110deg', color: '#f59e0b', delay: '30ms' },
  { tx: '-36px', ty: '-82px', rot: '-85deg', color: '#38bdf8', delay: '10ms' },
  { tx: '-8px', ty: '-88px', rot: '160deg', color: '#fb7185', delay: '45ms' },
  { tx: '24px', ty: '-84px', rot: '-120deg', color: '#34d399', delay: '20ms' },
  { tx: '58px', ty: '-72px', rot: '95deg', color: '#fbbf24', delay: '35ms' },
  { tx: '88px', ty: '-48px', rot: '150deg', color: '#818cf8', delay: '15ms' },
  { tx: '-104px', ty: '8px', rot: '-190deg', color: '#fbbf24', delay: '40ms' },
  { tx: '104px', ty: '10px', rot: '190deg', color: '#10b981', delay: '25ms' },
  { tx: '-72px', ty: '42px', rot: '130deg', color: '#38bdf8', delay: '50ms' },
  { tx: '72px', ty: '46px', rot: '-130deg', color: '#fb7185', delay: '55ms' },
  { tx: '-26px', ty: '52px', rot: '80deg', color: '#a78bfa', delay: '60ms' },
  { tx: '28px', ty: '54px', rot: '-90deg', color: '#34d399', delay: '40ms' },
  { tx: '0px', ty: '62px', rot: '170deg', color: '#f59e0b', delay: '30ms' },
];

/**
 * Ultra-lightweight pure CSS/SVG confetti burst (0 external deps, honors prefers-reduced-motion).
 */
export function ConfettiBurst() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-12 flex justify-center overflow-visible"
      aria-hidden="true"
    >
      <div className="relative h-0 w-0">
        {CONFETTI_SPECS.map((c, idx) => (
          <span
            key={idx}
            className="confetti-piece absolute block h-2.5 w-1.5 rounded-full"
            style={
              {
                backgroundColor: c.color,
                animationDelay: c.delay,
                '--tx': c.tx,
                '--ty': c.ty,
                '--rot': c.rot,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
