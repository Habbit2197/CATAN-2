import { memo } from 'react';
import { HEX50 } from './BiomeArt.tsx';
import { TILE_INSET } from './boardGeometry.ts';
import type { BoardGeometry, HexGeo } from './boardGeometry.ts';

/**
 * Foam, embers and the lights of «Noche de Obsidiana». Like the rest of the sea, they are
 * static drawings whose whole layer moves or fades on the compositor. None is interactive.
 */

/** Scallops of foam that peek out from under the beach and draw back with the swell. */
export const FoamLayer = memo(function FoamLayer({
  geo,
  phase,
}: {
  readonly geo: BoardGeometry;
  readonly phase: 0 | 1;
}) {
  const size = geo.hexSize;
  // Round caps on empty dashes: a string of dots of which the island hides the inner half
  const width = size * (phase === 0 ? 0.3 : 0.4);
  const gap = size * (phase === 0 ? 0.19 : 0.31);
  return (
    <svg viewBox={geo.viewBox} className={`board-layer board-layer-foam foam-phase-${phase}`} pointerEvents="none" aria-hidden="true">
      {geo.coasts.map((coast) => (
        <path
          key={coast.path}
          d={coast.path}
          fill="none"
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={`0 ${gap}`}
        />
      ))}
    </svg>
  );
});

/** Sparks of each phase around the summit: position in the 50-radius space and radius. */
const EMBER_PHASES: readonly (readonly (readonly [x: number, y: number, r: number])[])[] = [
  [[-5, -38, 1.5], [7, -43, 1.1], [1, -30, 1.2]],
  [[3, -40, 1.6], [-8, -32, 1.1], [10, -34, 1.2]],
  [[-2, -44, 1.2], [6, -32, 1.5], [-11, -40, 1]],
];

/** Sparks rising from the volcanoes that can erupt with the next roll, in three waves. */
export const EmberLayers = memo(function EmberLayers({
  geo,
  volcanoKey,
  isFever,
}: {
  readonly geo: BoardGeometry;
  /** Ids of the volcanoes separated by spaces, so that the memo holds between renders. */
  readonly volcanoKey: string;
  /** Every spark during Fiebre Volcánica; otherwise one less, except on the rich volcanoes. */
  readonly isFever: boolean;
}) {
  return EMBER_PHASES.map((embers, phase) => (
    <svg
      key={phase}
      viewBox={geo.viewBox}
      className={`board-layer board-fx-embers ember-phase-${phase}`}
      pointerEvents="none"
      aria-hidden="true"
    >
      {volcanoKey.split(' ').map((id) => {
        const hex = geo.hexById[id];
        if (!hex) return null;
        const sparks = embers.slice(0, isFever || hex.isRich ? 3 : 2);
        return (
          <g key={id} data-embers={id} transform={`translate(${hex.cx} ${hex.cy}) scale(${geo.hexSize / 50})`}>
            {sparks.map(([x, y, r]) => (
              <g key={x}>
                <circle cx={x} cy={y} r={r * 2.4} fill="#ff6a1f" opacity="0.28" />
                <circle cx={x} cy={y} r={r} fill="#ffc46b" />
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  ));
});

/* -------------------------------------------------------------------------- */
/* Noche de Obsidiana                                                         */
/* -------------------------------------------------------------------------- */

/** Torch of a tile, clear of its number and of the pieces on its border. */
const TORCH = { x: 30, y: 9 } as const;
const FLAME_HEIGHT = 12;

const hasTorch = (hex: HexGeo) => hex.surface === 'land' && !hex.isIslet;
const getTorchX = (hex: HexGeo) => (hex.variant === 1 ? -TORCH.x : TORCH.x);

export function NightDefs() {
  return (
    <>
      <radialGradient id="ob-torch-pool" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffb45a" stopOpacity="0.62" />
        <stop offset="55%" stopColor="#e07b2c" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#c25a1c" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="ob-window-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffdf95" stopOpacity="0.85" />
        <stop offset="50%" stopColor="#ffb14a" stopOpacity="0.36" />
        <stop offset="100%" stopColor="#ff9a2e" stopOpacity="0" />
      </radialGradient>
    </>
  );
}

/** Darkness over the art of a tile, with the light of its torch. Under the number token. */
export function NightTile({ hex }: { readonly hex: HexGeo }) {
  const x = getTorchX(hex);
  return (
    <g data-night-tile={hex.id}>
      <polygon points={HEX50} fill="#0a1436" opacity={hasTorch(hex) ? 0.56 : 0.42} />
      {hasTorch(hex) && (
        <>
          <g clipPath="url(#ob-hex-clip)">
            <ellipse cx={x} cy={TORCH.y} rx="38" ry="33" fill="url(#ob-torch-pool)" />
          </g>
          <g transform={`translate(${x} ${TORCH.y})`}>
            <ellipse cx="1.500" cy="0.500" rx="4" ry="1.300" fill="#05070c" opacity="0.5" />
            <path d="M0 0V-8" stroke="#3b2414" strokeWidth="1.900" strokeLinecap="round" />
            <path d="M-2.200 -8.500H2.200L1.300 -6H-1.300Z" fill="#8d6a3a" />
            <path d="M0 -17C3.400 -13.500 3.500 -10.500 1.900 -8.600H-1.900C-3.500 -10.500 -2.600 -13 0 -17Z" fill="#ff8a2b" />
            <path d="M0 -13.500C1.700 -11.500 1.700 -10 0.900 -8.800H-0.900C-1.700 -10 -1.500 -11.300 0 -13.500Z" fill="#fff0b4" />
          </g>
        </>
      )}
    </g>
  );
}

/** Light that the lit windows of a building throw around it, in piece units. */
export function WindowGlow({ hexSize }: { readonly hexSize: number }) {
  return (
    <g transform={`scale(${hexSize / 64})`} pointerEvents="none" data-window-glow="">
      <ellipse cy="-1" rx="31" ry="24" fill="url(#ob-window-glow)" />
    </g>
  );
}

/** Halos of the torches and of a lantern on every dock, flickering together. */
export const TorchLightLayer = memo(function TorchLightLayer({ geo }: { readonly geo: BoardGeometry }) {
  const scale = (geo.hexSize * TILE_INSET) / 50;
  return (
    <svg viewBox={geo.viewBox} className="board-layer board-fx-torches" pointerEvents="none" aria-hidden="true">
      <defs>
        <radialGradient id="ob-torch-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe3a0" stopOpacity="0.7" />
          <stop offset="35%" stopColor="#ffa63f" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#ff8a2b" stopOpacity="0" />
        </radialGradient>
      </defs>
      {geo.hexes.filter(hasTorch).map((hex) => (
        <circle
          key={hex.id}
          cx={hex.cx + getTorchX(hex) * scale}
          cy={hex.cy + (TORCH.y - FLAME_HEIGHT) * scale}
          r={17 * scale}
          fill="url(#ob-torch-halo)"
        />
      ))}
      {geo.ports.map((port) => (
        <circle key={port.id} cx={port.bx} cy={port.by} r={20 * scale} fill="url(#ob-torch-halo)" />
      ))}
    </svg>
  );
});
