import { useId } from 'react';

export interface BackElementsLayerProps {
  className?: string;
}

/**
 * Rear geometric depth layer (Layer 2) for the Hosteliq Dashboard Showcase.
 * Sits between `.ds-purple-stage` and the dual dark dashboard panels.
 * Uses pure SVG linear/radial gradients (zero CSS/SVG blur filters) for
 * crisp 60fps compositing on mobile and desktop.
 */
export function BackElementsLayer({ className }: BackElementsLayerProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const id = (name: string) => `ds-back-${uid}-${name}`;
  const svgClassName = [
    'pointer-events-none select-none block w-full h-full',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      viewBox="0 0 780 480"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      className={svgClassName}
    >
      <defs>
        {/* Ambient radial sheen gradients (zero blur filter cost) */}
        <radialGradient id={id('halo-tl')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.42" />
          <stop offset="52%" stopColor="#CFA8FF" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={id('halo-tr')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#D3FC38" stopOpacity="0.24" />
          <stop offset="55%" stopColor="#D3FC38" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#D3FC38" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={id('halo-br')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FF986D" stopOpacity="0.28" />
          <stop offset="52%" stopColor="#CFA8FF" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#FF986D" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={id('halo-center')} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.2" />
          <stop offset="68%" stopColor="#CFA8FF" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0" />
        </radialGradient>

        {/* Glass card & pill fills */}
        <linearGradient id={id('glass-fill')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.3" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.11" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0.18" />
        </linearGradient>

        <linearGradient id={id('glass-fill-warm')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
          <stop offset="50%" stopColor="#FF986D" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0.1" />
        </linearGradient>

        <linearGradient id={id('glass-stroke')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.62" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0.38" />
        </linearGradient>

        {/* Architectural facet gradients */}
        <linearGradient id={id('facet-left')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.24" />
          <stop offset="65%" stopColor="#CFA8FF" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#9A6CF5" stopOpacity="0.04" />
        </linearGradient>

        <linearGradient id={id('facet-right')} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FF986D" stopOpacity="0.22" />
          <stop offset="58%" stopColor="#CFA8FF" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.04" />
        </linearGradient>

        <linearGradient id={id('facet-lime')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D3FC38" stopOpacity="0.22" />
          <stop offset="62%" stopColor="#FFFFFF" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#CFA8FF" stopOpacity="0.02" />
        </linearGradient>

        {/* Orbital ring stroke gradients */}
        <linearGradient id={id('orbit-outer')} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.58" />
          <stop offset="35%" stopColor="#CFA8FF" stopOpacity="0.32" />
          <stop offset="72%" stopColor="#D3FC38" stopOpacity="0.44" />
          <stop offset="100%" stopColor="#FF986D" stopOpacity="0.48" />
        </linearGradient>

        <linearGradient id={id('orbit-inner')} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#D3FC38" stopOpacity="0.48" />
          <stop offset="48%" stopColor="#FFFFFF" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#FF986D" stopOpacity="0.36" />
        </linearGradient>

        {/* Corner dot matrix patterns + smooth fade masks */}
        <pattern id={id('dots-white')} x="0" y="0" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.45" fill="#FFFFFF" fillOpacity="0.56" />
        </pattern>

        <pattern id={id('dots-lime')} x="0" y="0" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.45" fill="#D3FC38" fillOpacity="0.5" />
        </pattern>

        <radialGradient id={id('mask-tl-fade')} cx="16%" cy="20%" r="86%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="70%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        <radialGradient id={id('mask-br-fade')} cx="84%" cy="80%" r="86%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="70%" stopColor="#FFFFFF" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>

        <mask id={id('mask-tl')}>
          <rect x="8" y="8" width="154" height="112" fill={`url(#${id('mask-tl-fade')})`} />
        </mask>

        <mask id={id('mask-br')}>
          <rect x="618" y="358" width="154" height="112" fill={`url(#${id('mask-br-fade')})`} />
        </mask>
      </defs>

      {/* 1. Soft radial gradient washes */}
      <g>
        <circle cx="152" cy="112" r="205" fill={`url(#${id('halo-tl')})`} />
        <circle cx="642" cy="92" r="142" fill={`url(#${id('halo-tr')})`} />
        <circle cx="634" cy="368" r="196" fill={`url(#${id('halo-br')})`} />
        <ellipse cx="390" cy="240" rx="292" ry="188" fill={`url(#${id('halo-center')})`} />
      </g>

      {/* 2. Subtle angled architectural facets */}
      <g>
        <polygon
          points="0,126 118,52 152,108 16,204"
          fill={`url(#${id('facet-left')})`}
          stroke="#FFFFFF"
          strokeOpacity="0.24"
          strokeWidth="0.9"
        />
        <polygon
          points="24,352 128,288 148,338 56,422"
          fill={`url(#${id('facet-left')})`}
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="0.9"
        />
        <polygon
          points="612,18 726,2 758,72 648,104"
          fill={`url(#${id('facet-lime')})`}
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="0.9"
        />
        <polygon
          points="632,334 762,248 780,298 674,418"
          fill={`url(#${id('facet-right')})`}
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="0.9"
        />
      </g>

      {/* 3. Delicate orbital rings */}
      <g fill="none">
        <ellipse
          cx="390"
          cy="240"
          rx="368"
          ry="208"
          transform="rotate(-4.5 390 240)"
          stroke={`url(#${id('orbit-outer')})`}
          strokeWidth="1.25"
          strokeDasharray="6 8"
          opacity="0.7"
        />
        <ellipse
          cx="390"
          cy="240"
          rx="326"
          ry="168"
          transform="rotate(6.5 390 240)"
          stroke={`url(#${id('orbit-inner')})`}
          strokeWidth="1.1"
          opacity="0.58"
        />
        {/* Corner micro-orbits peeking near emblem anchors */}
        <ellipse
          cx="688"
          cy="94"
          rx="60"
          ry="36"
          transform="rotate(-18 688 94)"
          stroke="#D3FC38"
          strokeOpacity="0.46"
          strokeWidth="1"
        />
        <ellipse
          cx="92"
          cy="380"
          rx="54"
          ry="34"
          transform="rotate(15 92 380)"
          stroke="#FFFFFF"
          strokeOpacity="0.42"
          strokeWidth="1"
        />
      </g>

      {/* 4. Corner dot matrix grids (radial fade masked) */}
      <g>
        <rect
          x="14"
          y="14"
          width="142"
          height="98"
          fill={`url(#${id('dots-white')})`}
          mask={`url(#${id('mask-tl')})`}
        />
        <rect
          x="624"
          y="364"
          width="142"
          height="98"
          fill={`url(#${id('dots-lime')})`}
          mask={`url(#${id('mask-br')})`}
        />
      </g>

      {/* 5. Balanced floating translucent rounded cards & glass pills */}
      <g>
        {/* Upper-left angled glass card */}
        <g transform="translate(14 148) rotate(-8)">
          <rect
            x="0"
            y="0"
            width="86"
            height="58"
            rx="16"
            fill={`url(#${id('glass-fill')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <rect x="12" y="16" width="38" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.38" />
          <rect x="12" y="28" width="56" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.22" />
          <circle cx="70" cy="18" r="4" fill="#D3FC38" fillOpacity="0.72" />
        </g>

        {/* Lower-left soft rounded badge card */}
        <g transform="translate(24 316) rotate(6)">
          <rect
            x="0"
            y="0"
            width="84"
            height="50"
            rx="15"
            fill={`url(#${id('glass-fill-warm')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <circle cx="18" cy="25" r="7" fill="#FF986D" fillOpacity="0.48" />
          <rect x="33" y="18" width="34" height="4.5" rx="2.25" fill="#FFFFFF" fillOpacity="0.34" />
          <rect x="33" y="27" width="24" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.2" />
        </g>

        {/* Far-right vertical floating glass pill card */}
        <g transform="translate(686 156) rotate(6)">
          <rect
            x="0"
            y="0"
            width="74"
            height="136"
            rx="20"
            fill={`url(#${id('glass-fill')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <rect x="15" y="22" width="44" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.34" />
          <rect x="15" y="36" width="28" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.2" />
          <line
            x1="15"
            y1="56"
            x2="59"
            y2="56"
            stroke="#FFFFFF"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <rect x="15" y="70" width="44" height="10" rx="5" fill="#D3FC38" fillOpacity="0.22" />
          <rect x="15" y="88" width="44" height="10" rx="5" fill="#FF986D" fillOpacity="0.2" />
          <rect x="15" y="106" width="32" height="10" rx="5" fill="#FFFFFF" fillOpacity="0.18" />
        </g>

        {/* Top-center-left horizontal glass pill */}
        <g>
          <rect
            x="210"
            y="14"
            width="124"
            height="30"
            rx="15"
            fill={`url(#${id('glass-fill')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <circle cx="228" cy="29" r="4.2" fill="#D3FC38" fillOpacity="0.82" />
          <rect x="240" y="26.5" width="70" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.32" />
        </g>

        {/* Top-right angled slim chip */}
        <g transform="translate(596 24) rotate(5)">
          <rect
            x="0"
            y="0"
            width="92"
            height="32"
            rx="13"
            fill={`url(#${id('glass-fill')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <circle cx="16" cy="16" r="3.8" fill="#CFA8FF" fillOpacity="0.8" />
          <rect x="28" y="13.5" width="48" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.32" />
        </g>

        {/* Bottom-center-right horizontal glass pill */}
        <g>
          <rect
            x="456"
            y="434"
            width="138"
            height="28"
            rx="14"
            fill={`url(#${id('glass-fill-warm')})`}
            stroke={`url(#${id('glass-stroke')})`}
            strokeWidth="1"
          />
          <circle cx="474" cy="448" r="4" fill="#FF986D" fillOpacity="0.84" />
          <rect x="486" y="445.5" width="84" height="5" rx="2.5" fill="#FFFFFF" fillOpacity="0.3" />
        </g>
      </g>

      {/* 6. Perimeter guide ticks & orbital micro-accents */}
      <g>
        <line
          x1="390"
          y1="14"
          x2="390"
          y2="46"
          stroke="#FFFFFF"
          strokeOpacity="0.34"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <line
          x1="390"
          y1="432"
          x2="390"
          y2="466"
          stroke="#FFFFFF"
          strokeOpacity="0.32"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        {/* Orbital beads */}
        <circle cx="634" cy="74" r="4" fill="#D3FC38" fillOpacity="0.78" />
        <circle cx="140" cy="404" r="3.5" fill="#FF986D" fillOpacity="0.74" />
        <circle cx="718" cy="138" r="2.8" fill="#FFFFFF" fillOpacity="0.65" />
        <circle cx="52" cy="242" r="2.8" fill="#CFA8FF" fillOpacity="0.85" />

        {/* Subtle diamond sparks */}
        <polygon
          points="178,26 182,32 178,38 174,32"
          fill="#FFFFFF"
          fillOpacity="0.58"
        />
        <polygon
          points="608,438 612,444 608,450 604,444"
          fill="#D3FC38"
          fillOpacity="0.68"
        />
        <polygon
          points="750,322 753,327 750,332 747,327"
          fill="#FF986D"
          fillOpacity="0.64"
        />
      </g>
    </svg>
  );
}
