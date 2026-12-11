import { useId, type ReactNode } from 'react';

/* ==========================================================================
   HandyLink Bespoke SVG Library
   Hand-authored brand artwork — architectural 1.5px linework, pine / copper /
   emerald palette, warm tailored backdrops. Zero external icon dependencies.
   ========================================================================== */

export type BrandCategory = 'cleaning' | 'plumbing' | 'electrical' | 'tutoring';

const PINE = '#0F241D';
const PINE_HOVER = '#18382D';
const COPPER = '#C85A32';
const COPPER_DEEP = '#8E3E20';
const GOLD = '#D9A441';
const TRUST = '#0D7A55';
const ALABASTER = '#F7F5F0';
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const SERIF = "'Instrument Serif', Georgia, serif";

/** Stable, CSS-safe unique id for gradient/pattern references. */
function useSvgId(prefix: string): string {
  const raw = useId();
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

/** Scalloped rosette outline (true arcs between lobes) for craft seals. */
function scallopPath(cx: number, cy: number, radius: number, lobes: number, lobeR: number): string {
  const step = (Math.PI * 2) / lobes;
  const start = -Math.PI / 2;
  const pt = (i: number) =>
    `${(cx + radius * Math.cos(start + step * i)).toFixed(2)} ${(cy + radius * Math.sin(start + step * i)).toFixed(2)}`;
  let d = `M${pt(0)}`;
  for (let i = 1; i <= lobes; i += 1) {
    d += ` A${lobeR} ${lobeR} 0 0 1 ${pt(i)}`;
  }
  return `${d} Z`;
}

/** Radial tick marks for dials / gauges. */
function radialTicks(
  cx: number,
  cy: number,
  inner: number,
  outer: number,
  count: number,
  fromDeg = 0,
  toDeg = 360,
): string {
  const span = toDeg - fromDeg;
  const closed = Math.abs(span) >= 360;
  const divisions = closed ? count : Math.max(1, count - 1);
  let d = '';
  for (let i = 0; i < count; i += 1) {
    const a = ((fromDeg + (span * i) / divisions) * Math.PI) / 180;
    d += `M${(cx + inner * Math.cos(a)).toFixed(2)} ${(cy + inner * Math.sin(a)).toFixed(2)}L${(cx + outer * Math.cos(a)).toFixed(2)} ${(cy + outer * Math.sin(a)).toFixed(2)}`;
  }
  return d;
}

const SEAL_24 = scallopPath(12, 12, 9.4, 14, 2.45);
const SEAL_HERO = scallopPath(76, 84, 21, 16, 4.6);
const VAULT_TICKS = radialTicks(210, 84, 24, 27, 24);
const GAUGE_TICKS = radialTicks(338, 108, 14, 18, 9, 140, 400);

/* --------------------------------------------------------------------------
   HandyLinkLogo — roof crest + interlocking hex-nut link emblem
   -------------------------------------------------------------------------- */

export interface HandyLinkLogoProps {
  size?: number;
  variant?: 'dark' | 'light';
  withWordmark?: boolean;
  className?: string;
}

export function HandyLinkLogo({
  size = 32,
  variant = 'dark',
  withWordmark = false,
  className = '',
}: HandyLinkLogoProps) {
  const gid = useSvgId('hl-logo');
  const isDark = variant === 'dark';
  const tileFrom = isDark ? PINE_HOVER : '#FFFFFF';
  const tileTo = isDark ? PINE : '#EFECE5';
  const line = isDark ? ALABASTER : PINE;

  const emblem = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      role="img"
      aria-label="HandyLink"
      className={withWordmark ? 'shrink-0' : `shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={`${gid}-tile`} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor={tileFrom} />
          <stop offset="1" stopColor={tileTo} />
        </linearGradient>
        <linearGradient id={`${gid}-roof`} x1="9" y1="10" x2="31" y2="20" gradientUnits="userSpaceOnUse">
          <stop stopColor="#D9703F" />
          <stop offset="1" stopColor={COPPER} />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="10.5" fill={`url(#${gid}-tile)`} />
      <rect
        x="1.5"
        y="1.5"
        width="37"
        height="37"
        rx="10"
        stroke={isDark ? '#FFFFFF' : PINE}
        strokeOpacity={isDark ? 0.08 : 0.1}
      />
      {/* chimney */}
      <path d="M26.2 13.4V10.6h2.4v4.9" stroke={`url(#${gid}-roof)`} strokeWidth="1.6" strokeLinejoin="round" />
      {/* roof crest */}
      <path
        d="M8.6 19.6 20 10l11.4 9.6"
        stroke={`url(#${gid}-roof)`}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* walls */}
      <path d="M12.4 18.2v11.3h15.2V18.2" stroke={line} strokeWidth="1.8" strokeLinejoin="round" />
      {/* link bars into hex nut */}
      <path d="M12.4 23.6h3.3M24.3 23.6h3.3" stroke={line} strokeWidth="1.8" strokeLinecap="round" />
      {/* hex nut */}
      <path
        d="m15.9 23.6 2.05-3.55h4.1l2.05 3.55-2.05 3.55h-4.1z"
        stroke={line}
        strokeWidth="1.6"
        strokeLinejoin="round"
        fill={isDark ? '#FFFFFF' : PINE}
        fillOpacity={0.06}
      />
      <circle cx="20" cy="23.6" r="1.45" fill={COPPER} />
    </svg>
  );

  if (!withWordmark) return emblem;

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {emblem}
      <span
        className={`text-[17px] leading-none font-extrabold tracking-[-0.03em] ${
          isDark ? 'text-[#171614]' : 'text-[#F7F5F0]'
        }`}
      >
        Handy<span className={isDark ? 'text-[#C85A32]' : 'text-[#E58A63]'}>Link</span>
      </span>
    </span>
  );
}

/* --------------------------------------------------------------------------
   CategoryIcon — 20×20 tactile duotone trade icons (inherit currentColor)
   -------------------------------------------------------------------------- */

export interface CategoryIconProps {
  category: BrandCategory;
  className?: string;
}

export function CategoryIcon({ category, className = 'h-5 w-5' }: CategoryIconProps) {
  const common = {
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true,
  };

  switch (category) {
    case 'cleaning':
      return (
        <svg {...common}>
          {/* sparkle droplet */}
          <path d="M6 2.6s-3.1 3.5-3.1 6.1a3.1 3.1 0 0 0 6.2 0C9.1 6.1 6 2.6 6 2.6Z" fill="currentColor" fillOpacity={0.18} />
          <path d="M4.9 8.9a1.2 1.2 0 0 0 1.1 1" strokeWidth={1.1} strokeOpacity={0.7} />
          {/* sweep brush */}
          <path d="M17.2 2.6 12.6 10" />
          <path d="M10.6 9.4 15 12l-2.1 5.4H8z" fill="currentColor" fillOpacity={0.18} />
          <path d="M10 17.4l1.4-3.6M12.1 17.2l1.5-3.4" strokeWidth={1.1} />
          {/* sparkle */}
          <path d="M3.6 13.3v4.2M1.5 15.4h4.2" strokeWidth={1.2} />
        </svg>
      );
    case 'plumbing':
      return (
        <svg {...common}>
          {/* pipe run */}
          <path d="M1.6 12.2h16.8v3.6H1.6z" fill="currentColor" fillOpacity={0.16} stroke="none" />
          <path d="M1.6 12.2h5.8M12.6 12.2h5.8M1.6 15.8h5.8M12.6 15.8h5.8" />
          {/* flanges */}
          <path d="M4.2 11v6M15.8 11v6" strokeWidth={1.3} />
          {/* valve body */}
          <rect x="7.4" y="10.4" width="5.2" height="7.2" rx="1.3" fill="currentColor" fillOpacity={0.3} />
          {/* stem + nut */}
          <path d="M10 10.4V7.6" />
          {/* wrench gripping nut */}
          <path d="M8.1 5.1a2.4 2.4 0 1 0 3.4 3.1" />
          <path d="M11.6 5.5 16.8 2.4" strokeWidth={1.8} />
        </svg>
      );
    case 'electrical':
      return (
        <svg {...common}>
          <circle cx="10" cy="10" r="6.2" fill="currentColor" fillOpacity={0.1} strokeDasharray="1.6 1.8" strokeWidth={1.1} />
          {/* lightning */}
          <path d="M11 4.2 6.9 10.6h3.2L9 15.8l4.2-6.6H10z" fill="currentColor" fillOpacity={0.28} />
          {/* circuit traces + nodes */}
          <path d="M2.6 5.4h1.6l1.2 1.2M17.4 14.6h-1.6l-1.2-1.2" strokeWidth={1.2} />
          <circle cx="1.9" cy="5.4" r="1" fill="currentColor" stroke="none" />
          <circle cx="18.1" cy="14.6" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'tutoring':
      return (
        <svg {...common}>
          {/* open folio */}
          <path d="M2 8.4c2.7-.9 5.4-.5 8 1.3v8c-2.6-1.8-5.3-2.2-8-1.3z" fill="currentColor" fillOpacity={0.16} />
          <path d="M18 8.4c-2.7-.9-5.4-.5-8 1.3v8c2.6-1.8 5.3-2.2 8-1.3z" fill="currentColor" fillOpacity={0.06} />
          {/* drafting compass */}
          <circle cx="14" cy="2.6" r="1" fill="currentColor" stroke="none" />
          <path d="M14 3.6 12.3 7.4M14 3.6l1.9 3.8" strokeWidth={1.3} />
          <path d="M12.7 6.2c.8.5 1.9.5 2.7 0" strokeWidth={1} />
          <path d="M4.2 11.2c1.3-.2 2.6 0 3.8.6" strokeWidth={1} strokeOpacity={0.7} />
        </svg>
      );
  }
}

/* --------------------------------------------------------------------------
   CategoryIllustration — editorial architectural card covers (400×220)
   -------------------------------------------------------------------------- */

export interface CategoryIllustrationProps {
  category: BrandCategory;
  className?: string;
}

function BlueprintGrid({ id, color, opacity }: { id: string; color: string; opacity: number }) {
  return (
    <>
      <defs>
        <pattern id={`${id}-minor`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M20 0H0V20" fill="none" stroke={color} strokeWidth="0.6" strokeOpacity={opacity} />
        </pattern>
        <pattern id={`${id}-major`} width="100" height="100" patternUnits="userSpaceOnUse">
          <path d="M100 0H0V100" fill="none" stroke={color} strokeWidth="1" strokeOpacity={opacity * 1.6} />
        </pattern>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}-minor)`} />
      <rect width="400" height="220" fill={`url(#${id}-major)`} />
    </>
  );
}

function FigureLabel({ x, y, text, color }: { x: number; y: number; text: string; color: string }) {
  return (
    <g>
      <path d={`M${x} ${y + 6}h14`} stroke={color} strokeWidth="1.2" />
      <text
        x={x + 20}
        y={y + 9}
        fill={color}
        fontFamily={MONO}
        fontSize="9"
        fontWeight="600"
        letterSpacing="1.4"
      >
        {text}
      </text>
    </g>
  );
}

function CleaningScene({ id }: { id: string }) {
  const sage = '#5E7A63';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="400" y2="220" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F1F3E9" />
          <stop offset="1" stopColor="#E1E8D6" />
        </linearGradient>
        <linearGradient id={`${id}-bottle`} x1="94" y1="0" x2="166" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#93AE98" />
          <stop offset="0.55" stopColor="#7A967F" />
          <stop offset="1" stopColor="#5E7A63" />
        </linearGradient>
        <linearGradient id={`${id}-light`} x1="270" y1="40" x2="372" y2="176" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F3F1E4" />
        </linearGradient>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}-bg)`} />
      <BlueprintGrid id={id} color={sage} opacity={0.14} />

      {/* arched window */}
      <path d="M266 178V94a54 54 0 0 1 108 0v84z" fill={`url(#${id}-light)`} stroke={sage} strokeWidth="1.5" />
      <path d="M276 178V96a44 44 0 0 1 88 0v82" fill="none" stroke={sage} strokeWidth="1" strokeOpacity="0.5" />
      <path d="M320 52v126M276 116h88" stroke={sage} strokeWidth="1.2" strokeOpacity="0.7" />
      <circle cx="342" cy="80" r="15" fill="#FDF1EC" />
      <circle cx="342" cy="80" r="15" fill="none" stroke={COPPER} strokeWidth="1.2" strokeOpacity="0.6" />
      <path d="M284 150 300 128M296 168l30-40M314 174l30-40" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" strokeOpacity="0.85" />

      {/* floor with tiles */}
      <path d="M0 178h400v42H0z" fill="#D5DEC7" />
      <path d="M0 178h400" stroke={sage} strokeWidth="1.5" />
      <path
        d="M40 178 24 220M90 178 78 220M140 178l-6 42M190 178v42M240 178l6 42M290 178l12 42M340 178l16 42M390 178l22 42M0 198h400"
        stroke={sage}
        strokeWidth="1"
        strokeOpacity="0.35"
      />

      {/* scrub brush */}
      <rect x="196" y="152" width="58" height="16" rx="8" fill={COPPER} />
      <path d="M202 156h46" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
      <path d="M202 168v9M208 168v9M214 168v9M220 168v9M226 168v9M232 168v9M238 168v9M244 168v9M250 168v9" stroke={PINE} strokeWidth="1.5" />

      {/* spray bottle */}
      <path d="M100 56h40c8 0 12 4 14 10l2 6h-56z" fill={PINE} />
      <rect x="152" y="60" width="12" height="7" rx="2" fill={PINE} />
      <path d="M126 72c-5 10-3 18 4 22" stroke={PINE} strokeWidth="3" strokeLinecap="round" fill="none" />
      <rect x="112" y="72" width="24" height="16" rx="3" fill="#2F4A3A" />
      <path
        d="M108 88h32c10 0 14 6 15 14l5 62c1 8-4 12-12 12h-48c-8 0-13-4-12-12l5-62c1-8 5-14 15-14z"
        fill={`url(#${id}-bottle)`}
      />
      <path d="M102 140h52l3 24c1 8-4 12-12 12h-38c-8 0-13-4-12-12z" fill="#4F6A55" fillOpacity="0.45" />
      <path d="M106 100c-2 20-4 44-5 66" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="3" strokeLinecap="round" />
      <rect x="110" y="112" width="40" height="34" rx="4" fill="#FDF1EC" />
      <path d="M130 118s-5 5.6-5 9.4a5 5 0 0 0 10 0c0-3.8-5-9.4-5-9.4z" fill={COPPER} />
      <path d="M118 138h24M122 142h16" stroke={COPPER} strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.7" />

      {/* mist */}
      {[
        [176, 58, 2.6, 0.7],
        [184, 68, 2, 0.55],
        [190, 54, 1.8, 0.5],
        [199, 63, 2.4, 0.4],
        [207, 50, 1.6, 0.35],
        [212, 72, 1.8, 0.3],
        [222, 60, 1.4, 0.25],
      ].map(([cx, cy, r, o]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={sage} fillOpacity={o} />
      ))}

      {/* bubbles */}
      <circle cx="62" cy="128" r="13" fill="#FFFFFF" fillOpacity="0.55" stroke="#FFFFFF" strokeWidth="1.5" />
      <path d="M55 122a8 8 0 0 1 6-4" stroke={sage} strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="44" cy="100" r="7" fill="#FFFFFF" fillOpacity="0.5" stroke="#FFFFFF" strokeWidth="1.2" />
      <circle cx="224" cy="128" r="8" fill="#FFFFFF" fillOpacity="0.5" stroke="#FFFFFF" strokeWidth="1.2" />

      {/* sparkles */}
      <path d="M236 30l2.4 6 6 2.4-6 2.4-2.4 6-2.4-6-6-2.4 6-2.4z" fill={COPPER} />
      <path d="M60 52l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill={GOLD} />
      <path d="M252 104l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill={COPPER} fillOpacity="0.8" />

      <FigureLabel x={18} y={16} text="FIG. 01 — DEEP CLEAN" color={sage} />
    </>
  );
}

function PlumbingScene({ id }: { id: string }) {
  const slate = '#31464F';
  const bgEnd = '#D6DFE4';
  const pipe =
    'M-10 156H104q16 0 16-16V96q0-16 16-16h128q16 0 16 16v44q0 16 16 16H410';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="400" y2="220" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EAF0F2" />
          <stop offset="1" stopColor={bgEnd} />
        </linearGradient>
        <radialGradient id={`${id}-gauge`} cx="0" cy="0" r="1" gradientTransform="translate(334 102) scale(26)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E9EEF0" />
        </radialGradient>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}-bg)`} />
      <BlueprintGrid id={id} color="#6F8794" opacity={0.16} />

      {/* wall bracket shadows */}
      <path d="M60 196h300" stroke={slate} strokeOpacity="0.12" strokeWidth="10" strokeLinecap="round" />

      {/* copper pipework */}
      <path d={pipe} stroke="#7E3518" strokeWidth="21" fill="none" strokeLinejoin="round" />
      <path d={pipe} stroke="#C2603A" strokeWidth="17" fill="none" strokeLinejoin="round" />
      <path d={pipe} stroke="#E9A07F" strokeWidth="3" strokeOpacity="0.6" fill="none" strokeLinejoin="round" transform="translate(-2 -3)" />

      {/* couplings */}
      <rect x="52" y="142" width="12" height="28" rx="2.5" fill={COPPER_DEEP} />
      <rect x="106" y="112" width="28" height="12" rx="2.5" fill={COPPER_DEEP} />
      <rect x="266" y="112" width="28" height="12" rx="2.5" fill={COPPER_DEEP} />
      <rect x="370" y="142" width="12" height="28" rx="2.5" fill={COPPER_DEEP} />

      {/* gate valve */}
      <rect x="175" y="68" width="7" height="24" rx="1.5" fill={slate} />
      <rect x="218" y="68" width="7" height="24" rx="1.5" fill={slate} />
      <rect x="182" y="64" width="36" height="32" rx="6" fill="#435A64" />
      <path d="M186 70h28" stroke="#FFFFFF" strokeOpacity="0.2" strokeWidth="2" strokeLinecap="round" />
      <rect x="193" y="50" width="14" height="16" rx="2" fill="#566F79" />
      <path d="M200 50V36" stroke={slate} strokeWidth="3.5" />
      <circle cx="200" cy="30" r="20" fill="none" stroke={PINE} strokeWidth="4" />
      <path d="M200 12v36M184.4 21l31.2 18M184.4 39l31.2-18" stroke={PINE} strokeWidth="2.2" />
      <circle cx="200" cy="30" r="5" fill={COPPER} stroke={PINE} strokeWidth="1.5" />

      {/* drip */}
      <path d="M214 108s-4 4.6-4 7.6a4 4 0 0 0 8 0c0-3-4-7.6-4-7.6z" fill="#5E8FA8" />
      <path d="M222 126s-3 3.4-3 5.6a3 3 0 0 0 6 0c0-2.2-3-5.6-3-5.6z" fill="#5E8FA8" fillOpacity="0.7" />

      {/* pressure gauge */}
      <rect x="334" y="122" width="8" height="26" fill={COPPER_DEEP} />
      <circle cx="338" cy="108" r="23" fill={`url(#${id}-gauge)`} stroke={slate} strokeWidth="3" />
      <path d={GAUGE_TICKS} stroke={slate} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M338 108l11-8" stroke={COPPER} strokeWidth="2" strokeLinecap="round" />
      <circle cx="338" cy="108" r="2.6" fill={PINE} />
      <text x="338" y="122" textAnchor="middle" fill={slate} fontFamily={MONO} fontSize="5.5" fontWeight="600">
        PSI
      </text>

      {/* dimension */}
      <path d="M136 186h128M136 181v10M264 181v10" stroke={slate} strokeWidth="1" strokeOpacity="0.6" />
      <rect x="180" y="180" width="40" height="12" fill={bgEnd} />
      <text x="200" y="189" textAnchor="middle" fill={slate} fontFamily={MONO} fontSize="8" fontWeight="600">
        Ø 22mm
      </text>

      {/* wrench */}
      <g transform="translate(24 206) rotate(-8)">
        <rect x="0" y="-5" width="104" height="10" rx="5" fill={PINE} />
        <circle cx="112" cy="0" r="14" fill={PINE} />
        <rect x="112" y="-5" width="18" height="10" fill={bgEnd} />
        <circle cx="8" cy="0" r="2.6" fill={bgEnd} />
      </g>

      <FigureLabel x={18} y={16} text="FIG. 02 — PIPEWORK" color={slate} />
    </>
  );
}

function ElectricalScene({ id }: { id: string }) {
  const amber = '#E2A04A';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="400" y2="220" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2E2924" />
          <stop offset="1" stopColor="#1B1815" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0" cy="0" r="1" gradientTransform="translate(200 96) scale(118)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFC56B" stopOpacity="0.5" />
          <stop offset="0.45" stopColor="#E2A04A" stopOpacity="0.16" />
          <stop offset="1" stopColor="#E2A04A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-glass`} x1="150" y1="38" x2="250" y2="160" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF4DC" stopOpacity="0.5" />
          <stop offset="1" stopColor="#F5D9A0" stopOpacity="0.14" />
        </linearGradient>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}-bg)`} />
      <BlueprintGrid id={id} color={amber} opacity={0.07} />
      <rect width="400" height="220" fill={`url(#${id}-glow)`} />

      {/* circuit traces */}
      <g stroke={amber} strokeOpacity="0.55" strokeWidth="1.5" fill="none" strokeLinejoin="round">
        <path d="M0 60h62l20 20h44" />
        <path d="M0 184h44l20-20h12" />
        <path d="M400 46h-66l-20 20h-40" />
        <path d="M400 190h-58l-20-20h-48" />
        <path d="M200 0v18" />
        <path d="M120 220v-18l14-14h28" />
      </g>
      <g fill="#1B1815" stroke={amber} strokeWidth="1.5">
        <circle cx="126" cy="80" r="4" />
        <circle cx="76" cy="164" r="4" />
        <circle cx="274" cy="66" r="4" />
        <circle cx="274" cy="170" r="4" />
        <circle cx="200" cy="22" r="4" />
        <circle cx="162" cy="188" r="4" />
      </g>

      {/* switch plate */}
      <rect x="52" y="92" width="52" height="76" rx="9" fill="#F3EDE2" />
      <rect x="52" y="92" width="52" height="76" rx="9" fill="none" stroke="#FFFFFF" strokeOpacity="0.5" />
      <rect x="70" y="110" width="16" height="40" rx="5" fill="#D9CFC0" />
      <rect x="72" y="112" width="12" height="18" rx="3.5" fill={COPPER} />
      <circle cx="78" cy="101" r="2.4" fill="#B9AF9F" />
      <circle cx="78" cy="159" r="2.4" fill="#B9AF9F" />
      <path d="M76.4 101h3.2M76.4 159h3.2" stroke="#8F877A" strokeWidth="0.9" />

      {/* edison bulb */}
      <path
        d="M200 38c-30 0-50 22-50 48 0 18 10 30 20 40 6 6 9 12 9 20h42c0-8 3-14 9-20 10-10 20-22 20-40 0-26-20-48-50-48z"
        fill={`url(#${id}-glass)`}
        stroke="#F5D9A0"
        strokeWidth="1.5"
      />
      <path d="M168 70c4-12 14-20 26-22" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M187 146v-26M213 146v-26" stroke="#B9AF9F" strokeWidth="1.2" />
      <path d="M187 120l5-9 5 9 5-9 5 9 6-9" stroke="#FFC56B" strokeWidth="6" strokeOpacity="0.3" strokeLinejoin="round" fill="none" />
      <path d="M187 120l5-9 5 9 5-9 5 9 6-9" stroke="#FFD899" strokeWidth="1.8" strokeLinejoin="round" fill="none" />
      <rect x="178" y="146" width="44" height="9" rx="2" fill="#C9BFAE" />
      <rect x="180" y="155" width="40" height="6" rx="2" fill="#8F877A" />
      <rect x="181" y="161" width="38" height="6" rx="2" fill="#B9AF9F" />
      <rect x="182" y="167" width="36" height="6" rx="2" fill="#8F877A" />
      <path d="M188 173h24l-4 8h-16z" fill="#57534E" />

      {/* schematic symbols */}
      <g stroke={amber} strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M276 112h12l4-8 6 16 6-16 6 16 6-16 4 8h12" />
        <path d="M286 142h18M304 132v20M311 132v20M311 142h18" />
        <path d="M352 112v14M342 126h20M346 131h12M350 136h4" />
      </g>
      <text x="276" y="98" fill={amber} fillOpacity="0.75" fontFamily={MONO} fontSize="8" fontWeight="600">
        240V · 20A
      </text>

      {/* bolt accent */}
      <path d="M116 22l-11 19h8l-4 15 13-21h-8l4-13z" fill={COPPER} />

      <FigureLabel x={18} y={196} text="FIG. 03 — CIRCUIT" color={amber} />
    </>
  );
}

function TutoringScene({ id }: { id: string }) {
  const ink = '#8C7A55';
  return (
    <>
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="400" y2="220" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F7F1E3" />
          <stop offset="1" stopColor="#ECE2CB" />
        </linearGradient>
        <linearGradient id={`${id}-leg`} x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#3B4F47" />
          <stop offset="1" stopColor={PINE} />
        </linearGradient>
      </defs>
      <rect width="400" height="220" fill={`url(#${id}-bg)`} />
      <BlueprintGrid id={id} color="#B9A47A" opacity={0.22} />

      {/* geometric construction */}
      <circle cx="285" cy="98" r="64" fill="#FBF7EC" fillOpacity="0.7" stroke={PINE} strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx="285" cy="98" r="32" fill="none" stroke={COPPER} strokeOpacity="0.6" strokeWidth="1.2" strokeDasharray="3 4" />
      <path d="M200 98h170M285 22v156" stroke={PINE} strokeOpacity="0.28" strokeDasharray="2 4" />
      <path d="M285 34 340.4 130H229.6z" fill={PINE} fillOpacity="0.04" stroke={PINE} strokeWidth="1.5" strokeLinejoin="round" />
      <g fill={COPPER}>
        <circle cx="285" cy="34" r="3" />
        <circle cx="340.4" cy="130" r="3" />
        <circle cx="229.6" cy="130" r="3" />
        <circle cx="285" cy="98" r="2.4" />
      </g>

      {/* drafting compass */}
      <path d="M298.5 30.5 287 98l-2-.2L296 30z" fill={`url(#${id}-leg)`} />
      <path d="M301.5 30.5 348.5 92l-1.8 1.2L299 31z" fill={`url(#${id}-leg)`} />
      <path d="M345 88l5 6-3 2z" fill={GOLD} />
      <path d="M300 28V12" stroke={PINE} strokeWidth="3" strokeLinecap="round" />
      <circle cx="300" cy="29" r="5.5" fill={PINE} />
      <circle cx="300" cy="29" r="2" fill={GOLD} />

      {/* formula */}
      <text x="40" y="62" fill={PINE} fillOpacity="0.85" fontFamily={SERIF} fontStyle="italic" fontSize="24">
        a² + b² = c²
      </text>
      <path d="M44 100h46V72z" fill="none" stroke={COPPER} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M82 100v-8h8" fill="none" stroke={COPPER} strokeWidth="1" />

      {/* open folio */}
      <path d="M32 126c28-8 56-6 84 9 28-15 56-17 84-9v60c-28-8-56-6-84 9-28-15-56-17-84-9z" fill={PINE} />
      <path d="M38 120c26-8 52-6 78 8v58c-26-14-52-16-78-8z" fill="#FFFDF7" stroke={ink} strokeWidth="1.2" />
      <path d="M194 120c-26-8-52-6-78 8v58c26-14 52-16 78-8z" fill="#FBF6EA" stroke={ink} strokeWidth="1.2" />
      <g stroke="#C9BB98" strokeWidth="1.4" strokeLinecap="round">
        <path d="M48 134c18-4 36-3 56 4M48 144c18-4 36-3 56 4M48 154c18-4 36-3 44 2M48 164c18-4 30-3 40 0" />
        <path d="M128 138c20-7 38-8 56-4M128 148c20-7 38-8 56-4M136 158c16-6 32-7 48-4" />
      </g>
      <circle cx="160" cy="166" r="7" fill="none" stroke={COPPER} strokeWidth="1.2" />

      {/* pencil */}
      <g transform="translate(250 200) rotate(-24)">
        <rect x="0" y="-5" width="104" height="10" fill={GOLD} />
        <rect x="0" y="-5" width="104" height="3.4" fill="#E7BD66" />
        <rect x="104" y="-5" width="10" height="10" fill="#B9AF9F" />
        <rect x="114" y="-5" width="12" height="10" rx="2" fill={COPPER} />
        <path d="M0-5-16 0 0 5z" fill="#E9D3A8" />
        <path d="M-10.5-1.7-16 0l5.5 1.7z" fill="#3A3631" />
      </g>

      {/* scale ruler */}
      <path
        d="M20 210h160M20 206v4M40 207v3M60 206v4M80 207v3M100 206v4M120 207v3M140 206v4M160 207v3M180 206v4"
        stroke={ink}
        strokeWidth="1"
        strokeOpacity="0.6"
      />

      <FigureLabel x={18} y={16} text="FIG. 04 — GEOMETRY" color={ink} />
    </>
  );
}

export function CategoryIllustration({ category, className = '' }: CategoryIllustrationProps) {
  const id = useSvgId(`hl-ill-${category}`);
  let scene: ReactNode;
  switch (category) {
    case 'cleaning':
      scene = <CleaningScene id={id} />;
      break;
    case 'plumbing':
      scene = <PlumbingScene id={id} />;
      break;
    case 'electrical':
      scene = <ElectricalScene id={id} />;
      break;
    case 'tutoring':
      scene = <TutoringScene id={id} />;
      break;
  }
  return (
    <svg
      viewBox="0 0 400 220"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
      className={`block h-full w-full ${className}`}
    >
      {scene}
    </svg>
  );
}

/* --------------------------------------------------------------------------
   HeroCraftSceneSvg — Verified Pro → Escrow Vault → Released trust loop
   -------------------------------------------------------------------------- */

export function HeroCraftSceneSvg({ className = '' }: { className?: string }) {
  const id = useSvgId('hl-hero');
  return (
    <svg
      viewBox="0 0 420 210"
      fill="none"
      role="img"
      aria-label="How HandyLink escrow works: verified pro, payment locked in escrow, released when you confirm the job."
      className={className}
    >
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect x="1" y="1" width="418" height="208" rx="18" />
        </clipPath>
        <pattern id={`${id}-grid`} width="14" height="14" patternUnits="userSpaceOnUse">
          <path d="M14 0H0V14" stroke="#EFECE5" strokeWidth="0.8" />
        </pattern>
        <linearGradient id={`${id}-seal`} x1="55" y1="63" x2="97" y2="105" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E7B45A" />
          <stop offset="0.5" stopColor="#D9703F" />
          <stop offset="1" stopColor={COPPER} />
        </linearGradient>
        <linearGradient id={`${id}-vault`} x1="168" y1="42" x2="252" y2="126" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1F4336" />
          <stop offset="1" stopColor={PINE} />
        </linearGradient>
      </defs>

      <g clipPath={`url(#${id}-clip)`}>
        <rect width="420" height="210" fill="#FFFFFF" />
        <rect width="420" height="210" fill={`url(#${id}-grid)`} />
      </g>
      <rect x="1" y="1" width="418" height="208" rx="18" stroke="#E6E2DA" strokeWidth="1.5" />

      {/* step pills */}
      {[
        [76, '01'],
        [210, '02'],
        [344, '03'],
      ].map(([cx, label]) => (
        <g key={String(label)}>
          <rect x={Number(cx) - 15} y="16" width="30" height="15" rx="7.5" fill="#EFECE5" />
          <text
            x={cx}
            y="26.6"
            textAnchor="middle"
            fill="#57534E"
            fontFamily={MONO}
            fontSize="8.5"
            fontWeight="600"
          >
            {label}
          </text>
        </g>
      ))}

      {/* node 1 — verified pro seal */}
      <circle cx="76" cy="84" r="36" fill="#FDF1EC" stroke="#F2CDBD" strokeWidth="1.5" />
      <path d={SEAL_HERO} fill={`url(#${id}-seal)`} />
      <circle cx="76" cy="84" r="13.5" stroke="#FFFFFF" strokeOpacity="0.6" />
      <path d="m69.5 84.2 4.6 4.6 8.8-9.4" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />

      {/* connector 1 */}
      <path d="M120 84h40" stroke={COPPER} strokeWidth="1.5" strokeDasharray="0.5 5" strokeLinecap="round" />
      <path d="m157 79.5 5 4.5-5 4.5" stroke={COPPER} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* node 2 — escrow vault */}
      <rect x="164" y="58" width="6" height="14" rx="2" fill={PINE_HOVER} />
      <rect x="164" y="96" width="6" height="14" rx="2" fill={PINE_HOVER} />
      <rect x="168" y="42" width="84" height="84" rx="20" fill={`url(#${id}-vault)`} />
      <rect x="176.5" y="50.5" width="67" height="67" rx="14" stroke="#FFFFFF" strokeOpacity="0.12" />
      <path d={VAULT_TICKS} stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="210" cy="84" r="19" fill="#FFFFFF" fillOpacity="0.05" stroke={ALABASTER} strokeWidth="1.5" />
      <path d="M210 84V71.5M210 84l10.8 6.3M210 84l-10.8 6.3" stroke={ALABASTER} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="210" cy="84" r="4.6" fill={COPPER} stroke={ALABASTER} strokeWidth="1.2" />
      <circle cx="240" cy="55" r="2.6" fill="#3FBF8C" />
      <rect x="228" y="32" width="38" height="17" rx="8.5" fill={COPPER} />
      <text x="247" y="43.6" textAnchor="middle" fill="#FFFFFF" fontFamily={MONO} fontSize="8" fontWeight="600" letterSpacing="0.8">
        HELD
      </text>

      {/* connector 2 */}
      <path d="M260 84h40" stroke={TRUST} strokeWidth="1.5" strokeDasharray="0.5 5" strokeLinecap="round" />
      <path d="m297 79.5 5 4.5-5 4.5" stroke={TRUST} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* node 3 — job confirmed & released */}
      <circle cx="344" cy="84" r="36" fill="#EAF8F2" stroke="#BCE6D5" strokeWidth="1.5" />
      <path d="m325 86.5 19-16 19 16" stroke={TRUST} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M330 83v17h28V83" stroke={TRUST} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m337.5 91.5 4.5 4.5 8.5-8.5" stroke={TRUST} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="369" cy="108" r="10" fill="#FFFFFF" stroke="#BCE6D5" strokeWidth="1.5" />
      <text x="369" y="111.6" textAnchor="middle" fill={TRUST} fontFamily={MONO} fontSize="10" fontWeight="600">
        $
      </text>

      {/* labels */}
      {[
        [76, 'Verified Pro', 'ID & KYC checked'],
        [210, 'Escrow Locked', 'Paid upfront, held safe'],
        [344, 'Job Released', 'Only on your OK'],
      ].map(([cx, title, sub]) => (
        <g key={String(title)}>
          <text x={cx} y="144" textAnchor="middle" fill="#171614" fontSize="11.5" fontWeight="700">
            {title}
          </text>
          <text x={cx} y="158" textAnchor="middle" fill="#78716C" fontSize="9.5" fontWeight="500">
            {sub}
          </text>
        </g>
      ))}

      {/* return loop */}
      <path d="M344 168c0 28-268 28-268 0" stroke={TRUST} strokeOpacity="0.5" strokeWidth="1.5" strokeDasharray="0.5 5" strokeLinecap="round" />
      <path d="m71.5 173.5 4.5-5.5 4.5 5.5" stroke={TRUST} strokeOpacity="0.6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="146" y="181" width="128" height="16" rx="8" fill="#FFFFFF" stroke="#BCE6D5" />
      <text x="210" y="192" textAnchor="middle" fill={TRUST} fontFamily={MONO} fontSize="8.5" fontWeight="600">
        LEDGER Δ = $0.00
      </text>
    </svg>
  );
}

/* --------------------------------------------------------------------------
   EscrowShieldSvg — layered shield, geometric vault keyhole, emerald check
   -------------------------------------------------------------------------- */

export function EscrowShieldSvg({ className = 'h-12 w-12' }: { className?: string }) {
  const id = useSvgId('hl-shield');
  return (
    <svg viewBox="0 0 64 72" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={`${id}-body`} x1="10" y1="4" x2="54" y2="68" gradientUnits="userSpaceOnUse">
          <stop stopColor="#24503F" />
          <stop offset="1" stopColor={PINE} />
        </linearGradient>
        <linearGradient id={`${id}-sheen`} x1="7" y1="3" x2="32" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.16" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M32 3 57 12v22c0 16-11 28-25 35C18 62 7 50 7 34V12z" fill={`url(#${id}-body)`} />
      <path d="M32 3 7 12v22c0 16 11 28 25 35V3z" fill={`url(#${id}-sheen)`} />
      <path
        d="M32 10.5 50 17v17c0 12-7.5 21-18 26.5C21.5 55 14 46 14 34V17z"
        stroke="#4FB58A"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      <path
        d="m32 21 10.4 6v12L32 45l-10.4-6V27z"
        fill="#FFFFFF"
        fillOpacity="0.06"
        stroke={ALABASTER}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="30.6" r="3.4" fill={ALABASTER} />
      <path d="M30.3 32.6h3.4l1.1 6.4h-5.6z" fill={ALABASTER} />
      <circle cx="48" cy="56" r="9" fill={TRUST} stroke="#FFFFFF" strokeWidth="2" />
      <path d="m44.2 56.2 2.6 2.6 5-5.2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* --------------------------------------------------------------------------
   VerifiedProSealSvg — scalloped copper→gold craft seal with check
   -------------------------------------------------------------------------- */

export function VerifiedProSealSvg({ className = 'h-4 w-4' }: { className?: string }) {
  const id = useSvgId('hl-seal');
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={`${id}-fill`} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E9B95C" />
          <stop offset="0.55" stopColor="#D9703F" />
          <stop offset="1" stopColor={COPPER_DEEP} />
        </linearGradient>
      </defs>
      <path d={SEAL_24} fill={`url(#${id}-fill)`} />
      <circle cx="12" cy="12" r="6.4" stroke="#FFF4E6" strokeOpacity="0.7" strokeWidth="0.8" />
      <path d="m8.9 12.1 2.1 2.1 4.2-4.4" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* --------------------------------------------------------------------------
   EmptyIllustrationSvg — magnifier over a clean architectural house plan
   -------------------------------------------------------------------------- */

export function EmptyIllustrationSvg({ className = 'h-28 w-40' }: { className?: string }) {
  const id = useSvgId('hl-empty');
  const wall = '#A8A29E';
  return (
    <svg viewBox="0 0 200 140" fill="none" aria-hidden="true" className={className}>
      <defs>
        <pattern id={`${id}-grid`} width="8" height="8" patternUnits="userSpaceOnUse">
          <path d="M8 0H0V8" stroke="#EFECE5" strokeWidth="0.6" />
        </pattern>
        <radialGradient id={`${id}-lens`} cx="0" cy="0" r="1" gradientTransform="translate(126 74) scale(24)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="1" stopColor="#FDF1EC" stopOpacity="0.85" />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="126" rx="70" ry="6" fill="#E6E2DA" fillOpacity="0.6" />
      <rect x="34" y="22" width="120" height="96" rx="7" fill="#E6E2DA" />
      <rect x="30" y="18" width="120" height="96" rx="7" fill="#FFFFFF" stroke="#E6E2DA" strokeWidth="1.5" />
      <rect x="36" y="24" width="108" height="84" rx="3" fill={`url(#${id}-grid)`} />

      {/* plan walls */}
      <g stroke={wall} strokeWidth="2.2" strokeLinecap="square">
        <path d="M46 34h88v64H46z" />
        <path d="M90 34v22M90 70v28M46 66h26M110 66h24" />
      </g>
      {/* door swings + windows */}
      <g stroke={wall} strokeWidth="1" strokeDasharray="2 2">
        <path d="M72 66a16 16 0 0 1 16-14" />
        <path d="M110 66a14 14 0 0 0-14 14" />
      </g>
      <path d="M58 34h18M118 98h10" stroke={COPPER} strokeWidth="2.2" strokeOpacity="0.55" />
      <path d="M50 28h28M50 26v4M78 26v4" stroke={wall} strokeWidth="0.8" />

      {/* magnifier */}
      <path d="m142 92 18 18" stroke={PINE} strokeWidth="8" strokeLinecap="round" />
      <path d="m140.5 90.5 4.5 4.5" stroke={COPPER} strokeWidth="9" strokeLinecap="butt" />
      <circle cx="126" cy="74" r="22" fill={`url(#${id}-lens)`} stroke={COPPER} strokeWidth="4" />
      <path d="M113 66a15 15 0 0 1 9-7" stroke={COPPER} strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />
      <path d="M118 74h16M126 66v16" stroke={wall} strokeWidth="1.2" strokeDasharray="2 2" />

      <path d="M166 34l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill={COPPER} />
      <circle cx="22" cy="54" r="2" fill={GOLD} />
      <circle cx="176" cy="66" r="1.5" fill={COPPER} fillOpacity="0.6" />
    </svg>
  );
}

/* --------------------------------------------------------------------------
   UI glyphs — crisp 1.5px interface icons shared across surfaces
   -------------------------------------------------------------------------- */

interface GlyphProps {
  className?: string;
}

const glyph = (className: string) => ({
  viewBox: '0 0 20 20',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  className,
  'aria-hidden': true,
});

export function IconSearch({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <circle cx="8.8" cy="8.8" r="5.6" />
      <path d="m13 13 4.2 4.2" />
    </svg>
  );
}

export function IconPin({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <path d="M10 17.6s5.6-5 5.6-9.4a5.6 5.6 0 1 0-11.2 0c0 4.4 5.6 9.4 5.6 9.4Z" />
      <circle cx="10" cy="8.2" r="2" />
    </svg>
  );
}

export function IconCrosshair({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <circle cx="10" cy="10" r="5.4" />
      <circle cx="10" cy="10" r="1.4" fill="currentColor" stroke="none" />
      <path d="M10 1.8v3M10 15.2v3M1.8 10h3M15.2 10h3" />
    </svg>
  );
}

export function IconArrowRight({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}

export function IconArrowLeft({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <path d="M16 10H4M8.5 5.5 4 10l4.5 4.5" />
    </svg>
  );
}

export function IconClock({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4l2.6 1.6" />
    </svg>
  );
}

export function IconCheck({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <path d="m4.5 10.4 3.6 3.6 7.4-8" />
    </svg>
  );
}

export function IconLock({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <rect x="4" y="8.6" width="12" height="8.6" rx="2" />
      <path d="M6.8 8.6V6.4a3.2 3.2 0 0 1 6.4 0v2.2" />
      <path d="M10 12v2" />
    </svg>
  );
}

export function IconSliders({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg {...glyph(className)}>
      <path d="M3 6h8M15 6h2M3 14h2M9 14h8" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="7" cy="14" r="2" />
    </svg>
  );
}

export function IconStar({ className = 'h-3.5 w-3.5', filled = true }: GlyphProps & { filled?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={className}>
      <path
        d="m10 2.4 2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.2l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GoogleGlyph({ className = 'h-4 w-4' }: GlyphProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}
