import { memo } from 'react';
import { getProbabilityPips, isRedNumber } from '../../core/hexMath.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import { RESOURCE_META } from '../resourceMeta.ts';
import type { PortGeo } from './boardGeometry.ts';

/**
 * Physical 2.5D pieces. Each one is drawn around its anchor (vertex, edge
 * midpoint or hex centre) in "piece units" scaled by `k = hexSize / 64`.
 * Shadows fall down-right, matching the board lighting.
 */

/** Shared <defs> used by pieces, tokens and ports. */
export const PieceDefs = memo(function PieceDefs() {
  return (
    <>
      <radialGradient id="ob-soft-shadow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#05070c" stopOpacity="0.55" />
        <stop offset="70%" stopColor="#05070c" stopOpacity="0.22" />
        <stop offset="100%" stopColor="#05070c" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="ob-gloss" x1="0" y1="0" x2="0.7" y2="1">
        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
        <stop offset="45%" stopColor="#ffffff" stopOpacity="0.08" />
        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="ob-token-face" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#fbf3dd" />
        <stop offset="70%" stopColor="#eedcb3" />
        <stop offset="100%" stopColor="#d9c08d" />
      </linearGradient>
      <radialGradient id="ob-token-aura" cx="50%" cy="50%" r="50%">
        <stop offset="55%" stopColor="#b3122b" stopOpacity="0.5" />
        <stop offset="100%" stopColor="#b3122b" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="ob-hull" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#5b3a22" />
        <stop offset="100%" stopColor="#24150b" />
      </linearGradient>
      <linearGradient id="ob-sail-crimson" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#c23845" />
        <stop offset="100%" stopColor="#6e1520" />
      </linearGradient>
      <linearGradient id="ob-canvas" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#fbf2dc" />
        <stop offset="100%" stopColor="#d9c7a0" />
      </linearGradient>
      <linearGradient id="ob-plank" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#b98551" />
        <stop offset="100%" stopColor="#7d5430" />
      </linearGradient>
    </>
  );
});

/* -------------------------------------------------------------------------- */
/* Number token                                                               */
/* -------------------------------------------------------------------------- */

export const NumberToken = memo(function NumberToken({
  token,
  hexSize,
}: {
  readonly token: number;
  readonly hexSize: number;
}) {
  const red = isRedNumber(token);
  const pips = getProbabilityPips(token);
  const radius = hexSize * 0.3;
  const pipRadius = Math.max(1.5, hexSize * 0.026);
  const pipSpacing = Math.max(4, hexSize * 0.07);
  const pipStartX = -((pips - 1) * pipSpacing) / 2;
  const ink = red ? '#a3122a' : '#2a1f14';
  const thickness = hexSize * 0.035;

  return (
    <g pointerEvents="none">
      {red && <circle r={radius * 1.55} fill="url(#ob-token-aura)" />}
      <ellipse
        cx={hexSize * 0.045}
        cy={hexSize * 0.07}
        rx={radius * 1.08}
        ry={radius * 1.02}
        fill="url(#ob-soft-shadow)"
      />
      {/* Cardboard edge */}
      <circle cy={thickness} r={radius} fill="#8d6a3a" />
      <circle r={radius} fill="url(#ob-token-face)" stroke={red ? '#8d1024' : '#a88757'} strokeWidth="1.3" />
      <circle r={radius - 2.6} fill="none" stroke={red ? '#a3122a' : '#7a5a2c'} strokeOpacity="0.32" strokeWidth="0.8" />
      <path
        d={`M ${-radius * 0.62} ${-radius * 0.5} A ${radius * 0.82} ${radius * 0.82} 0 0 1 ${radius * 0.62} ${-radius * 0.5}`}
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.75"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <text
        y={-radius * 0.1}
        textAnchor="middle"
        dominantBaseline="central"
        fill={ink}
        fontSize={hexSize * (red ? 0.3 : 0.27)}
        fontWeight={800}
        fontFamily="'Cormorant Garamond', 'Iowan Old Style', Georgia, serif"
      >
        {token}
      </text>
      <g transform={`translate(0 ${radius * 0.5})`}>
        {Array.from({ length: pips }, (_, idx) => (
          <circle key={idx} cx={pipStartX + idx * pipSpacing} r={pipRadius} fill={ink} />
        ))}
      </g>
    </g>
  );
});

/* -------------------------------------------------------------------------- */
/* Ports: wooden pier + sail banner with the exchange rate                    */
/* -------------------------------------------------------------------------- */

export const PortDock = memo(function PortDock({
  port,
  hexSize,
}: {
  readonly port: PortGeo;
  readonly hexSize: number;
}) {
  const k = hexSize / 64;
  const { a, b, bx, by, nx, ny } = port;
  const meta = port.resource ? RESOURCE_META[port.resource] : null;
  const angle = (Math.atan2(ny, nx) * 180) / Math.PI;
  // Planks from each coast vertex to the dock platform.
  const walkway = (from: { x: number; y: number }, key: string) => {
    const len = Math.hypot(bx - from.x, by - from.y);
    const ang = (Math.atan2(by - from.y, bx - from.x) * 180) / Math.PI;
    const planks = Math.max(3, Math.floor(len / (5.2 * k)));
    return (
      <g key={key} transform={`translate(${from.x} ${from.y}) rotate(${ang})`}>
        <rect x={1.5 * k} y={1.5 * k} width={len} height={6 * k} rx={1.2 * k} fill="#06121c" opacity="0.35" />
        {[0.25, 0.75].map((t) => (
          <rect key={t} x={len * t - 1.1 * k} y={-0.5 * k} width={2.2 * k} height={6.6 * k} fill="#3a2616" />
        ))}
        <rect x="0" y={-3 * k} width={len} height={6 * k} rx={1 * k} fill="#5c3c22" />
        {Array.from({ length: planks }, (_, i) => (
          <rect
            key={i}
            x={(i * len) / planks + 0.4 * k}
            y={-3 * k}
            width={len / planks - 0.8 * k}
            height={6 * k}
            fill="url(#ob-plank)"
          />
        ))}
      </g>
    );
  };

  const sailW = 27 * k;
  const sailH = 32 * k;
  const ratioColor = port.ratio === 2 ? '#7a1b12' : '#2a2014';

  return (
    <g pointerEvents="none">
      {walkway(a, 'a')}
      {walkway(b, 'b')}
      {/* Dock platform */}
      <g transform={`translate(${bx} ${by}) rotate(${angle})`}>
        <rect x={-6 * k} y={-7 * k} width={14 * k} height={14 * k} rx={1.5 * k} fill="#06121c" opacity="0.35" transform={`translate(${2 * k} ${2.5 * k})`} />
        <rect x={-7 * k} y={-7 * k} width={14 * k} height={14 * k} rx={1.5 * k} fill="#5c3c22" />
        {[-4.6, -1.5, 1.6, 4.7].map((y) => (
          <rect key={y} x={-6.4 * k} y={(y - 1.3) * k} width={12.8 * k} height={2.6 * k} fill="url(#ob-plank)" />
        ))}
        {[[-7, -7], [7, -7], [-7, 7], [7, 7]].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x * k} cy={y * k} r={1.7 * k} fill="#2e1d10" stroke="#c9a253" strokeWidth={0.5 * k} />
        ))}
      </g>
      {/* Mast + sail banner, always upright so the rate stays readable */}
      <g transform={`translate(${bx} ${by})`}>
        <ellipse cx={4 * k} cy={1.5 * k} rx={5 * k} ry={1.6 * k} fill="#05070c" opacity="0.3" />
        <line x1="0" y1={2 * k} x2="0" y2={-sailH - 6 * k} stroke="#3b2414" strokeWidth={1.8 * k} strokeLinecap="round" />
        <path
          d={`M${1 * k} ${-sailH - 4 * k} Q${sailW * 0.62} ${-sailH - 6 * k} ${sailW} ${-sailH - 3 * k} L${sailW} ${-5 * k} Q${sailW * 0.6} ${-7.5 * k} ${1 * k} ${-4 * k} Z`}
          fill={meta ? meta.bg.replace(/[\d.]+\)$/, '1)') : 'url(#ob-canvas)'}
          stroke="#2a1a0e"
          strokeWidth={0.8 * k}
          transform={`translate(${-sailW * 0.5} 0)`}
        />
        <path
          d={`M${1 * k} ${-sailH - 4 * k} Q${sailW * 0.62} ${-sailH - 6 * k} ${sailW} ${-sailH - 3 * k}`}
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.45"
          strokeWidth={0.8 * k}
          transform={`translate(${-sailW * 0.5} 0)`}
        />
        {/* Pennant */}
        <path d={`M0 ${-sailH - 6 * k} l${7 * k} ${1.6 * k} l${-7 * k} ${1.8 * k} Z`} fill={meta ? meta.color : '#c9a253'} />
        <g transform={`translate(${0.5 * k} ${-sailH * 0.5 - 6 * k})`}>
          {meta ? (
            <>
              <rect x={-sailW * 0.42} y={-sailH * 0.42} width={sailW * 0.84} height={sailH * 0.86} rx={2 * k} fill="#fbf2dc" opacity="0.92" />
              <g transform={`translate(${-8.5 * k} ${-sailH * 0.4})`}>
                <ResourceIcon resource={port.resource!} size={17 * k} />
              </g>
              <text
                y={sailH * 0.24}
                textAnchor="middle"
                dominantBaseline="central"
                fill={ratioColor}
                fontSize={12 * k}
                fontWeight={800}
                fontFamily="'Cormorant Garamond', Georgia, serif"
              >
                2:1
              </text>
            </>
          ) : (
            <>
              <text
                y={-1 * k}
                textAnchor="middle"
                dominantBaseline="central"
                fill={ratioColor}
                fontSize={13 * k}
                fontWeight={800}
                fontFamily="'Cormorant Garamond', Georgia, serif"
              >
                3:1
              </text>
              <text y={9.5 * k} textAnchor="middle" dominantBaseline="central" fill="#6b5a3e" fontSize={5.4 * k} fontWeight={700} letterSpacing={0.4 * k}>
                CUALQUIERA
              </text>
            </>
          )}
        </g>
      </g>
    </g>
  );
});

/* -------------------------------------------------------------------------- */
/* Player pieces                                                              */
/* -------------------------------------------------------------------------- */

export const Road3D = memo(function Road3D({
  x1,
  y1,
  x2,
  y2,
  color,
  hexSize,
  ghost = false,
}: {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly color: string;
  readonly hexSize: number;
  readonly ghost?: boolean;
}) {
  const k = hexSize / 64;
  // Shorten so the beam sits between the vertices without covering buildings.
  const t = 0.16;
  const ax = x1 + (x2 - x1) * t;
  const ay = y1 + (y2 - y1) * t;
  const bx = x2 - (x2 - x1) * t;
  const by = y2 - (y2 - y1) * t;
  const width = 6.4 * k;
  const thick = 3 * k;
  const line = (dx: number, dy: number, stroke: string, w: number, opacity = 1) => (
    <line
      x1={ax + dx}
      y1={ay + dy}
      x2={bx + dx}
      y2={by + dy}
      stroke={stroke}
      strokeWidth={w}
      strokeLinecap="round"
      opacity={opacity}
    />
  );
  return (
    <g pointerEvents="none">
      {!ghost && <g className="piece-shadow-drop">{line(3.4 * k, 5 * k, '#05070c', width + 1.5 * k, 0.4)}</g>}
      <g className={ghost ? undefined : 'piece-drop'}>
        {line(0, thick, color, width)}
        {line(0, thick, '#000000', width, 0.42)}
        {line(0, 0, '#0b0f17', width + 1.2 * k, 0.9)}
        {line(0, -0.4 * k, color, width)}
        {line(0, -1.6 * k, '#ffffff', 1.6 * k, 0.55)}
        {line(0, 1.4 * k, '#000000', 0.7 * k, 0.25)}
      </g>
    </g>
  );
});

function PieceShadow({ k, rx, ry }: { readonly k: number; readonly rx: number; readonly ry: number }) {
  return (
    <g className="piece-shadow-drop">
      <ellipse cx={4 * k} cy={6.5 * k} rx={rx * k} ry={ry * k} fill="url(#ob-soft-shadow)" />
    </g>
  );
}

export const Settlement3D = memo(function Settlement3D({
  color,
  hexSize,
  ghost = false,
}: {
  readonly color: string;
  readonly hexSize: number;
  readonly ghost?: boolean;
}) {
  const k = hexSize / 64;
  return (
    <g pointerEvents="none" transform={`scale(${k})`}>
      {!ghost && <PieceShadow k={1} rx={13} ry={5} />}
      <g className={ghost ? undefined : 'piece-drop'}>
        {/* Base plinth */}
        <polygon points="-10,6 0,10 10,5.5 0,1.5" fill="#0b0f17" opacity="0.85" />
        {/* Shaded right wall */}
        <polygon points="0,8 9,4 9,-3 0,1" fill={color} />
        <polygon points="0,8 9,4 9,-3 0,1" fill="#000" opacity="0.38" />
        {/* Lit front wall */}
        <polygon points="-9,4 0,8 0,1 -9,-3" fill={color} />
        <polygon points="-9,4 0,8 0,1 -9,-3" fill="#fff" opacity="0.1" />
        {/* Door + window glow */}
        <path d="M-5.6 6.4 L-5.6 3 Q-4.4 1.8 -3.2 3 L-3.2 7.3 Z" fill="#1a0f07" opacity="0.8" />
        <rect x="3.2" y="0.6" width="2.4" height="2.4" fill="#ffd98a" opacity="0.85" transform="skewY(-24)" />
        {/* Roof: lit slope + shaded slope */}
        <polygon points="-10.2,-3 -3.2,-12 0.8,-10.4 0,1" fill={color} />
        <polygon points="-10.2,-3 -3.2,-12 0.8,-10.4 0,1" fill="url(#ob-gloss)" />
        <polygon points="0,1 0.8,-10.4 10,-3.6 9,-3" fill={color} />
        <polygon points="0,1 0.8,-10.4 10,-3.6 9,-3" fill="#000" opacity="0.25" />
        <line x1="-3.2" y1="-12" x2="0.8" y2="-10.4" stroke="#fff" strokeOpacity="0.7" strokeWidth="0.9" strokeLinecap="round" />
        {/* Chimney */}
        <polygon points="4,-8 6,-8.8 6,-12.4 4,-11.6" fill={color} />
        <polygon points="4,-8 6,-8.8 6,-12.4 4,-11.6" fill="#000" opacity="0.3" />
        {/* Outline for legibility on any biome */}
        <path d="M-10.2 -3 L-3.2 -12 L0.8 -10.4 L10 -3.6 L9 4 L0 8 L-9 4 Z" fill="none" stroke="#0b0f17" strokeWidth="0.9" strokeLinejoin="round" opacity="0.8" />
      </g>
    </g>
  );
});

export const City3D = memo(function City3D({
  color,
  hexSize,
  ghost = false,
}: {
  readonly color: string;
  readonly hexSize: number;
  readonly ghost?: boolean;
}) {
  const k = hexSize / 64;
  return (
    <g pointerEvents="none" transform={`scale(${k})`}>
      {!ghost && <PieceShadow k={1} rx={17} ry={6} />}
      <g className={ghost ? undefined : 'piece-drop'}>
        <polygon points="-13,7 1,12 14,6 0,2" fill="#0b0f17" opacity="0.85" />
        {/* Hall: right (shaded) and front (lit) */}
        <polygon points="1,10 13,5 13,-3 1,2" fill={color} />
        <polygon points="1,10 13,5 13,-3 1,2" fill="#000" opacity="0.38" />
        <polygon points="-12,5 1,10 1,2 -12,-3" fill={color} />
        <polygon points="-12,5 1,10 1,2 -12,-3" fill="#fff" opacity="0.1" />
        <polygon points="-12,-3 -5,-9 13,-3 1,2" fill={color} />
        <polygon points="-12,-3 -5,-9 13,-3 1,2" fill="url(#ob-gloss)" />
        <polygon points="-5,-9 7,-5 13,-3" fill="#000" opacity="0.18" />
        {/* Windows */}
        {[-9, -5.4].map((x) => (
          <rect key={x} x={x} y="4" width="2" height="2.6" fill="#ffd98a" opacity="0.9" transform="skewY(21)" />
        ))}
        {/* Tower */}
        <polygon points="-3,-1 3,-3.4 3,-17 -3,-14.6" fill={color} />
        <polygon points="-3,-1 3,-3.4 3,-17 -3,-14.6" fill="#fff" opacity="0.08" />
        <polygon points="3,-3.4 6.5,-1.6 6.5,-15.2 3,-17" fill={color} />
        <polygon points="3,-3.4 6.5,-1.6 6.5,-15.2 3,-17" fill="#000" opacity="0.38" />
        {/* Crenellations */}
        <path d="M-3 -14.6 L-3 -16.6 L-1.2 -17.3 L-1.2 -15.3 L0.6 -16 L0.6 -18 L3 -19 L3 -17 L6.5 -15.2 L6.5 -17.2" fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="-0.8" y="-11" width="1.8" height="2.6" fill="#ffd98a" opacity="0.9" transform="skewY(-21)" />
        {/* Banner in the player colour */}
        <line x1="1.8" y1="-18.6" x2="1.8" y2="-27" stroke="#2a1a0e" strokeWidth="0.9" />
        <path d="M1.8 -27 L9 -25.3 L1.8 -23.4 Z" fill={color} stroke="#0b0f17" strokeWidth="0.5" />
        <path d="M-12 -3 L-5 -9 L13 -3 L13 5 L1 10 L-12 5 Z" fill="none" stroke="#0b0f17" strokeWidth="0.9" strokeLinejoin="round" opacity="0.8" />
      </g>
    </g>
  );
});

export const Corsair3D = memo(function Corsair3D({ hexSize }: { readonly hexSize: number }) {
  const k = hexSize / 60;
  return (
    <g pointerEvents="none" transform={`scale(${k})`}>
      <g className="piece-shadow-drop">
        <ellipse cx="5" cy="13" rx="19" ry="6" fill="url(#ob-soft-shadow)" />
      </g>
      <g className="piece-drop">
        {/* Hull with lit port side and shaded starboard */}
        <path d="M-17 3 Q-14 12 -2 13 Q12 12 17 1 L2 4 Z" fill="url(#ob-hull)" stroke="#0b0705" strokeWidth="0.9" />
        <path d="M-17 3 Q-14 12 -2 13 L-2 6 Z" fill="#7a5233" opacity="0.6" />
        <path d="M-16 3 L2 4 L17 1 L15 -1 L1 1.6 L-14 1 Z" fill="#8a5a32" stroke="#2a1a0e" strokeWidth="0.6" />
        <path d="M-14 6.4 Q-2 9.4 15 4.4" fill="none" stroke="#c9a253" strokeWidth="0.9" />
        {/* Masts */}
        <line x1="-3" y1="2" x2="-3" y2="-23" stroke="#3b2414" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="8" y1="1.5" x2="8" y2="-15" stroke="#3b2414" strokeWidth="1.4" strokeLinecap="round" />
        {/* Billowing crimson sails: lit left half, shaded right half */}
        <path d="M-12 -20 Q-3 -23 6 -20 Q8 -12 6 -4 Q-3 -6 -12 -4 Q-14 -12 -12 -20 Z" fill="url(#ob-sail-crimson)" stroke="#2a0a0e" strokeWidth="0.8" />
        <path d="M-12 -20 Q-9 -12 -12 -4 Q-14 -12 -12 -20 Z" fill="#fff" opacity="0.18" />
        <path d="M3 -13 Q8 -15 13 -13 Q14 -8 13 -3 Q8 -4 3 -3 Q2 -8 3 -13 Z" fill="url(#ob-sail-crimson)" stroke="#2a0a0e" strokeWidth="0.7" />
        {/* Skull emblem */}
        <circle cx="-3" cy="-13" r="2.6" fill="#f2e8d2" />
        <circle cx="-3.9" cy="-13.4" r="0.6" fill="#2a0a0e" />
        <circle cx="-2.1" cy="-13.4" r="0.6" fill="#2a0a0e" />
        <path d="M-4.6 -9.6 L-1.4 -11.4 M-4.6 -11.4 L-1.4 -9.6" stroke="#f2e8d2" strokeWidth="0.8" />
        <path d="M-3 -23 L4 -21.6 L-3 -20 Z" fill="#111" />
        <path d="M-12 -20 Q-3 -23 6 -20" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="0.8" />
      </g>
    </g>
  );
});
