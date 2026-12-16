import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getVertexPips, isLandVertex } from '../core/hexMath.ts';
import type { DiscoveryEvent, EnclaveType, GameBoard } from '../core/types.ts';
import { useAmbience } from '../utils/ambience.ts';
import {
  EmberLayers,
  FoamLayer,
  NightDefs,
  NightTile,
  TorchLightLayer,
  WindowGlow,
} from './board/AtmosphereLayers.tsx';
import { BIOME_PALETTE, BiomeDefs, BiomeTileFace, TileBevel } from './board/BiomeArt.tsx';
import {
  City3D,
  Corsair3D,
  Enclave3D,
  NumberToken,
  PieceDefs,
  PortDock,
  Road3D,
  Settlement3D,
  Ship3D,
} from './board/BoardPieces.tsx';
import {
  buildBoardGeometry,
  getBoardSignature,
  pointsToString,
  SHADOW_VECTOR,
  TILE_DEPTH,
  TILE_INSET,
  TILE_WALL,
} from './board/boardGeometry.ts';
import type { BoardGeometry, CoastGeo, HexGeo } from './board/boardGeometry.ts';
import { ChartTable, CompassRose } from './board/ChartTable.tsx';
import { isDragGesture, resolveClickTarget } from './board/pointerTargets.ts';
import type { HitTarget } from './board/pointerTargets.ts';
import { ResourceFloats } from './board/ResourceFloats.tsx';
import type { ResourceFlightItem, ResourceFloatItem } from './board/ResourceFloats.tsx';
import { FogTileFace, IsletTileFace, RichPlaque, ScenarioDefs, SeaTileFace } from './board/ScenarioTiles.tsx';
import { GameIcon } from './hud/GameIcons.tsx';

export type BoardSelection =
  | { readonly kind: 'hex'; readonly id: string }
  | { readonly kind: 'vertex'; readonly id: string }
  | { readonly kind: 'edge'; readonly id: string };

export type BuildMode = 'road' | 'ship' | 'settlement' | 'city' | null;

export interface PlacedBuilding {
  readonly color: string;
  readonly isCity: boolean;
  /** Trade of a citadel in «Islas de Obsidiana». */
  readonly enclave?: EnclaveType;
  /** Owner id, used to send production chips into the viewer's own hand. */
  readonly ownerId?: string;
}

/** Semi-transparent preview of a piece awaiting confirmation. */
export interface GhostPiece {
  readonly kind: 'vertex' | 'edge';
  readonly id: string;
  readonly piece: Exclude<BuildMode, null>;
  readonly color: string;
}

/** Resources leave the hexes once the dice have settled. */
const PRODUCTION_DELAY_MS = 520;
/** Lets the mist lift before the resource of a new tile takes off. */
const DISCOVERY_DELAY_MS = 450;

export interface HexBoardProps {
  readonly board: GameBoard;
  readonly hexSize?: number;
  readonly activeElement?: BoardSelection | null;
  readonly highlightedHexIds?: readonly string[];
  readonly highlightPulseKey?: number;
  readonly buildMode?: BuildMode;
  readonly legalVertexIds?: readonly string[];
  readonly legalEdgeIds?: readonly string[];
  readonly legalHexIds?: readonly string[];
  readonly roads?: Readonly<Record<string, string>>;
  /** Ships of «Rutas y Corsarios» by edge, with the colour of their owner. */
  readonly ships?: Readonly<Record<string, string>>;
  readonly settlements?: Readonly<Record<string, PlacedBuilding>>;
  /** Cards that the building on a vertex collects from a tile that comes up. */
  readonly getYield?: (hexId: string, vertexId: string) => number;
  /** Off behind the menus, where the board is only scenery. */
  readonly enableNavigation?: boolean;
  /** Fiebre Volcánica: the volcanoes throw more embers. */
  readonly isVolcanicFever?: boolean;
  /** Adds the choice of day or night to the controls of the board. */
  readonly onOpenAmbience?: () => void;
  /** Latest tiles cleared of fog: their mist lifts and their resource flies to the finder. */
  readonly discovery?: DiscoveryEvent | null;
  /** Spot recommended by the guided match. */
  readonly guide?: BoardSelection | null;
  /** Player whose production chips fly into the HUD hand. */
  readonly viewerPlayerId?: string | null;
  /** Pending placement shown as a ghost piece (mobile confirmation step). */
  readonly ghost?: GhostPiece | null;
  /** Colour for hover previews in build mode (desktop). */
  readonly ghostColor?: string;
  readonly onSelectElement?: (selection: BoardSelection | null) => void;
  readonly onHoverElement?: (selection: BoardSelection | null) => void;
}

interface ViewportTransform {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

type GestureState =
  | { readonly mode: 'idle' }
  | {
      readonly mode: 'pan';
      readonly startX: number;
      readonly startY: number;
      readonly originX: number;
      readonly originY: number;
      moved: boolean;
    }
  | {
      readonly mode: 'pinch';
      readonly startDist: number;
      readonly startMidX: number;
      readonly startMidY: number;
      readonly originScale: number;
      readonly originX: number;
      readonly originY: number;
    };

const MIN_SCALE = 0.75;
const MAX_SCALE = 2.8;
/** Above this many targets (opening settlements) only the focused spot shows a ghost. */
const MAX_IDLE_GHOSTS = 16;
const EMPTY_IDS: readonly string[] = [];
/** Joins id lists into memo keys; ids themselves may contain '|' (edge ids do). */
const KEY_SEPARATOR = '\n';
const EMPTY_ROADS: Readonly<Record<string, string>> = {};
const EMPTY_BUILDINGS: Readonly<Record<string, PlacedBuilding>> = {};
const NO_YIELD = () => 0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampPan(
  x: number,
  y: number,
  scale: number,
): { readonly x: number; readonly y: number } {
  const limit = 260 * scale;
  return {
    x: clamp(x, -limit, limit),
    y: clamp(y, -limit, limit),
  };
}

function insetCorners(hex: HexGeo, factor: number): { x: number; y: number }[] {
  return hex.corners.map((c) => ({
    x: (c.x - hex.cx) * factor,
    y: (c.y - hex.cy) * factor,
  }));
}

/** Surf and beaches follow the shape of their own island. */
function scaleCoast({ cx, cy }: CoastGeo, factor: number): string {
  return `translate(${cx} ${cy}) scale(${factor}) translate(${-cx} ${-cy})`;
}

/* -------------------------------------------------------------------------- */
/* Static layers (memoized: never re-render on pan, zoom, hover or game state) */
/* -------------------------------------------------------------------------- */

/** Table-top frame, ocean, nautical chart lines and compass rose. */
const SeaBaseLayer = memo(function SeaBaseLayer({ geo }: { readonly geo: BoardGeometry }) {
  const r = geo.oceanRadius;
  const frame = geo.hexSize * 0.3;
  const rhumbs = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
  const ticks = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);
  const rivets = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
  const rose = { x: -r * 0.66, y: r * 0.66, size: geo.hexSize * 0.5 };

  return (
    <svg viewBox={geo.viewBox} className="board-layer board-layer-sea" pointerEvents="none" aria-hidden="true">
      <defs>
        <radialGradient id="ob-ocean" cx="50%" cy="46%" r="55%">
          <stop offset="0%" stopColor="#2f7b86" />
          <stop offset="45%" stopColor="#205c70" />
          <stop offset="80%" stopColor="#163f56" />
          <stop offset="100%" stopColor="#0d2a3d" />
        </radialGradient>
        <radialGradient id="ob-moonlight" cx="30%" cy="20%" r="52%">
          <stop offset="0%" stopColor="#cfe0ff" stopOpacity="0.5" />
          <stop offset="40%" stopColor="#7c9bd8" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#7c9bd8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ob-brass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#e2c27a" />
          <stop offset="30%" stopColor="#a8823e" />
          <stop offset="55%" stopColor="#d7b465" />
          <stop offset="80%" stopColor="#7d5f2a" />
          <stop offset="100%" stopColor="#b8924a" />
        </linearGradient>
        <radialGradient id="ob-table-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="78%" stopColor="#000" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <pattern id="ob-sea-ripples" width="26" height="18" patternUnits="userSpaceOnUse">
          <path d="M2 6 q3 -2.4 6 0 M14 14 q3 -2.4 6 0" fill="none" stroke="#cfe9ea" strokeWidth="0.7" opacity="0.16" strokeLinecap="round" />
        </pattern>
      </defs>

      {/* Round table: wide screens lay the chart on a larger one (ChartTable) */}
      <g className="sea-round-table">
        {/* Contact shadow on the table */}
        <circle cx={geo.hexSize * 0.12} cy={geo.hexSize * 0.22} r={r + frame * 1.9} fill="url(#ob-table-shadow)" />

        {/* Aged brass frame */}
        <circle r={r + frame} fill="url(#ob-brass)" />
        <circle r={r + frame - 1.5} fill="none" stroke="#f6e2a8" strokeOpacity="0.45" strokeWidth="1" />
        <circle r={r + 2.5} fill="none" stroke="#3b2a10" strokeWidth="3" />
        {rivets.map((a) => (
          <g key={a} transform={`translate(${Math.cos(a) * (r + frame * 0.55)} ${Math.sin(a) * (r + frame * 0.55)})`}>
            <circle r="2.3" fill="#6b4f20" />
            <circle cx="-0.6" cy="-0.6" r="1.3" fill="#f3dd9c" opacity="0.85" />
          </g>
        ))}

        {/* Ocean */}
        <circle r={r} fill="url(#ob-ocean)" />
        {/* Moonlight: the stylesheet only lights it at night */}
        <circle className="sea-moonlight" r={r} fill="url(#ob-moonlight)" opacity="0" />
        <circle r={r} fill="url(#ob-sea-ripples)" />
      </g>

      {/* Chart graduation ring */}
      <circle r={r - 7} fill="none" stroke="#e9d9ad" strokeOpacity="0.35" strokeWidth="0.8" />
      {ticks.map((a, i) => (
        <line
          key={a}
          x1={Math.cos(a) * (r - 7)}
          y1={Math.sin(a) * (r - 7)}
          x2={Math.cos(a) * (r - (i % 6 === 0 ? 15 : 11))}
          y2={Math.sin(a) * (r - (i % 6 === 0 ? 15 : 11))}
          stroke="#e9d9ad"
          strokeOpacity="0.4"
          strokeWidth={i % 6 === 0 ? 1.1 : 0.6}
        />
      ))}

      {/* Rhumb lines of a portolan chart */}
      <g className="sea-rose">
        {rhumbs.map((a, i) => (
          <line
            key={a}
            x1={rose.x}
            y1={rose.y}
            x2={rose.x + Math.cos(a) * r * 2.2}
            y2={rose.y + Math.sin(a) * r * 2.2}
            stroke={i % 2 === 0 ? '#e9d9ad' : '#9ec9c7'}
            strokeOpacity={i % 2 === 0 ? 0.16 : 0.1}
            strokeWidth="0.7"
            clipPath="url(#ob-ocean-clip)"
          />
        ))}
      </g>
      <clipPath id="ob-ocean-clip">
        <circle r={r - 7} />
      </clipPath>

      {/* Compass rose */}
      <g className="sea-rose" transform={`translate(${rose.x} ${rose.y})`} opacity="0.85">
        <CompassRose size={rose.size} />
      </g>
    </svg>
  );
});

/** Small wavelets drifting on the open sea (animated on the compositor). */
const WaveletLayer = memo(function WaveletLayer({ geo }: { readonly geo: BoardGeometry }) {
  const wavelets = useMemo(() => {
    const items: { x: number; y: number; s: number }[] = [];
    const inner = geo.islandRadius + geo.hexSize * 0.55;
    const outer = geo.oceanRadius - geo.hexSize * 0.3;
    for (let i = 0; i < 34; i++) {
      const angle = i * 2.39996;
      const t = ((i * 0.618) % 1) * 0.85 + 0.08;
      const radius = inner + (outer - inner) * t;
      items.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, s: 0.7 + ((i * 37) % 10) / 20 });
    }
    return items;
  }, [geo]);

  return (
    <svg viewBox={geo.viewBox} className="board-layer board-layer-wavelets" pointerEvents="none" aria-hidden="true">
      {wavelets.map((w, i) => (
        <path
          key={i}
          transform={`translate(${w.x} ${w.y}) scale(${w.s})`}
          d="M-7 0 q3.5 -3.4 7 0 t7 0"
          fill="none"
          stroke="#e3f3f1"
          strokeOpacity="0.42"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
});

/** A ring of surf following the coastline, expanding and fading out. */
const SwellLayer = memo(function SwellLayer({
  geo,
  phase,
}: {
  readonly geo: BoardGeometry;
  readonly phase: 0 | 1;
}) {
  return (
    <svg
      viewBox={geo.viewBox}
      className={`board-layer board-layer-swell swell-phase-${phase}`}
      aria-hidden="true"
    >
      {geo.coasts.map((coast) => (
        <path
          key={coast.path}
          d={coast.path}
          fill="none"
          stroke="#e7f6f3"
          strokeOpacity="0.55"
          strokeWidth={geo.hexSize * 0.045}
          strokeLinejoin="round"
          transform={scaleCoast(coast, 1.07)}
        />
      ))}
    </svg>
  );
});

/** Shallows around each island, apart from it so that the foam breaks in between. */
const ShoalLayer = memo(function ShoalLayer({
  geo,
  isNight,
}: {
  readonly geo: BoardGeometry;
  readonly isNight: boolean;
}) {
  const size = geo.hexSize;
  return (
    <svg viewBox={geo.viewBox} className="board-layer board-layer-shoal" pointerEvents="none" aria-hidden="true">
      {/* Lagoons lie on their island; the open sea goes under shores and docks */}
      {geo.isArchipelago && <TilesLayer geo={geo} isSea isNight={isNight} />}
      {geo.coasts.map(({ path }) => (
        <g key={path}>
          <path className="coast-shoal" d={path} fill="#3f8f8c" stroke="#3f8f8c" strokeWidth={size * 0.62} strokeLinejoin="round" opacity="0.5" />
          <path className="coast-shallow" d={path} fill="#5aa9a0" stroke="#5aa9a0" strokeWidth={size * 0.4} strokeLinejoin="round" opacity="0.55" />
        </g>
      ))}
    </svg>
  );
});

/** Island slab: beach, cliff thickness and dark soil between tiles. */
const IslandBaseLayer = memo(function IslandBaseLayer({ geo }: { readonly geo: BoardGeometry }) {
  const size = geo.hexSize;
  const cliff = size * TILE_DEPTH * 1.9;
  return (
    <g pointerEvents="none">
      {geo.coasts.map((coast) => (
        <IslandBase key={coast.path} coast={coast} size={size} cliff={cliff} />
      ))}
    </g>
  );
});

function IslandBase({
  coast,
  size,
  cliff,
}: {
  readonly coast: CoastGeo;
  readonly size: number;
  readonly cliff: number;
}) {
  return (
    <g>
      <path
        d={coast.path}
        fill="none"
        stroke="#f4f1e4"
        strokeOpacity="0.5"
        strokeWidth="1.4"
        strokeLinejoin="round"
        strokeDasharray="7 5"
        transform={scaleCoast(coast, 1.035)}
      />
      {/* Shadow cast on the sea, in two steps: a blur would be computed again on every zoom */}
      {[
        [0.34, 0.16, 0.2],
        [0.24, 0.1, 0.28],
      ].map(([spread, offset, opacity]) => (
        <path
          key={spread}
          d={coast.path}
          fill="#03101b"
          stroke="#03101b"
          strokeWidth={size * spread}
          strokeLinejoin="round"
          opacity={opacity}
          transform={`translate(${size * offset} ${cliff + size * offset})`}
        />
      ))}
      {/* Cliff thickness under the island */}
      <path
        d={coast.path}
        fill="#4a3623"
        stroke="#4a3623"
        strokeWidth={size * 0.2}
        strokeLinejoin="round"
        transform={`translate(${size * SHADOW_VECTOR.x} ${cliff})`}
      />
      {/* Beach */}
      <path className="coast-beach" d={coast.path} fill="#d8c08b" stroke="#d8c08b" strokeWidth={size * 0.2} strokeLinejoin="round" />
      <path className="coast-rim" d={coast.path} fill="none" stroke="#f3e5bd" strokeWidth={size * 0.05} strokeLinejoin="round" transform={scaleCoast(coast, 1.012)} />
      {/* Dark soil visible in the seams between raised tiles (ambient occlusion) */}
      <path d={coast.path} fill="#2a1d12" />
    </g>
  );
}

const PortsLayer = memo(function PortsLayer({ geo }: { readonly geo: BoardGeometry }) {
  return (
    <g pointerEvents="none">
      {geo.ports.map((port) => (
        <PortDock key={port.id} port={port} hexSize={geo.hexSize} />
      ))}
    </g>
  );
});

const TileView = memo(function TileView({
  hex,
  hexSize,
  isNight,
}: {
  readonly hex: HexGeo;
  readonly hexSize: number;
  readonly isNight: boolean;
}) {
  const top = insetCorners(hex, TILE_INSET);
  const depth = hexSize * TILE_WALL;
  const pal = BIOME_PALETTE[hex.surface === 'fog' || hex.isIslet ? 'ore' : hex.terrain];
  const scale = (hexSize * TILE_INSET) / 50;
  const drop = (p: { x: number; y: number }) => ({ x: p.x, y: p.y + depth });
  if (hex.surface === 'sea') {
    return (
      <g transform={`translate(${hex.cx} ${hex.cy}) scale(${hexSize / 50})`}>
        <SeaTileFace />
      </g>
    );
  }
  // Pointy-top corners: 2 = lower-right, 3 = bottom, 4 = lower-left.
  const wallRight = [top[1], top[2], top[3], drop(top[3]), drop(top[2]), drop(top[1])];
  const wallLeft = [top[3], top[4], top[5], drop(top[5]), drop(top[4]), drop(top[3])];

  return (
    <g transform={`translate(${hex.cx} ${hex.cy})`}>
      <polygon
        points={pointsToString(top)}
        fill="#0b0703"
        opacity="0.6"
        transform={`translate(${hexSize * SHADOW_VECTOR.x} ${depth + hexSize * SHADOW_VECTOR.y * 0.6})`}
      />
      <polygon points={pointsToString(wallRight)} fill={pal.wallShade} />
      <polygon points={pointsToString(wallLeft)} fill={pal.wallLit} />
      {/* Worn edge where the wall meets the face */}
      <polyline
        points={pointsToString([top[2], top[3], top[4]].map((p) => ({ x: p.x, y: p.y + hexSize * 0.018 })))}
        fill="none"
        stroke="#f0d9ae"
        strokeOpacity="0.3"
        strokeWidth={hexSize * 0.02}
      />
      {isNight && (
        <path
          d={`M${pointsToString(wallRight)}Z M${pointsToString(wallLeft)}Z`}
          fill="#0a1436"
          opacity="0.5"
        />
      )}
      <polyline
        points={pointsToString([drop(top[1]), drop(top[2]), drop(top[3]), drop(top[4]), drop(top[5])])}
        fill="none"
        stroke="#0b0703"
        strokeOpacity="0.6"
        strokeWidth="1"
      />
      <g transform={`scale(${scale})`}>
        {hex.surface === 'fog' ? (
          <FogTileFace />
        ) : hex.isIslet ? (
          <IsletTileFace />
        ) : (
          <BiomeTileFace terrain={hex.terrain} flip={hex.variant === 1} />
        )}
        <TileBevel />
        {isNight && <NightTile hex={hex} />}
        {hex.isRich && <RichPlaque />}
      </g>
      {hex.token !== null && (
        <g transform={`translate(0 ${hexSize * 0.07})`}>
          <NumberToken token={hex.token} hexSize={hexSize} />
        </g>
      )}
    </g>
  );
});

const TilesLayer = memo(function TilesLayer({
  geo,
  isSea,
  isNight,
}: {
  readonly geo: BoardGeometry;
  readonly isSea: boolean;
  readonly isNight: boolean;
}) {
  return (
    <g pointerEvents="none" opacity={isSea && geo.isArchipelago ? 0.72 : undefined}>
      {geo.hexes
        .filter((hex) => (hex.surface === 'sea') === isSea)
        .map((hex) => (
          <TileView key={hex.id} hex={hex} hexSize={geo.hexSize} isNight={isNight} />
        ))}
    </g>
  );
});

/** One translucent piece standing on a vertex or lying along an edge. */
function GhostShape({
  geo,
  ghost,
}: {
  readonly geo: BoardGeometry;
  readonly ghost: GhostPiece;
}) {
  if (ghost.kind === 'edge') {
    const edge = geo.edges.find((e) => e.id === ghost.id);
    const Route = ghost.piece === 'ship' ? Ship3D : Road3D;
    return edge ? (
      <Route
        x1={edge.a.x}
        y1={edge.a.y}
        x2={edge.b.x}
        y2={edge.b.y}
        color={ghost.color}
        hexSize={geo.hexSize}
        ghost
      />
    ) : null;
  }
  const pos = geo.vertexPos[ghost.id];
  if (!pos) return null;
  const Piece = ghost.piece === 'city' ? City3D : Settlement3D;
  return (
    <g transform={`translate(${pos.x} ${pos.y})`}>
      <Piece color={ghost.color} hexSize={geo.hexSize} ghost />
    </g>
  );
}

/** Faint preview of the armed piece on every legal spot, so touch users see it without hover. */
const IdleGhosts = memo(function IdleGhosts({
  geo,
  idsKey,
  piece,
  color,
}: {
  readonly geo: BoardGeometry;
  readonly idsKey: string;
  readonly piece: GhostPiece['piece'];
  readonly color: string;
}) {
  return (
    <g className="piece-ghost-idle">
      {idsKey.split(KEY_SEPARATOR).map((id) => (
        <GhostShape
          key={id}
          geo={geo}
          ghost={{ kind: piece === 'road' || piece === 'ship' ? 'edge' : 'vertex', id, piece, color }}
        />
      ))}
    </g>
  );
});

/** Pips around every free vertex. Spots too close to another port are faded: nobody can build there. */
const PipsLayer = memo(function PipsLayer({
  geo,
  board,
  settlements,
}: {
  readonly geo: BoardGeometry;
  readonly board: GameBoard;
  readonly settlements: Readonly<Record<string, PlacedBuilding>>;
}) {
  const k = geo.hexSize / 64;
  return (
    <svg viewBox={geo.viewBox} className="board-layer board-fx-pips" pointerEvents="none" aria-hidden="true">
      {geo.vertices
        .filter((v) => !settlements[v.id] && (!board.isArchipelago || isLandVertex(board, board.verticesById[v.id])))
        .map((v) => {
          const { pips, hiddenHexes } = getVertexPips(board, v.id);
          const isBlocked = board.verticesById[v.id].adjacentVertexIds.some((id) => settlements[id]);
          const tier = isBlocked ? 'is-blocked' : pips >= 10 ? 'is-top' : pips >= 7 ? 'is-good' : '';
          return (
            <g key={v.id} transform={`translate(${v.x} ${v.y}) scale(${k})`} className={`pip-mark ${tier}`} data-pips={v.id}>
              <circle r="19" />
              <text textAnchor="middle" dominantBaseline="central" fontSize="21" fontWeight={800}>
                {hiddenHexes === 0 ? pips : pips === 0 ? '?' : `${pips}+`}
              </text>
            </g>
          );
        })}
    </svg>
  );
});

/** Ring and bobbing arrow over the recommended spot. */
function GuideMarker({ geo, guide }: { readonly geo: BoardGeometry; readonly guide: BoardSelection }) {
  let x: number;
  let y: number;
  if (guide.kind === 'vertex') {
    ({ x, y } = geo.vertexPos[guide.id]);
  } else if (guide.kind === 'hex') {
    ({ cx: x, cy: y } = geo.hexById[guide.id]);
  } else {
    const edge = geo.edges.find((e) => e.id === guide.id);
    if (!edge) return null;
    x = (edge.a.x + edge.b.x) / 2;
    y = (edge.a.y + edge.b.y) / 2;
  }
  return (
    <svg viewBox={geo.viewBox} className="board-layer board-fx-guide" pointerEvents="none" aria-hidden="true">
      <g transform={`translate(${x} ${y}) scale(${geo.hexSize / 64})`} data-guide-target={guide.id}>
        <circle r={guide.kind === 'hex' ? 46 : 24} className="guide-ring" />
        <g className="guide-arrow">
          <path d="M0-30 17-54H7v-26H-7v26h-10Z" />
        </g>
      </g>
    </svg>
  );
}

/** Transparent hit targets with delegated events (stable across renders). */
const HitLayer = memo(function HitLayer({
  geo,
  legalVertexKey,
  legalEdgeKey,
  legalHexKey,
  onOver,
  onOut,
}: {
  readonly geo: BoardGeometry;
  readonly legalVertexKey: string;
  readonly legalEdgeKey: string;
  readonly legalHexKey: string;
  readonly onOver: (event: React.PointerEvent<SVGGElement>) => void;
  readonly onOut: (event: React.PointerEvent<SVGGElement>) => void;
}) {
  const legalVertices = useMemo(() => new Set(legalVertexKey.split(KEY_SEPARATOR)), [legalVertexKey]);
  const legalEdges = useMemo(() => new Set(legalEdgeKey.split(KEY_SEPARATOR)), [legalEdgeKey]);
  const legalHexes = useMemo(() => new Set(legalHexKey.split(KEY_SEPARATOR)), [legalHexKey]);
  const k = geo.hexSize / 64;
  return (
    <g className="board-hit-layer" onPointerOver={onOver} onPointerOut={onOut}>
      {geo.hexes.map((hex) => (
        <polygon
          key={hex.id}
          points={hex.points}
          fill="transparent"
          data-hit-kind="hex"
          data-hit-id={hex.id}
          data-legal={legalHexes.has(hex.id) ? 'true' : undefined}
        />
      ))}
      {geo.edges.map((edge) => (
        <line
          key={edge.id}
          x1={edge.a.x}
          y1={edge.a.y}
          x2={edge.b.x}
          y2={edge.b.y}
          stroke="transparent"
          strokeWidth={16 * k}
          strokeLinecap="round"
          data-hit-kind="edge"
          data-hit-id={edge.id}
          data-legal={legalEdges.has(edge.id) ? 'true' : undefined}
        />
      ))}
      {geo.vertices.map((vertex) => (
        <circle
          key={vertex.id}
          cx={vertex.x}
          cy={vertex.y}
          r={14 * k}
          fill="transparent"
          data-hit-kind="vertex"
          data-hit-id={vertex.id}
          data-vertex-hit={vertex.id}
          data-legal={legalVertices.has(vertex.id) ? 'true' : undefined}
        />
      ))}
    </g>
  );
});

/* -------------------------------------------------------------------------- */
/* Board                                                                      */
/* -------------------------------------------------------------------------- */

function readTarget(target: EventTarget | null): HitTarget | null {
  const el = (target as Element | null)?.closest?.('[data-hit-kind]');
  if (!el) return null;
  const kind = el.getAttribute('data-hit-kind');
  const id = el.getAttribute('data-hit-id');
  if (!id || (kind !== 'hex' && kind !== 'edge' && kind !== 'vertex')) return null;
  return { kind, id, isLegal: el.getAttribute('data-legal') === 'true' };
}

export function HexBoard({
  board,
  hexSize = 64,
  activeElement = null,
  highlightedHexIds = EMPTY_IDS,
  highlightPulseKey = 0,
  buildMode = null,
  legalVertexIds,
  legalEdgeIds,
  legalHexIds,
  roads = EMPTY_ROADS,
  ships = EMPTY_ROADS,
  settlements = EMPTY_BUILDINGS,
  getYield = NO_YIELD,
  enableNavigation = true,
  isVolcanicFever = false,
  onOpenAmbience,
  discovery = null,
  guide = null,
  viewerPlayerId = null,
  ghost = null,
  ghostColor,
  onSelectElement,
  onHoverElement,
}: HexBoardProps) {
  const isNight = useAmbience() === 'night';
  const [hovered, setHovered] = useState<BoardSelection | null>(null);
  const [transform, setTransform] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);
  const [showPips, setShowPips] = useState(false);
  const [floats, setFloats] = useState<readonly ResourceFloatItem[]>([]);
  const [flights, setFlights] = useState<readonly ResourceFlightItem[]>([]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mainSvgRef = useRef<SVGSVGElement | null>(null);
  const transformRef = useRef<ViewportTransform>(transform);

  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<GestureState>({ mode: 'idle' });
  const suppressNextClickRef = useRef(false);

  // Geometry only rebuilds when the island layout itself changes.
  const signature = getBoardSignature(board);
  const boardRef = useRef(board);
  boardRef.current = board;
  const geo = useMemo(
    () => buildBoardGeometry(boardRef.current, hexSize),
    [signature, hexSize],
  );

  const currentHighlight = hovered ?? activeElement;
  const highlightedHexSet = useMemo(() => new Set(highlightedHexIds), [highlightedHexIds]);
  const legalVertexSet = useMemo(
    () => (legalVertexIds ? new Set(legalVertexIds) : null),
    [legalVertexIds],
  );
  const legalEdgeSet = useMemo(
    () => (legalEdgeIds ? new Set(legalEdgeIds) : null),
    [legalEdgeIds],
  );
  const legalHexSet = useMemo(
    () => (legalHexIds ? new Set(legalHexIds) : null),
    [legalHexIds],
  );

  const isVertexTarget = useCallback(
    (id: string) =>
      (buildMode === 'settlement' || buildMode === 'city') &&
      (legalVertexSet ? legalVertexSet.has(id) : !settlements[id]),
    [buildMode, legalVertexSet, settlements],
  );
  const isRouteMode = buildMode === 'road' || buildMode === 'ship';
  const isEdgeTarget = useCallback(
    (id: string) =>
      isRouteMode && !roads[id] && !ships[id] && (legalEdgeSet ? legalEdgeSet.has(id) : true),
    [isRouteMode, legalEdgeSet, roads, ships],
  );

  const pulseVertexIds = useMemo(
    () => (buildMode === 'settlement' || buildMode === 'city' ? geo.vertices.filter((v) => isVertexTarget(v.id)) : []),
    [buildMode, geo, isVertexTarget],
  );
  const pulseEdges = useMemo(
    () => (isRouteMode ? geo.edges.filter((e) => isEdgeTarget(e.id)) : []),
    [geo, isEdgeTarget, isRouteMode],
  );
  const pulseHexes = useMemo(
    () => (legalHexSet ? geo.hexes.filter((h) => legalHexSet.has(h.id)) : []),
    [geo, legalHexSet],
  );

  /* ---------------------------- Hover & selection --------------------------- */

  const onHoverRef = useRef(onHoverElement);
  onHoverRef.current = onHoverElement;
  const onSelectRef = useRef(onSelectElement);
  onSelectRef.current = onSelectElement;

  const handleOver = useCallback((event: React.PointerEvent<SVGGElement>) => {
    const next = readTarget(event.target);
    if (!next) return;
    setHovered((prev) =>
      prev?.kind === next.kind && prev.id === next.id ? prev : { kind: next.kind, id: next.id },
    );
    onHoverRef.current?.({ kind: next.kind, id: next.id });
  }, []);

  const handleOut = useCallback((event: React.PointerEvent<SVGGElement>) => {
    const left = readTarget(event.target);
    if (!left) return;
    setHovered((prev) => {
      if (prev?.kind === left.kind && prev.id === left.id) {
        onHoverRef.current?.(null);
        return null;
      }
      return prev;
    });
  }, []);

  /** Spots under the last press and its release; see resolveClickTarget. */
  const pressedRef = useRef<HitTarget | null>(null);
  const releasedRef = useRef<HitTarget | null>(null);

  /** Open sea selects nothing, which puts the armed piece away. */
  const handlePick = (event: React.MouseEvent<SVGSVGElement>) => {
    const picked = resolveClickTarget([
      readTarget(event.target),
      pressedRef.current,
      releasedRef.current,
    ]);
    pressedRef.current = null;
    releasedRef.current = null;
    onSelectRef.current?.(picked && { kind: picked.kind, id: picked.id });
  };

  /* ------------------------------- Pan & zoom ------------------------------- */

  const applyZoom = useCallback((nextScale: number, anchorX = 0, anchorY = 0) => {
    setTransform((prev) => {
      const clampedScale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
      const ratio = clampedScale / prev.scale;
      const rawX = anchorX - (anchorX - prev.x) * ratio;
      const rawY = anchorY - (anchorY - prev.y) * ratio;
      const clamped = clampPan(rawX, rawY, clampedScale);
      return { x: clamped.x, y: clamped.y, scale: clampedScale };
    });
  }, []);

  const resetView = useCallback(() => {
    setTransform({ x: 0, y: 0, scale: 1 });
  }, []);

  useEffect(() => {
    if (!enableNavigation) {
      return;
    }
    const element = viewportRef.current;
    if (!element) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const anchorX = event.clientX - (rect.left + rect.width / 2);
      const anchorY = event.clientY - (rect.top + rect.height / 2);
      const zoomFactor = event.deltaY < 0 ? 1.1 : 0.9;
      applyZoom(transformRef.current.scale * zoomFactor, anchorX, anchorY);
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
    };
  }, [applyZoom, enableNavigation]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    pressedRef.current = readTarget(event.target);
    releasedRef.current = null;
    if (!enableNavigation) {
      return;
    }
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    if ((event.target as HTMLElement).closest('.board-zoom-controls')) {
      return;
    }

    suppressNextClickRef.current = false;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }

    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: 'pan',
        startX: event.clientX,
        startY: event.clientY,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
        moved: false,
      };
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - (rect.left + rect.width / 2);
      const midY = (p1.y + p2.y) / 2 - (rect.top + rect.height / 2);

      gestureRef.current = {
        mode: 'pinch',
        startDist: dist,
        startMidX: midX,
        startMidY: midY,
        originScale: transformRef.current.scale,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
      };
      suppressNextClickRef.current = true;
      setIsDragging(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!enableNavigation || !pointersRef.current.has(event.pointerId)) {
      return;
    }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const gesture = gestureRef.current;
    if (gesture.mode === 'pan' && pointersRef.current.size === 1) {
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (!gesture.moved && isDragGesture(dx, dy)) {
        gesture.moved = true;
        // A mouse let go outside the board must still end the drag
        if (event.pointerType === 'mouse') event.currentTarget.setPointerCapture(event.pointerId);
        suppressNextClickRef.current = true;
        setIsDragging(true);
      }
      if (gesture.moved) {
        const clamped = clampPan(
          gesture.originX + dx,
          gesture.originY + dy,
          transformRef.current.scale,
        );
        setTransform((prev) => ({ ...prev, x: clamped.x, y: clamped.y }));
      }
    } else if (gesture.mode === 'pinch' && pointersRef.current.size >= 2) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      const [p1, p2] = Array.from(pointersRef.current.values());
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2 - (rect.left + rect.width / 2);
      const midY = (p1.y + p2.y) / 2 - (rect.top + rect.height / 2);

      const nextScale = clamp(
        gesture.originScale * (dist / gesture.startDist),
        MIN_SCALE,
        MAX_SCALE,
      );
      const ratio = nextScale / gesture.originScale;
      const rawX = midX - (gesture.startMidX - gesture.originX) * ratio;
      const rawY = midY - (gesture.startMidY - gesture.originY) * ratio;
      const clamped = clampPan(rawX, rawY, nextScale);

      setTransform({ x: clamped.x, y: clamped.y, scale: nextScale });
    }
  };

  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    releasedRef.current = readTarget(event.target);
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size === 0) {
      gestureRef.current = { mode: 'idle' };
      setIsDragging(false);
    } else if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.values());
      gestureRef.current = {
        mode: 'pan',
        startX: remaining.x,
        startY: remaining.y,
        originX: transformRef.current.x,
        originY: transformRef.current.y,
        moved: true,
      };
    }
  };

  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      event.stopPropagation();
      suppressNextClickRef.current = false;
    }
  };

  /* --------------------------- Production feedback -------------------------- */

  const latestForFloatsRef = useRef({ board, settlements, getYield, highlightedHexIds, viewerPlayerId });
  latestForFloatsRef.current = { board, settlements, getYield, highlightedHexIds, viewerPlayerId };
  const lastPulseRef = useRef(highlightPulseKey);

  useEffect(() => {
    if (highlightPulseKey === lastPulseRef.current) return;
    lastPulseRef.current = highlightPulseKey;
    const latest = latestForFloatsRef.current;
    const gains = new Map<string, ResourceFloatItem>();
    const tokens: ResourceFlightItem[] = [];
    for (const hexId of latest.highlightedHexIds) {
      const hex = latest.board.hexesById[hexId];
      if (!hex || hex.terrain === 'desert') continue;
      for (const vertexId of hex.vertexIds) {
        const building = latest.settlements[vertexId];
        if (!building) continue;
        const key = `${vertexId}:${hex.terrain}`;
        const prev = gains.get(key);
        const produced = latest.getYield(hexId, vertexId);
        const amount = (prev?.amount ?? 0) + produced;
        for (let n = 0; building.ownerId && n < produced; n++) {
          tokens.push({
            id: `${highlightPulseKey}:${tokens.length}`,
            hexId,
            resource: hex.terrain,
            color: building.color,
            ownerId: building.ownerId,
            toHand: building.ownerId === latest.viewerPlayerId,
            delayMs: PRODUCTION_DELAY_MS + tokens.length * 80,
          });
        }
        gains.set(key, {
          id: `${highlightPulseKey}:${key}`,
          vertexId,
          resource: hex.terrain,
          amount,
          color: building.color,
          delayMs: 0,
        });
      }
    }
    const items = Array.from(gains.values()).map((item, idx) => ({
      ...item,
      delayMs: PRODUCTION_DELAY_MS + idx * 110,
    }));
    setFloats(items);
    setFlights(tokens);
  }, [highlightPulseKey]);

  const [liftedFog, setLiftedFog] = useState<DiscoveryEvent | null>(null);
  const discoveryId = discovery?.id ?? null;
  const lastDiscoveryRef = useRef(discoveryId);

  useEffect(() => {
    if (discoveryId === lastDiscoveryRef.current) return;
    lastDiscoveryRef.current = discoveryId;
    setLiftedFog(discovery);
    if (!discovery) return;
    const latest = latestForFloatsRef.current;
    const color =
      Object.values(latest.settlements).find((b) => b.ownerId === discovery.playerId)?.color ?? '#e2c27a';
    const tokens = discovery.hexIds.flatMap((hexId, n): ResourceFlightItem[] => {
      const hex = latest.board.hexesById[hexId];
      if (!hex || hex.terrain === 'desert') return [];
      return [
        {
          id: `fog:${discovery.id}:${n}`,
          hexId,
          resource: hex.terrain,
          color,
          ownerId: discovery.playerId,
          toHand: discovery.playerId === latest.viewerPlayerId,
          delayMs: DISCOVERY_DELAY_MS + n * 120,
        },
      ];
    });
    setFlights((prev) => [...prev, ...tokens]);
    // The id identifies the event; its object changes with every snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [discoveryId]);

  const handleFloatDone = useCallback((id: string) => {
    setFloats((prev) => prev.filter((item) => item.id !== id));
  }, []);
  const handleFlightDone = useCallback((id: string) => {
    setFlights((prev) => prev.filter((item) => item.id !== id));
  }, []);

  /* ------------------------------ Dynamic pieces ---------------------------- */

  const roadPieces = useMemo(
    () =>
      Object.entries(roads).map(([edgeId, color]) => {
        const edge = geo.edges.find((e) => e.id === edgeId);
        return edge ? { edgeId, color, edge } : null;
      }),
    [geo, roads],
  );

  const shipPieces = useMemo(
    () =>
      geo.edges
        .filter((edge) => ships[edge.id])
        .sort((a, b) => a.a.y + a.b.y - (b.a.y + b.b.y)),
    [geo, ships],
  );

  const buildingPieces = useMemo(
    () =>
      Object.entries(settlements)
        .map(([vertexId, building]) => ({ vertexId, building, pos: geo.vertexPos[vertexId] }))
        .filter((b) => b.pos)
        .sort((a, b) => a.pos.y - b.pos.y),
    [geo, settlements],
  );

  const robberHex = geo.hexById[board.robberHexId];
  // Asleep under the corsair, and unknown in the fog
  const volcanoKey = geo.hexes
    .filter((hex) => hex.terrain === 'ore' && hex.surface === 'land' && hex.id !== board.robberHexId)
    .map((hex) => hex.id)
    .join(' ');
  const pirateHex = board.pirateHexId ? geo.hexById[board.pirateHexId] : undefined;

  // Hover preview in build mode (desktop); an explicit ghost (pending confirm) wins.
  const effectiveGhost: GhostPiece | null = useMemo(() => {
    if (ghost) return ghost;
    if (!hovered || !ghostColor || !buildMode) return null;
    if (hovered.kind === 'vertex' && isVertexTarget(hovered.id)) {
      return { kind: 'vertex', id: hovered.id, piece: buildMode, color: ghostColor };
    }
    if (hovered.kind === 'edge' && isEdgeTarget(hovered.id)) {
      return { kind: 'edge', id: hovered.id, piece: buildMode, color: ghostColor };
    }
    return null;
  }, [buildMode, ghost, ghostColor, hovered, isEdgeTarget, isVertexTarget]);

  const targetIds = isRouteMode ? pulseEdges : pulseVertexIds;
  const showIdleGhosts =
    Boolean(ghostColor) && targetIds.length > 0 && targetIds.length <= MAX_IDLE_GHOSTS;
  const idleGhostKey = showIdleGhosts
    ? targetIds
        .filter((t) => t.id !== effectiveGhost?.id)
        .map((t) => t.id)
        .join(KEY_SEPARATOR)
    : '';

  const hoverHex = currentHighlight?.kind === 'hex' ? geo.hexById[currentHighlight.id] : undefined;
  const hoverEdge =
    currentHighlight?.kind === 'edge' && (!legalEdgeSet || legalEdgeSet.has(currentHighlight.id))
      ? geo.edges.find((e) => e.id === currentHighlight.id)
      : undefined;
  const hoverVertex =
    currentHighlight?.kind === 'vertex' && (!legalVertexSet || legalVertexSet.has(currentHighlight.id))
      ? geo.vertexPos[currentHighlight.id]
      : undefined;

  const isProducing = highlightedHexSet.size > 0;
  // Rolled tiles only pay out where someone has built; the rest just show their number
  const payingHexes = geo.hexes.filter(
    (hex) =>
      highlightedHexSet.has(hex.id) &&
      board.hexesById[hex.id]?.vertexIds.some((vertexId) => settlements[vertexId]),
  );
  const k = hexSize / 64;

  const isZoomModified =
    Math.abs(transform.scale - 1) > 0.02 ||
    Math.abs(transform.x) > 4 ||
    Math.abs(transform.y) > 4;

  return (
    <div
      ref={viewportRef}
      className={`hex-board-viewport ${isDragging ? 'is-dragging' : ''} ${
        buildMode ? `is-building mode-${buildMode}` : ''
      } ${legalHexSet && legalHexSet.size > 0 ? 'is-robber-mode' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClickCapture={handleClickCapture}
    >
      {enableNavigation && <ChartTable />}
      <div className="hex-board-tilt-plane">
        <div
          className="hex-board-transform-layer"
          style={{
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
          }}
        >
          <div className="hex-board-stack">
            <SeaBaseLayer geo={geo} />
            <WaveletLayer geo={geo} />
            <SwellLayer geo={geo} phase={0} />
            <SwellLayer geo={geo} phase={1} />
            <ShoalLayer geo={geo} isNight={isNight} />
            <FoamLayer geo={geo} phase={0} />
            {enableNavigation && <FoamLayer geo={geo} phase={1} />}

            <svg
              ref={mainSvgRef}
              viewBox={geo.viewBox}
              className="board-layer board-layer-main"
              role="img"
              aria-label={`Tablero del archipiélago con ${board.hexes.length} losetas, ${board.vertices.length} vértices, ${board.edges.length} aristas y ${board.ports.length} puertos`}
              onClick={handlePick}
            >
              <defs>
                <BiomeDefs />
                <PieceDefs />
                <ScenarioDefs />
                {isNight && <NightDefs />}
              </defs>

              <IslandBaseLayer geo={geo} />
              <PortsLayer geo={geo} />
              {!geo.isArchipelago && <TilesLayer geo={geo} isSea isNight={isNight} />}
              <TilesLayer geo={geo} isSea={false} isNight={isNight} />

              {/* Waters closed by the Buque Corsario */}
              {pirateHex && (
                <polygon
                  points={pirateHex.points}
                  fill="rgba(10, 8, 18, 0.28)"
                  stroke="#e0566a"
                  strokeOpacity="0.85"
                  strokeWidth={2.6 * k}
                  strokeDasharray={`${9 * k} ${6 * k}`}
                  strokeLinejoin="round"
                  pointerEvents="none"
                  data-pirate-hex={pirateHex.id}
                />
              )}

              {/* Robber target outlines (static during MOVE_ROBBER) */}
              {pulseHexes.length > 0 && (
                <g pointerEvents="none">
                  {pulseHexes.map((hex) => (
                    <polygon
                      key={hex.id}
                      points={pointsToString(insetCorners(hex, TILE_INSET).map((p) => ({ x: p.x + hex.cx, y: p.y + hex.cy })))}
                      fill="none"
                      stroke="#f3c6a0"
                      strokeOpacity="0.75"
                      strokeWidth={1.6 * k}
                      strokeDasharray={`${6 * k} ${4 * k}`}
                    />
                  ))}
                </g>
              )}

              {/* Hover highlight */}
              {hoverHex && (
                <polygon
                  points={pointsToString(insetCorners(hoverHex, TILE_INSET).map((p) => ({ x: p.x + hoverHex.cx, y: p.y + hoverHex.cy })))}
                  fill={legalHexSet?.has(hoverHex.id) ? 'rgba(179, 18, 42, 0.22)' : 'rgba(255, 246, 221, 0.1)'}
                  stroke={legalHexSet?.has(hoverHex.id) ? '#f2a0a8' : 'rgba(255, 246, 221, 0.45)'}
                  strokeWidth={2 * k}
                  pointerEvents="none"
                />
              )}

              {/* Placement guides under the pieces */}
              {pulseEdges.length > 0 && (
                <g pointerEvents="none">
                  {pulseEdges.map((edge) => (
                    <line
                      key={edge.id}
                      x1={edge.a.x}
                      y1={edge.a.y}
                      x2={edge.b.x}
                      y2={edge.b.y}
                      stroke="#fff3cf"
                      strokeOpacity="0.85"
                      strokeWidth={2.4 * k}
                      strokeDasharray={`${3 * k} ${3 * k}`}
                      strokeLinecap="round"
                    />
                  ))}
                </g>
              )}

              {/* Roads */}
              <g>
                {roadPieces.map((piece) =>
                  piece ? (
                    <Road3D
                      key={piece.edgeId}
                      x1={piece.edge.a.x}
                      y1={piece.edge.a.y}
                      x2={piece.edge.b.x}
                      y2={piece.edge.b.y}
                      color={piece.color}
                      hexSize={hexSize}
                    />
                  ) : null,
                )}
              </g>

              {/* Ships */}
              <g>
                {shipPieces.map((edge) => (
                  <Ship3D
                    key={edge.id}
                    x1={edge.a.x}
                    y1={edge.a.y}
                    x2={edge.b.x}
                    y2={edge.b.y}
                    color={ships[edge.id]}
                    hexSize={hexSize}
                  />
                ))}
              </g>

              {/* Legal vertex cores */}
              {pulseVertexIds.length > 0 && (
                <g pointerEvents="none">
                  {pulseVertexIds.map((v) => (
                    <circle
                      key={v.id}
                      cx={v.x}
                      cy={v.y}
                      r={4.6 * k}
                      fill="#fff3cf"
                      stroke="#3b2a10"
                      strokeWidth={1.2 * k}
                    />
                  ))}
                </g>
              )}

              {/* Ports & citadels */}
              <g>
                {buildingPieces.map(({ vertexId, building, pos }) => (
                  <g key={`${vertexId}:${building.isCity ? 'c' : 's'}`} transform={`translate(${pos.x} ${pos.y})`}>
                    {isNight && <WindowGlow hexSize={hexSize} />}
                    {building.enclave ? (
                      <Enclave3D enclave={building.enclave} color={building.color} hexSize={hexSize} />
                    ) : building.isCity ? (
                      <City3D color={building.color} hexSize={hexSize} />
                    ) : (
                      <Settlement3D color={building.color} hexSize={hexSize} />
                    )}
                  </g>
                ))}
              </g>

              {/* Corsair */}
              {robberHex && (
                <g key={robberHex.id} transform={`translate(${robberHex.cx} ${robberHex.cy - hexSize * 0.05})`}>
                  <Corsair3D hexSize={hexSize} />
                </g>
              )}

              {pirateHex && (
                <g key={`pirate-${pirateHex.id}`} transform={`translate(${pirateHex.cx} ${pirateHex.cy})`}>
                  <Corsair3D hexSize={hexSize} isPirate />
                </g>
              )}

              <HitLayer
                geo={geo}
                legalVertexKey={pulseVertexIds.map((v) => v.id).join(KEY_SEPARATOR)}
                legalEdgeKey={pulseEdges.map((e) => e.id).join(KEY_SEPARATOR)}
                legalHexKey={pulseHexes.map((h) => h.id).join(KEY_SEPARATOR)}
                onOver={handleOver}
                onOut={handleOut}
              />
            </svg>

            {isNight && <TorchLightLayer geo={geo} />}
            {enableNavigation && <EmberLayers geo={geo} volcanoKey={volcanoKey} isFever={isVolcanicFever} />}

            {liftedFog && (
              <svg key={`fog-${liftedFog.id}`} viewBox={geo.viewBox} className="board-layer board-fx-fog" pointerEvents="none" aria-hidden="true">
                {liftedFog.hexIds.map((id) => {
                  const hex = geo.hexById[id];
                  return hex ? (
                    <g key={id} transform={`translate(${hex.cx} ${hex.cy}) scale(${(hexSize * TILE_INSET) / 50})`}>
                      <FogTileFace />
                    </g>
                  ) : null;
                })}
              </svg>
            )}

            {/* Dice production spotlight (opacity animated on the compositor) */}
            {isProducing && (
              <svg
                key={`dim-${highlightPulseKey}`}
                viewBox={geo.viewBox}
                className="board-layer board-fx-dim"
                pointerEvents="none"
                aria-hidden="true"
              >
                {geo.hexes
                  .filter((hex) => !highlightedHexSet.has(hex.id))
                  .map((hex) => (
                    <polygon key={hex.id} points={hex.points} fill="#050a12" opacity="0.38" />
                  ))}
              </svg>
            )}
            {isProducing && (
              <svg
                key={`glow-${highlightPulseKey}`}
                viewBox={geo.viewBox}
                className="board-layer board-fx-produce"
                pointerEvents="none"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="ob-produce-light" cx="50%" cy="45%" r="60%">
                    <stop offset="0%" stopColor="#fff5c8" stopOpacity="0.05" />
                    <stop offset="70%" stopColor="#ffd76a" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#ffb93b" stopOpacity="0.55" />
                  </radialGradient>
                </defs>
                {payingHexes.map((hex) => (
                  <polygon
                    key={hex.id}
                    points={hex.points}
                    fill="url(#ob-produce-light)"
                    stroke="#ffe08a"
                    strokeWidth={4 * k}
                    strokeLinejoin="round"
                  />
                ))}
                {geo.hexes
                  .filter((hex) => highlightedHexSet.has(hex.id))
                  .map((hex) => (
                    <circle
                      key={hex.id}
                      cx={hex.cx}
                      cy={hex.cy + hexSize * 0.07}
                      r={hexSize * 0.38}
                      fill="none"
                      stroke="#fff0b0"
                      strokeWidth={2.6 * k}
                    />
                  ))}
              </svg>
            )}

            {/* Legal-target pulses (only provided during the local player's turn) */}
            {(pulseVertexIds.length > 0 || pulseEdges.length > 0 || pulseHexes.length > 0) && (
              <svg viewBox={geo.viewBox} className="board-layer board-fx-pulse" pointerEvents="none" aria-hidden="true">
                {pulseHexes.map((hex) => {
                  const pts = pointsToString(
                    insetCorners(hex, TILE_INSET * 0.95).map((p) => ({ x: p.x + hex.cx, y: p.y + hex.cy })),
                  );
                  return (
                    <g key={hex.id}>
                      <polygon points={pts} fill="rgba(163, 18, 42, 0.16)" stroke="#2a0a0e" strokeOpacity="0.55" strokeWidth={6 * k} strokeLinejoin="round" />
                      <polygon points={pts} fill="none" stroke="#ff8a98" strokeWidth={3.2 * k} strokeLinejoin="round" />
                    </g>
                  );
                })}
                {pulseEdges.map((edge) => (
                  <g key={edge.id} opacity={edge.id === effectiveGhost?.id ? 0.35 : undefined}>
                    <line
                      x1={edge.a.x}
                      y1={edge.a.y}
                      x2={edge.b.x}
                      y2={edge.b.y}
                      stroke="#2a1a08"
                      strokeOpacity="0.55"
                      strokeWidth={12 * k}
                      strokeLinecap="round"
                    />
                    <line
                      x1={edge.a.x}
                      y1={edge.a.y}
                      x2={edge.b.x}
                      y2={edge.b.y}
                      stroke="#ffd866"
                      strokeWidth={7 * k}
                      strokeLinecap="round"
                    />
                    <line
                      x1={edge.a.x}
                      y1={edge.a.y}
                      x2={edge.b.x}
                      y2={edge.b.y}
                      stroke="#fffbe8"
                      strokeWidth={2.4 * k}
                      strokeLinecap="round"
                    />
                  </g>
                ))}
                {pulseVertexIds.map((v) => (
                  <g key={v.id}>
                    <circle cx={v.x} cy={v.y} r={11 * k} fill="rgba(255, 216, 102, 0.3)" stroke="#2a1a08" strokeOpacity="0.55" strokeWidth={4.5 * k} />
                    <circle cx={v.x} cy={v.y} r={11 * k} fill="none" stroke="#ffd866" strokeWidth={2.6 * k} />
                  </g>
                ))}
              </svg>
            )}

            {/* Spot under the pointer, above the pulses of every other */}
            {(hoverEdge || hoverVertex) && (
              <svg
                viewBox={geo.viewBox}
                className="board-layer board-fx-hover"
                pointerEvents="none"
                aria-hidden="true"
                data-hover-target={currentHighlight?.id}
              >
                {hoverEdge && (
                  <>
                    {([[20, '#2a1a08', 0.7], [15, '#ffc83d', 1], [6, '#fffbe8', 1]] as const).map(
                      ([width, color, opacity]) => (
                        <line
                          key={color}
                          x1={hoverEdge.a.x}
                          y1={hoverEdge.a.y}
                          x2={hoverEdge.b.x}
                          y2={hoverEdge.b.y}
                          stroke={color}
                          strokeOpacity={opacity}
                          strokeWidth={width * k}
                          strokeLinecap="round"
                        />
                      ),
                    )}
                  </>
                )}
                {hoverVertex && (
                  <g transform={`translate(${hoverVertex.x} ${hoverVertex.y}) scale(${k})`}>
                    <circle r="19" fill="rgba(255, 200, 61, 0.38)" stroke="#2a1a08" strokeOpacity="0.7" strokeWidth="7" />
                    <circle r="19" fill="none" stroke="#ffc83d" strokeWidth="4" />
                    <circle r="6" fill="#fffbe8" stroke="#3b2a10" strokeWidth="1.4" />
                  </g>
                )}
              </svg>
            )}

            {showPips && <PipsLayer geo={geo} board={board} settlements={settlements} />}
            {guide && <GuideMarker key={guide.id} geo={geo} guide={guide} />}

            {/* Ghost pieces sit above the pulses so the preview is never painted over */}
            {(idleGhostKey || effectiveGhost) && (
              <svg viewBox={geo.viewBox} className="board-layer board-fx-ghost" pointerEvents="none" aria-hidden="true">
                {idleGhostKey && buildMode && ghostColor && (
                  <IdleGhosts geo={geo} idsKey={idleGhostKey} piece={buildMode} color={ghostColor} />
                )}
                {effectiveGhost && (
                  <g className="piece-ghost" data-ghost-id={effectiveGhost.id}>
                    <GhostShape geo={geo} ghost={effectiveGhost} />
                  </g>
                )}
              </svg>
            )}
          </div>
        </div>
      </div>

      <ResourceFloats
        items={floats}
        flights={flights}
        anchorRef={mainSvgRef}
        onDone={handleFloatDone}
        onFlightDone={handleFlightDone}
      />

      {enableNavigation && (
        <div className="board-zoom-controls" role="group" aria-label="Controles del tablero">
          {onOpenAmbience && (
            <button
              type="button"
              className="zoom-btn ambience-btn"
              onClick={onOpenAmbience}
              aria-haspopup="dialog"
              aria-label={`Ambiente: ${isNight ? 'Noche de Obsidiana' : 'Día en el Archipiélago'}`}
              title="Ambiente"
            >
              <GameIcon name={isNight ? 'moon' : 'sun'} size={18} />
            </button>
          )}
          <button
            type="button"
            className={`zoom-btn ${showPips ? 'is-active' : ''}`}
            onClick={() => setShowPips((prev) => !prev)}
            aria-pressed={showPips}
            aria-label="Mostrar la probabilidad de cada vértice"
            title="Probabilidad de los vértices"
          >
            <GameIcon name="pips" size={18} />
          </button>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => applyZoom(transform.scale * 1.2)}
            aria-label="Acercar tablero"
            title="Acercar"
          >
            +
          </button>
          <button
            type="button"
            className="zoom-btn"
            onClick={() => applyZoom(transform.scale / 1.2)}
            aria-label="Alejar tablero"
            title="Alejar"
          >
            −
          </button>
          {isZoomModified && (
            <button
              type="button"
              className="zoom-btn zoom-reset"
              onClick={resetView}
              aria-label="Centrar tablero"
              title="Centrar vista"
            >
              ⟲
            </button>
          )}
        </div>
      )}
    </div>
  );
}
