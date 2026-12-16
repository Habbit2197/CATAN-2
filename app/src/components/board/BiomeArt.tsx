import { memo } from 'react';
import type { JSX } from 'react';
import type { TerrainType } from '../../core/types.ts';

/**
 * Hand-drawn biome illustrations in a normalized space: a pointy-top hex of
 * radius 50 centred on the origin. Light comes from the top-left, so every
 * volume has a lit left face and a shaded right face and casts its shadow
 * down-right. The centre (r ≈ 18) is kept calm for the number token.
 */

export const HEX50 = '0,-50 43.3,-25 43.3,25 0,50 -43.3,25 -43.3,-25';
const HEX50_TOP_EDGES = 'M-43.3,25 L-43.3,-25 L0,-50 L43.3,-25';
const HEX50_BOTTOM_EDGES = 'M43.3,-25 L43.3,25 L0,50 L-43.3,25';

interface BiomePalette {
  readonly light: string;
  readonly mid: string;
  readonly dark: string;
  /** Left (lit) and right (shaded) faces of the tile's cardboard-thick side wall. */
  readonly wallLit: string;
  readonly wallShade: string;
}

export const BIOME_PALETTE: Readonly<Record<TerrainType, BiomePalette>> = {
  wood: { light: '#5f8f45', mid: '#3d6b34', dark: '#22422a', wallLit: '#5a4128', wallShade: '#3b2a1a' },
  sheep: { light: '#b4cf78', mid: '#8bb05a', dark: '#5f853d', wallLit: '#6b5332', wallShade: '#4a3922' },
  wheat: { light: '#f0cf72', mid: '#d9a843', dark: '#a8762a', wallLit: '#7a5a2c', wallShade: '#56401f' },
  brick: { light: '#d98a5a', mid: '#b8613a', dark: '#7f3c22', wallLit: '#6e3a22', wallShade: '#4a2616' },
  ore: { light: '#a9a8a0', mid: '#7d7d78', dark: '#4f5052', wallLit: '#55524c', wallShade: '#3a3834' },
  desert: { light: '#6b5f57', mid: '#463d38', dark: '#272221', wallLit: '#3e3530', wallShade: '#28211e' },
};

/** Shared <defs> for biome art. Rendered once per board. */
export const BiomeDefs = memo(function BiomeDefs() {
  return (
    <>
      <clipPath id="ob-hex-clip" clipPathUnits="userSpaceOnUse">
        <polygon points={HEX50} />
      </clipPath>

      {(Object.keys(BIOME_PALETTE) as TerrainType[]).map((terrain) => {
        const pal = BIOME_PALETTE[terrain];
        return (
          <radialGradient
            key={terrain}
            id={`ob-biome-${terrain}`}
            cx="-14"
            cy="-22"
            r="78"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={pal.light} />
            <stop offset="55%" stopColor={pal.mid} />
            <stop offset="100%" stopColor={pal.dark} />
          </radialGradient>
        );
      })}

      {/* Ambient occlusion: darkens the tile rim where it meets its neighbours */}
      <radialGradient id="ob-tile-ao" cx="0" cy="0" r="52" gradientUnits="userSpaceOnUse">
        <stop offset="62%" stopColor="#000" stopOpacity="0" />
        <stop offset="100%" stopColor="#120a04" stopOpacity="0.42" />
      </radialGradient>

      <pattern id="ob-tex-grass" width="7" height="7" patternUnits="userSpaceOnUse">
        <path d="M1 6 l0.8 -2.6 M4.6 6.6 l-0.6 -2.4 M5.8 3 l0.7 -2" stroke="#f4f9dc" strokeWidth="0.5" opacity="0.32" strokeLinecap="round" />
        <circle cx="2.8" cy="2" r="0.45" fill="#2f4a1c" opacity="0.35" />
      </pattern>

      <pattern id="ob-tex-forest" width="9" height="9" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="3" r="1.2" fill="#14301b" opacity="0.4" />
        <circle cx="6.5" cy="7" r="0.9" fill="#a9c77d" opacity="0.18" />
      </pattern>

      <pattern id="ob-tex-rows" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
        <rect width="6" height="2.6" fill="#fff3c4" opacity="0.28" />
        <rect y="4.4" width="6" height="0.8" fill="#8a5a17" opacity="0.3" />
      </pattern>

      <pattern id="ob-tex-clay" width="16" height="7" patternUnits="userSpaceOnUse">
        <path d="M0 3.5 q4 -1.6 8 0 t8 0" fill="none" stroke="#f4c9a4" strokeWidth="0.55" opacity="0.32" />
        <path d="M0 6.2 q4 -1.2 8 0 t8 0" fill="none" stroke="#5c2814" strokeWidth="0.5" opacity="0.3" />
      </pattern>

      <pattern id="ob-tex-rock" width="12" height="12" patternUnits="userSpaceOnUse">
        <path d="M1 3 l3 1.4 l1.6 -2 M7 9 l2.2 -1 l1.8 1.6 M3 10 l1 -2" fill="none" stroke="#2b2a28" strokeWidth="0.55" opacity="0.4" strokeLinecap="round" />
        <path d="M8 2.6 l2 0.4" stroke="#eceae3" strokeWidth="0.45" opacity="0.3" strokeLinecap="round" />
      </pattern>

      <pattern id="ob-tex-ash" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="1.5" cy="2" r="0.45" fill="#b9aca2" opacity="0.28" />
        <circle cx="5.5" cy="6" r="0.35" fill="#0b0909" opacity="0.5" />
        <path d="M3 5 q1.2 -0.8 2.4 0" fill="none" stroke="#857870" strokeWidth="0.4" opacity="0.3" />
      </pattern>
    </>
  );
});

/* -------------------------------------------------------------------------- */
/* Shared props                                                               */
/* -------------------------------------------------------------------------- */

interface Placed {
  readonly x: number;
  readonly y: number;
  readonly k: number;
}

function sortByY<T extends Placed>(items: readonly T[], flip: boolean): T[] {
  return items
    .map((item) => (flip ? { ...item, x: -item.x } : item))
    .sort((a, b) => a.y - b.y);
}

function GroundShadow({ rx, ry, dx = 3.2, dy = 1.2 }: { readonly rx: number; readonly ry: number; readonly dx?: number; readonly dy?: number }) {
  return <ellipse cx={dx} cy={dy} rx={rx} ry={ry} fill="#0d1408" opacity="0.38" />;
}

/* -------------------------------------------------------------------------- */
/* Forest (wood)                                                              */
/* -------------------------------------------------------------------------- */

function Conifer({ x, y, k }: Placed) {
  const tiers: readonly [number, number, number][] = [
    [-13, -1, 9.5],
    [-19, -6.5, 7.6],
    [-25, -12, 5.6],
  ];
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={8.5} ry={2.6} />
      <rect x="-1.2" y="-4" width="2.4" height="5" rx="0.6" fill="#4a2e17" />
      {tiers.map(([top, bottom, half]) => (
        <g key={top}>
          <path d={`M0 ${top} L${half} ${bottom} Q0 ${bottom + 1.6} ${-half} ${bottom} Z`} fill="#1f4426" />
          <path d={`M0 ${top} L0 ${bottom + 0.8} Q${-half * 0.5} ${bottom + 1.2} ${-half} ${bottom} Z`} fill="#3b7a3e" />
        </g>
      ))}
      <path d="M-0.6 -23.6 L-2.4 -20.4" stroke="#b7dc95" strokeWidth="0.8" strokeLinecap="round" opacity="0.75" />
    </g>
  );
}

function Broadleaf({ x, y, k }: Placed) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={9.5} ry={3} />
      <path d="M-1.4 1 L-0.9 -8 L0.9 -8 L1.4 1 Z" fill="#5a3a1e" />
      <circle cx="3.6" cy="-11" r="6" fill="#1e4a28" />
      <circle cx="0" cy="-14" r="8.2" fill="#2c5f30" />
      <circle cx="-2.6" cy="-16.2" r="5.6" fill="#4b8a45" />
      <circle cx="-4" cy="-18" r="2.4" fill="#9ccc7a" opacity="0.55" />
      <circle cx="4.2" cy="-9" r="3.4" fill="#173a20" opacity="0.7" />
    </g>
  );
}

const FOREST_LAYOUT: readonly (Placed & { readonly kind: 'c' | 'b' })[] = [
  { x: -21, y: -28, k: 0.95, kind: 'c' },
  { x: 3, y: -35, k: 1.05, kind: 'c' },
  { x: 24, y: -24, k: 0.9, kind: 'b' },
  { x: -8, y: -20, k: 0.7, kind: 'b' },
  { x: 15, y: -14, k: 0.62, kind: 'c' },
  { x: -34, y: -4, k: 0.85, kind: 'b' },
  { x: 34, y: -1, k: 0.95, kind: 'c' },
  { x: -29, y: 20, k: 1, kind: 'c' },
  { x: 30, y: 23, k: 0.85, kind: 'b' },
  { x: -13, y: 36, k: 0.9, kind: 'b' },
  { x: 12, y: 38, k: 1, kind: 'c' },
];

function ForestArt({ flip }: { readonly flip: boolean }) {
  return (
    <g>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-forest)" />
      <path d="M-30 6 q8 -4 16 0 q-6 5 -16 0Z M18 10 q7 -3 14 0 q-5 4 -14 0Z" fill="#6a9a48" opacity="0.4" />
      {sortByY(FOREST_LAYOUT, flip).map((t, i) =>
        t.kind === 'c' ? <Conifer key={i} {...t} /> : <Broadleaf key={i} {...t} />,
      )}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Pasture (sheep)                                                            */
/* -------------------------------------------------------------------------- */

function Sheep({ x, y, k }: Placed) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={6.8} ry={1.9} dx={2.4} dy={0.8} />
      <rect x="-3.6" y="-2.6" width="1.3" height="3.2" rx="0.5" fill="#2a2522" />
      <rect x="2" y="-2.6" width="1.3" height="3.2" rx="0.5" fill="#2a2522" />
      <circle cx="-3" cy="-5" r="3.5" fill="#e9e4d6" />
      <circle cx="0.4" cy="-6.6" r="4.1" fill="#f6f2e6" />
      <circle cx="3.2" cy="-4.8" r="3.4" fill="#ddd6c4" />
      <circle cx="-0.2" cy="-3.6" r="3.6" fill="#e7e1d2" />
      <circle cx="-1.6" cy="-8.2" r="1.7" fill="#ffffff" opacity="0.9" />
      <ellipse cx="6.3" cy="-6.4" rx="2.3" ry="1.9" fill="#2d2724" />
      <ellipse cx="5.6" cy="-7.9" rx="1.1" ry="0.6" fill="#2d2724" transform="rotate(-25 5.6 -7.9)" />
      <circle cx="6.9" cy="-6.8" r="0.35" fill="#f2efe6" />
    </g>
  );
}

function GrassTuft({ x, y, k }: Placed) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${k})`}
      d="M-2 0 q0.4 -3 -0.8 -4.6 M0 0 q0 -3.4 0.6 -5.2 M2 0 q-0.2 -2.6 1.4 -4"
      stroke="#4f7a2c"
      strokeWidth="0.9"
      fill="none"
      strokeLinecap="round"
    />
  );
}

const PASTURE_SHEEP: readonly Placed[] = [
  { x: -23, y: -22, k: 1 },
  { x: 19, y: -30, k: 0.85 },
  { x: -31, y: 17, k: 1.05 },
  { x: 27, y: 19, k: 0.95 },
  { x: 2, y: -38, k: 0.75 },
];

function PastureArt({ flip }: { readonly flip: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g>
      <path d="M-50 -8 Q-22 -28 6 -12 T50 -14 L50 50 L-50 50 Z" fill="#d6e8a2" opacity="0.32" transform={`scale(${s} 1)`} />
      <path d="M-50 20 Q-16 6 20 20 T50 16 L50 50 L-50 50 Z" fill="#4a6e2c" opacity="0.22" transform={`scale(${s} 1)`} />
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-grass)" />
      {/* Dry-stone wall winding through the pasture */}
      <g transform={`scale(${s} 1)`}>
        <path d="M-40 31 Q-22 26 -8 33 T22 38" fill="none" stroke="#5c5444" strokeWidth="3.4" strokeLinecap="round" opacity="0.55" />
        <path d="M-40 30 Q-22 25 -8 32 T22 37" fill="none" stroke="#bdb39c" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="2.6 1.2" />
      </g>
      {[
        { x: -12, y: -26, k: 1 },
        { x: 30, y: -6, k: 0.9 },
        { x: -36, y: 2, k: 0.9 },
        { x: 10, y: 28, k: 1 },
        { x: 34, y: 34, k: 0.8 },
      ].map((t, i) => (
        <GrassTuft key={i} {...t} x={t.x * s} />
      ))}
      {[[-18, 8, '#f4e27a'], [24, -16, '#f7f3ea'], [-6, 42, '#e9a7b6'], [38, 6, '#f4e27a']].map(([x, y, c], i) => (
        <circle key={i} cx={(x as number) * s} cy={y as number} r="1.1" fill={c as string} />
      ))}
      {sortByY(PASTURE_SHEEP, flip).map((t, i) => (
        <Sheep key={i} {...t} />
      ))}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Wheat fields                                                               */
/* -------------------------------------------------------------------------- */

function Sheaf({ x, y, k }: Placed) {
  const stalks = [-4.6, -2.2, 0, 2.2, 4.6];
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={6.2} ry={1.9} dx={2.6} dy={0.8} />
      {stalks.map((dx) => (
        <line key={dx} x1={dx * 0.3} y1="0" x2={dx} y2="-13" stroke="#a5741f" strokeWidth="0.9" strokeLinecap="round" />
      ))}
      {stalks.map((dx) => (
        <ellipse
          key={`e${dx}`}
          cx={dx}
          cy="-14.6"
          rx="1.5"
          ry="3.3"
          fill={dx < 0 ? '#fbe39a' : '#e7bb52'}
          stroke="#9a6716"
          strokeWidth="0.45"
          transform={`rotate(${dx * 3} ${dx} -14.6)`}
        />
      ))}
      <rect x="-2.6" y="-6.6" width="5.2" height="1.7" rx="0.6" fill="#7a4a16" />
    </g>
  );
}

const WHEAT_SHEAVES: readonly Placed[] = [
  { x: -25, y: -22, k: 1 },
  { x: 23, y: -25, k: 0.95 },
  { x: -31, y: 21, k: 1 },
  { x: 29, y: 19, k: 0.95 },
  { x: 0, y: -34, k: 0.85 },
];

function WheatArt({ flip }: { readonly flip: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-rows)" />
      {/* Patchwork of fields */}
      <path d="M-50 -6 L-6 -50 L8 -50 L-50 8 Z" fill="#c78f2e" opacity="0.32" transform={`scale(${s} 1)`} />
      <path d="M10 50 L50 10 L50 24 L24 50 Z" fill="#fff0b8" opacity="0.28" transform={`scale(${s} 1)`} />
      {/* Farm track */}
      <path
        d="M-44 30 Q-14 18 4 34 T30 50"
        fill="none"
        stroke="#9c6b2c"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.7"
        transform={`scale(${s} 1)`}
      />
      <path
        d="M-44 29.4 Q-14 17.4 4 33.4 T30 49.4"
        fill="none"
        stroke="#e2bb76"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.8"
        transform={`scale(${s} 1)`}
      />
      {sortByY(WHEAT_SHEAVES, flip).map((t, i) => (
        <Sheaf key={i} {...t} />
      ))}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Clay hills (brick)                                                         */
/* -------------------------------------------------------------------------- */

function BrickStack({ x, y, k }: Placed) {
  const brick = (bx: number, by: number) => (
    <g key={`${bx}:${by}`}>
      <polygon points={`${bx + 6},${by} ${bx + 8.4},${by - 1.5} ${bx + 8.4},${by - 4.3} ${bx + 6},${by - 2.8}`} fill="#6e2a14" />
      <rect x={bx} y={by - 2.8} width="6" height="2.8" fill="#b4502a" />
      <polygon points={`${bx},${by - 2.8} ${bx + 2.4},${by - 4.3} ${bx + 8.4},${by - 4.3} ${bx + 6},${by - 2.8}`} fill="#e08a5a" />
      <line x1={bx} y1={by - 2.8} x2={bx + 6} y2={by - 2.8} stroke="#f6d3b8" strokeWidth="0.3" opacity="0.7" />
    </g>
  );
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={11} ry={3} dx={5} dy={0.6} />
      {[brick(-9, 0), brick(-3, 0), brick(3, 0)]}
      {[brick(-6, -2.8), brick(0, -2.8)]}
      {brick(-3, -5.6)}
    </g>
  );
}

function ClayPit({ flip }: { readonly flip: boolean }) {
  const cx = flip ? -7 : 7;
  return (
    <g>
      <ellipse cx={cx + 2} cy={-20} rx="27" ry="12.5" fill="#5c2614" opacity="0.4" />
      <ellipse cx={cx} cy={-23} rx="26" ry="11.5" fill="#d78250" />
      <ellipse cx={cx} cy={-23.6} rx="20" ry="8.4" fill="#6d2a15" />
      <ellipse cx={cx} cy={-22.2} rx="18.4" ry="6.8" fill="#b35a32" />
      <ellipse cx={cx} cy={-22.4} rx="12" ry="4.6" fill="#622512" />
      <ellipse cx={cx} cy={-21.4} rx="10.4" ry="3.5" fill="#a24c27" />
      <path d={`M${cx - 26} -23 A26 11.5 0 0 1 ${cx + 10} -34`} fill="none" stroke="#f6c39c" strokeWidth="0.9" opacity="0.7" />
      {/* Ladder into the pit */}
      <g stroke="#4a2a12" strokeWidth="0.8">
        <line x1={cx + 8} y1={-29} x2={cx + 5} y2={-20} />
        <line x1={cx + 11} y1={-28.4} x2={cx + 8} y2={-19.4} />
        <line x1={cx + 7.4} y1={-26.6} x2={cx + 10.4} y2={-26} />
        <line x1={cx + 6.4} y1={-23.4} x2={cx + 9.4} y2={-22.8} />
      </g>
    </g>
  );
}

function ClayArt({ flip }: { readonly flip: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-clay)" />
      {/* Rolling clay hills */}
      <path d="M-50 12 Q-30 -4 -12 10 Q4 22 24 8 Q38 0 50 6 L50 50 L-50 50 Z" fill="#8a3f20" opacity="0.32" transform={`scale(${s} 1)`} />
      <path d="M-50 11 Q-30 -5 -12 9" fill="none" stroke="#f0b48a" strokeWidth="0.9" opacity="0.6" transform={`scale(${s} 1)`} />
      <ClayPit flip={flip} />
      <BrickStack x={-30 * s} y={21} k={0.95} />
      <BrickStack x={26 * s} y={27} k={0.85} />
      {[[-6, 38, 2.2], [36, 6, 1.6], [-38, -6, 1.8]].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x * s} ${y})`}>
          <ellipse cx="1" cy="0.8" rx={r + 0.6} ry={r * 0.5} fill="#3a1a0c" opacity="0.4" />
          <ellipse cx="0" cy="0" rx={r} ry={r * 0.7} fill="#c96d42" />
          <ellipse cx={-r * 0.3} cy={-r * 0.25} rx={r * 0.4} ry={r * 0.25} fill="#f0b18a" />
        </g>
      ))}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Stone quarry & mountains (ore)                                             */
/* -------------------------------------------------------------------------- */

function Mountain({ x, y, w, h, snow = true }: { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly snow?: boolean }) {
  const peakX = x + w * 0.06;
  const peakY = y - h;
  return (
    <g>
      <ellipse cx={x + w * 0.28} cy={y + 1.2} rx={w * 1.05} ry={h * 0.12} fill="#1d1c1a" opacity="0.35" />
      <polygon points={`${x - w},${y} ${peakX},${peakY} ${x + w},${y}`} fill="#545552" />
      <polygon points={`${x - w},${y} ${peakX},${peakY} ${x + w * 0.18},${y}`} fill="#a19f97" />
      <polyline
        points={`${x - w * 0.4},${y - h * 0.32} ${x - w * 0.18},${y - h * 0.46} ${x - w * 0.06},${y - h * 0.36}`}
        fill="none"
        stroke="#6f6d66"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      {snow && (
        <>
          <polygon
            points={`${peakX - w * 0.3},${peakY + h * 0.36} ${peakX},${peakY} ${peakX + w * 0.32},${peakY + h * 0.38} ${peakX + w * 0.14},${peakY + h * 0.3} ${peakX - w * 0.04},${peakY + h * 0.42} ${peakX - w * 0.16},${peakY + h * 0.3}`}
            fill="#e6e3da"
          />
          <polygon
            points={`${peakX},${peakY} ${peakX + w * 0.32},${peakY + h * 0.38} ${peakX + w * 0.14},${peakY + h * 0.3} ${peakX + w * 0.05},${peakY + h * 0.36}`}
            fill="#b9b6ad"
          />
        </>
      )}
    </g>
  );
}

function StoneBlocks({ x, y, k }: Placed) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={9} ry={2.4} dx={4} dy={0.4} />
      <polygon points="-7,0 1,0 1,-5 -7,-5" fill="#8e8c85" />
      <polygon points="1,0 4,-2 4,-7 1,-5" fill="#5b5a55" />
      <polygon points="-7,-5 -4,-7 4,-7 1,-5" fill="#c9c6bc" />
      <polygon points="-3,-5 3,-5 3,-9.5 -3,-9.5" fill="#999790" />
      <polygon points="3,-5 5.2,-6.4 5.2,-10.9 3,-9.5" fill="#62615c" />
      <polygon points="-3,-9.5 -0.8,-10.9 5.2,-10.9 3,-9.5" fill="#d5d2c8" />
    </g>
  );
}

function OreArt({ flip }: { readonly flip: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-rock)" />
      <g transform={`scale(${s} 1)`}>
        <Mountain x={-24} y={-12} w={15} h={22} />
        <Mountain x={25} y={-10} w={14} h={19} />
        <Mountain x={1} y={-18} w={20} h={28} />
        {/* Quarry terrace cut into the slope */}
        <path d="M-40 22 L-22 14 L-8 20 L-8 26 L-22 21 L-40 29 Z" fill="#6a6964" />
        <path d="M-40 22 L-22 14 L-8 20" fill="none" stroke="#d2cfc5" strokeWidth="0.9" />
      </g>
      <StoneBlocks x={28 * s} y={26} k={1} />
      <StoneBlocks x={-4 * s} y={40} k={0.75} />
      {/* Obsidian veins glinting in the rock */}
      {[[-31, 30], [16, 34], [38, 10]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x * s} ${y})`}>
          <polygon points="0,-4 2.2,0 0,2.2 -2,0" fill="#1a1719" />
          <polygon points="0,-4 -2,0 0,0.4" fill="#5d5660" />
          <circle cx="-0.6" cy="-1.8" r="0.5" fill="#f4efe6" />
        </g>
      ))}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/* Volcanic obsidian desert                                                   */
/* -------------------------------------------------------------------------- */

function AshDune({ x, y, w, h }: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }) {
  return (
    <g>
      <path d={`M${x - w} ${y} Q${x - w * 0.35} ${y - h * 1.1} ${x + w * 0.05} ${y - h} Q${x + w * 0.5} ${y - h * 0.7} ${x + w} ${y} Z`} fill="#2c2523" />
      <path d={`M${x - w} ${y} Q${x - w * 0.35} ${y - h * 1.1} ${x + w * 0.05} ${y - h} Q${x - w * 0.05} ${y - h * 0.4} ${x + w * 0.2} ${y} Z`} fill="#6e625a" />
      <path d={`M${x - w * 0.62} ${y - h * 0.72} Q${x - w * 0.3} ${y - h * 1.05} ${x + w * 0.05} ${y - h}`} fill="none" stroke="#a39488" strokeWidth="0.8" />
    </g>
  );
}

function ObsidianShard({ x, y, k }: Placed) {
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <GroundShadow rx={6} ry={1.6} dx={3} dy={0.4} />
      <polygon points="-4,0 -2,-9 1,-12 3,-6 4,0" fill="#0f0d10" />
      <polygon points="-4,0 -2,-9 1,-12 -0.4,-4 -1,0" fill="#3b343d" />
      <polygon points="1,-12 3,-6 1.4,-5" fill="#1d191e" />
      <path d="M-1.8 -8.4 L0.4 -11" stroke="#e9e2ef" strokeWidth="0.6" strokeLinecap="round" opacity="0.85" />
      <polygon points="4,0 6,-5 8,0" fill="#151216" />
      <polygon points="4,0 6,-5 5.6,0" fill="#4a424c" />
    </g>
  );
}

function DesertArt({ flip }: { readonly flip: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g>
      <rect x="-50" y="-50" width="100" height="100" fill="url(#ob-tex-ash)" />
      <g transform={`scale(${s} 1)`}>
        <AshDune x={-14} y={-18} w={24} h={11} />
        <AshDune x={22} y={-4} w={18} h={8} />
        <AshDune x={-22} y={20} w={20} h={9} />
        {/* Cooling lava fissure */}
        <path d="M6 18 q5 4 2 9 q6 3 4 10" fill="none" stroke="#2a1410" strokeWidth="3" strokeLinecap="round" />
        <path d="M6 18 q5 4 2 9 q6 3 4 10" fill="none" stroke="#c2532a" strokeWidth="1.1" strokeLinecap="round" opacity="0.75" />
        <path d="M6.2 18.6 q4.4 3.6 1.8 8.4" fill="none" stroke="#f2a65a" strokeWidth="0.45" strokeLinecap="round" opacity="0.8" />
      </g>
      {sortByY(
        [
          { x: 28, y: -24, k: 1 },
          { x: -32, y: -2, k: 0.85 },
          { x: 30, y: 30, k: 0.9 },
          { x: -8, y: 40, k: 0.7 },
        ],
        flip,
      ).map((t, i) => (
        <ObsidianShard key={i} {...t} />
      ))}
      {/* Fumarole wisp */}
      <path
        d={`M${-2 * s} -30 q-3 -4 0 -7 q3 -3 0 -7`}
        fill="none"
        stroke="#d8cfc6"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.35"
      />
    </g>
  );
}

const BIOME_ART: Readonly<Record<TerrainType, (props: { readonly flip: boolean }) => JSX.Element>> = {
  wood: ForestArt,
  sheep: PastureArt,
  wheat: WheatArt,
  brick: ClayArt,
  ore: OreArt,
  desert: DesertArt,
};

/**
 * Raised top face of one tile: base gradient, illustration, ambient occlusion
 * and the light/dark bevel strokes. Drawn in the normalized 50-radius space.
 */
const CORNERS50 = HEX50.split(' ').map((p) => p.split(',').map(Number));
/** Light of each chamfered side, clockwise from the upper right. The sun stands at the upper left. */
const BEVEL_SIDES: readonly (readonly [fill: string, opacity: number])[] = [
  ['#fff3d6', 0.26],
  ['#1a0f05', 0.2],
  ['#1a0f05', 0.46],
  ['#1a0f05', 0.3],
  ['#fff3d6', 0.24],
  ['#fff3d6', 0.46],
];
const BEVEL_INSET = 0.925;

/** Chamfered rim that turns a flat hexagon into a thick wooden tile. */
export const TileBevel = memo(function TileBevel() {
  return (
    <g>
      {BEVEL_SIDES.map(([fill, opacity], i) => {
        const [ax, ay] = CORNERS50[i];
        const [bx, by] = CORNERS50[(i + 1) % 6];
        const inner = [bx, by, ax, ay].map((n) => +(n * BEVEL_INSET).toFixed(2));
        return <path key={i} d={`M${ax} ${ay}L${bx} ${by}L${inner[0]} ${inner[1]}L${inner[2]} ${inner[3]}Z`} fill={fill} opacity={opacity} />;
      })}
      <path d={HEX50_TOP_EDGES} fill="none" stroke="#fff6dd" strokeOpacity="0.55" strokeWidth="0.8" strokeLinejoin="round" transform="scale(0.985)" />
      <path d={HEX50_BOTTOM_EDGES} fill="none" stroke="#1a0f05" strokeOpacity="0.35" strokeWidth="0.9" strokeLinejoin="round" transform={`scale(${BEVEL_INSET})`} />
    </g>
  );
});

export const BiomeTileFace = memo(function BiomeTileFace({
  terrain,
  flip,
}: {
  readonly terrain: TerrainType;
  readonly flip: boolean;
}) {
  const Art = BIOME_ART[terrain];
  return (
    <g>
      <g clipPath="url(#ob-hex-clip)">
        <polygon points={HEX50} fill={`url(#ob-biome-${terrain})`} />
        <Art flip={flip} />
        <polygon points={HEX50} fill="url(#ob-tile-ao)" />
      </g>
      <polygon points={HEX50} fill="none" stroke="#1c1309" strokeOpacity="0.55" strokeWidth="0.9" strokeLinejoin="round" />
    </g>
  );
});
