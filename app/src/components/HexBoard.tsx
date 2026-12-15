import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cubeToPixel,
  getHexCorners,
  getProbabilityPips,
  isRedNumber,
  latticeToPixel,
} from '../core/hexMath.ts';
import type { GameBoard, HexTile, Port, TerrainType } from '../core/types.ts';
import { RESOURCE_META } from './resourceMeta.ts';

export type BoardSelection =
  | { readonly kind: 'hex'; readonly id: string }
  | { readonly kind: 'vertex'; readonly id: string }
  | { readonly kind: 'edge'; readonly id: string };

export type BuildMode = 'road' | 'settlement' | 'city' | null;

export interface PlacedBuilding {
  readonly color: string;
  readonly isCity: boolean;
}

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
  readonly settlements?: Readonly<Record<string, PlacedBuilding>>;
  readonly enableNavigation?: boolean;
  readonly onSelectElement?: (selection: BoardSelection | null) => void;
  readonly onHoverElement?: (selection: BoardSelection | null) => void;
}

interface TerrainVisual {
  readonly label: string;
  readonly gradientStart: string;
  readonly gradientEnd: string;
  readonly accent: string;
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
const DRAG_THRESHOLD_PX = 6;

const TERRAIN_VISUALS: Readonly<Record<TerrainType, TerrainVisual>> = {
  wood: {
    label: 'Selva',
    gradientStart: '#0b7053',
    gradientEnd: '#032b1f',
    accent: '#34d399',
  },
  sheep: {
    label: 'Pradera',
    gradientStart: '#74b816',
    gradientEnd: '#385712',
    accent: '#d9f99d',
  },
  wheat: {
    label: 'Plantación',
    gradientStart: '#eab308',
    gradientEnd: '#8c4b0b',
    accent: '#fef08a',
  },
  brick: {
    label: 'Cantera',
    gradientStart: '#d45222',
    gradientEnd: '#6e250e',
    accent: '#fed7aa',
  },
  ore: {
    label: 'Volcán',
    gradientStart: '#5728a3',
    gradientEnd: '#192136',
    accent: '#c4b5fd',
  },
  desert: {
    label: 'Arrecife',
    gradientStart: '#188ba3',
    gradientEnd: '#124f63',
    accent: '#67e8f9',
  },
};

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

function TerrainIcon({
  terrain,
  cx,
  cy,
  scale,
}: {
  readonly terrain: TerrainType;
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}) {
  const color = TERRAIN_VISUALS[terrain].accent;

  return (
    <g
      transform={`translate(${cx}, ${cy}) scale(${scale})`}
      pointerEvents="none"
      opacity={terrain === 'desert' ? 0.72 : 0.95}
    >
      {/* Selva (Teca) */}
      {terrain === 'wood' && (
        <g>
          <path
            d="M 0 -10 C 6 -7, 9 -1, 5 5 C 2 7, -2 7, -5 5 C -9 -1, -6 -7, 0 -10 Z"
            fill={color}
          />
          <path d="M -6 1 C -9 -2, -11 2, -8 6 L -2 5 Z" fill="#10b981" opacity={0.85} />
          <path d="M 6 1 C 9 -2, 11 2, 8 6 L 2 5 Z" fill="#10b981" opacity={0.85} />
          <rect x="-1.4" y="4" width="2.8" height="7" rx="1" fill="#064e3b" />
        </g>
      )}

      {/* Pradera (Cáñamo) */}
      {terrain === 'sheep' && (
        <g fill={color}>
          <line x1="0" y1="10" x2="0" y2="-4" stroke="#365314" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="0" cy="-6" rx="2.1" ry="5" />
          <ellipse cx="-5" cy="-2.5" rx="1.9" ry="4.5" transform="rotate(-48 -5 -2.5)" />
          <ellipse cx="5" cy="-2.5" rx="1.9" ry="4.5" transform="rotate(48 5 -2.5)" />
          <ellipse cx="-6.2" cy="3" rx="1.6" ry="3.8" transform="rotate(-76 -6.2 3)" />
          <ellipse cx="6.2" cy="3" rx="1.6" ry="3.8" transform="rotate(76 6.2 3)" />
        </g>
      )}

      {/* Plantación (Especias) */}
      {terrain === 'wheat' && (
        <g>
          <circle cx="0" cy="0" r="2.8" fill="#fffbeb" />
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-6.5"
              rx="2.1"
              ry="4"
              fill={color}
              stroke="#92400e"
              strokeWidth="0.7"
              transform={`rotate(${deg})`}
            />
          ))}
        </g>
      )}

      {/* Cantera (Piedra Volcánica) */}
      {terrain === 'brick' && (
        <g>
          <polygon
            points="-10,6 -7,-5 1,-9 9,-4 10,6 2,9 -6,9"
            fill={color}
            stroke="#431407"
            strokeWidth="1"
          />
          <polygon points="-7,-5 1,-9 2,-1 -5,1" fill="#ffedd5" opacity={0.45} />
          <path d="M -3 5 L 1 0 L 6 3" fill="none" stroke="#fb7185" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {/* Volcán (Obsidiana) */}
      {terrain === 'ore' && (
        <g>
          <polygon points="-13,9 -4,-9 0,-6 4,-9 13,9" fill="#334155" stroke="#cbd5e1" strokeWidth="0.8" />
          <polygon points="-4,-9 0,-6 4,-9 1.5,-10 -1.5,-10" fill="#fb7185" />
          <polygon points="-2,9 -5,0 0,-4 5,0 2,9" fill="#7c3aed" stroke="#ede9fe" strokeWidth="0.9" />
          <polygon points="0,-4 3,1 -1,2" fill="#e9d5ff" opacity={0.75} />
        </g>
      )}

      {/* Arrecife */}
      {terrain === 'desert' && (
        <g fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round">
          <path d="M-13,3 Q-6,-2 1,3 T13,3" />
          <path d="M-9,8 Q-2,4 5,8 T11,8" opacity="0.75" />
          <circle cx="-4" cy="-2" r="2.2" fill="#fde68a" stroke="none" opacity="0.85" />
          <circle cx="5" cy="-1" r="1.7" fill="#fda4af" stroke="none" opacity="0.85" />
        </g>
      )}
    </g>
  );
}

/** 3D Isometric Corsair Ship Miniature. */
function CorsairMiniature({
  cx,
  cy,
  hexSize,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly hexSize: number;
}) {
  const scale = hexSize / 60;
  return (
    <g
      transform={`translate(${cx}, ${cy}) scale(${scale})`}
      pointerEvents="none"
      filter="url(#catan-piece-shadow)"
    >
      {/* Reef ripple ring */}
      <ellipse
        cx="0"
        cy="10"
        rx="20"
        ry="9"
        fill="rgba(2, 6, 23, 0.34)"
        stroke="rgba(253, 164, 175, 0.52)"
        strokeWidth="1.2"
        strokeDasharray="3 2.5"
      />
      {/* Cast ground/water shadow */}
      <ellipse cx="3" cy="12" rx="14" ry="5" fill="rgba(0, 0, 0, 0.45)" />

      {/* 3D Isometric Hull: shaded starboard side + lit port/deck */}
      <polygon
        points="-15,4 -3,11 13,6 16,0 2,4 -11,-1"
        fill="#18181b"
        stroke="#fbbf24"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <polygon
        points="-15,4 -3,11 -3,6 -12,1"
        fill="#3f3f46"
      />
      <polygon
        points="-3,11 13,6 16,0 -3,6"
        fill="#09090b"
      />
      {/* Wooden deck */}
      <polygon
        points="-12,1 -1,-4 14,-1 1,5"
        fill="#92400e"
        stroke="#f59e0b"
        strokeWidth="0.7"
      />

      {/* Mast & Crow's Nest */}
      <line x1="0" y1="2" x2="0" y2="-20" stroke="#e4e4e7" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="-3" y="-14" width="6" height="2" rx="0.8" fill="#b45309" />

      {/* Billowing 3D Crimson & Gold Sails */}
      <path
        d="M 1 -18 Q 13 -12 10 -1 L 0 1 Z"
        fill="#be123c"
        stroke="#fecdd3"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M -1 -14 Q -10 -9 -8 -1 L -1 0 Z"
        fill="#881337"
        stroke="#fda4af"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      {/* Gold skull/crest pennant */}
      <polygon points="0,-20 7,-18 0,-16" fill="#fbbf24" />
    </g>
  );
}

/** Physical Die-Cut Number Disc with double rim, bevel, and probability pips. */
function NumberToken({
  token,
  cx,
  cy,
  hexSize,
  isProducing,
}: {
  readonly token: number;
  readonly cx: number;
  readonly cy: number;
  readonly hexSize: number;
  readonly isProducing: boolean;
}) {
  const red = isRedNumber(token);
  const pips = getProbabilityPips(token);
  const radius = hexSize * 0.295;
  const pipRadius = Math.max(1.3, hexSize * 0.023);
  const pipSpacing = Math.max(3.6, hexSize * 0.064);
  const pipStartX = -((pips - 1) * pipSpacing) / 2;
  const inkColor = red ? '#b91c1c' : '#1e293b';

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      pointerEvents="none"
      filter="url(#catan-piece-shadow)"
    >
      {isProducing && (
        <circle
          cx="0"
          cy="0"
          r={radius + 5.5}
          fill="rgba(253, 224, 71, 0.42)"
          stroke="#fde047"
          strokeWidth="2.2"
        />
      )}
      {/* Cardboard thickness rim */}
      <circle cx="0" cy="1.6" r={radius} fill="#8a6c40" />
      {/* Ivory/parchment top face */}
      <circle
        cx="0"
        cy="0"
        r={radius}
        fill="url(#catan-token-grad)"
        stroke={isProducing ? '#facc15' : red ? '#e11d48' : '#b89b6a'}
        strokeWidth={isProducing ? '2.2' : '1.6'}
      />
      {/* Double embossed inner ring */}
      <circle
        cx="0"
        cy="0"
        r={radius - 2.6}
        fill="none"
        stroke={red ? 'rgba(185, 28, 28, 0.34)' : 'rgba(120, 88, 42, 0.3)'}
        strokeWidth="0.95"
      />
      {/* Top specular arc */}
      <path
        d={`M ${-radius * 0.65} ${-radius * 0.45} A ${radius * 0.85} ${radius * 0.85} 0 0 1 ${radius * 0.65} ${-radius * 0.45}`}
        fill="none"
        stroke="rgba(255, 255, 255, 0.72)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <text
        x="0"
        y={-radius * 0.07}
        textAnchor="middle"
        dominantBaseline="central"
        fill={inkColor}
        fontSize={hexSize * 0.275}
        fontWeight={800}
        fontFamily="ui-serif, Georgia, system-ui, sans-serif"
      >
        {token}
      </text>
      <g transform={`translate(0, ${radius * 0.48})`}>
        {Array.from({ length: pips }, (_, idx) => (
          <circle
            key={idx}
            cx={pipStartX + idx * pipSpacing}
            cy="0"
            r={pipRadius}
            fill={inkColor}
          />
        ))}
      </g>
    </g>
  );
}

/** 3D Isometric Player Miniatures: Puerto (Settlement) and Ciudadela (City). */
function IsometricBuildingMiniature({
  color,
  isCity,
}: {
  readonly color: string;
  readonly isCity: boolean;
}) {
  if (isCity) {
    /* Ciudadela 3D isométrica */
    return (
      <g pointerEvents="none" filter="url(#catan-piece-shadow)">
        <ellipse cx="2" cy="8" rx="13" ry="5" fill="rgba(0, 0, 0, 0.42)" />
        {/* Shaded right fortress wing */}
        <polygon points="0,8 12,4 12,-5 0,-1" fill={color} stroke="#0f172a" strokeWidth="0.9" />
        <polygon points="0,8 12,4 12,-5 0,-1" fill="rgba(0,0,0,0.34)" />
        {/* Lit front-left main keep */}
        <polygon points="-11,4 0,8 0,-4 -11,-8" fill={color} stroke="#fffbeb" strokeWidth="1" />
        <polygon points="-11,4 0,8 0,-4 -11,-8" fill="rgba(255,255,255,0.12)" />
        {/* Keep roof */}
        <polygon points="-11,-8 -4,-13 6,-9 0,-4" fill={color} stroke="#fffbeb" strokeWidth="0.9" />
        <polygon points="-11,-8 -4,-13 6,-9 0,-4" fill="rgba(255,255,255,0.3)" />
        {/* Tall watchtower */}
        <polygon points="2,-2 9,-5 9,-15 2,-12" fill={color} stroke="#0f172a" strokeWidth="0.8" />
        <polygon points="2,-2 9,-5 9,-15 2,-12" fill="rgba(0,0,0,0.22)" />
        <polygon points="-3,-4 2,-2 2,-12 -3,-14" fill={color} stroke="#fffbeb" strokeWidth="0.9" />
        {/* Spire roof */}
        <polygon points="-3,-14 3,-19 9,-15 2,-12" fill="#fbbf24" stroke="#fffbeb" strokeWidth="0.8" />
        {/* Arched gate */}
        <path d="M -6 6 L -6 1 A 2 2 0 0 1 -2 1 L -2 7 Z" fill="#0f172a" opacity="0.72" />
      </g>
    );
  }

  /* Puerto 3D isométrico */
  return (
    <g pointerEvents="none" filter="url(#catan-piece-shadow)">
      <ellipse cx="2" cy="7" rx="10" ry="4" fill="rgba(0, 0, 0, 0.4)" />
      {/* Shaded right gable wall */}
      <polygon points="0,7 9,3 9,-4 0,0" fill={color} stroke="#0f172a" strokeWidth="0.9" />
      <polygon points="0,7 9,3 9,-4 0,0" fill="rgba(0,0,0,0.34)" />
      {/* Lit front-left wall */}
      <polygon points="-9,3 0,7 0,0 -9,-4" fill={color} stroke="#fffbeb" strokeWidth="0.95" />
      <polygon points="-9,3 0,7 0,0 -9,-4" fill="rgba(255,255,255,0.12)" />
      {/* Lit pitched roof */}
      <polygon points="-9,-4 -3,-10 5,-6 0,0" fill={color} stroke="#fffbeb" strokeWidth="0.95" />
      <polygon points="-9,-4 -3,-10 5,-6 0,0" fill="rgba(255,255,255,0.32)" />
      {/* Shaded roof slope */}
      <polygon points="0,0 5,-6 9,-4 0,0" fill={color} />
      <polygon points="-3,-10 5,-6 9,-4 0,0" fill="rgba(0,0,0,0.15)" />
      {/* Harbor beacon glint */}
      <circle cx="-3" cy="-10.5" r="1.6" fill="#fef08a" />
    </g>
  );
}

function HexTileView({
  hex,
  hexSize,
  isHighlighted,
  isProducing,
  isRobberTarget,
  highlightPulseKey,
  onEnter,
  onLeave,
  onSelect,
}: {
  readonly hex: HexTile;
  readonly hexSize: number;
  readonly isHighlighted: boolean;
  readonly isProducing: boolean;
  readonly isRobberTarget: boolean;
  readonly highlightPulseKey: number;
  readonly onEnter: () => void;
  readonly onLeave: () => void;
  readonly onSelect: () => void;
}) {
  const center = cubeToPixel(hex.coord, hexSize);
  const corners = getHexCorners(hex.coord, hexSize);
  const points = corners.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const iconY = hex.terrain === 'desert' ? center.y + hexSize * 0.42 : center.y - hexSize * 0.44;

  // Die-cut top-lit bevel path (top-left edges of pointy-top hex: corner 4 -> 5 -> 0 -> 1)
  const topBevelPoints = [corners[4], corners[5], corners[0], corners[1]]
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
  // Bottom-right shaded bevel path (corner 1 -> 2 -> 3 -> 4)
  const bottomBevelPoints = [corners[1], corners[2], corners[3], corners[4]]
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');

  return (
    <g
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
      style={{ cursor: isRobberTarget ? 'crosshair' : 'pointer' }}
    >
      {/* Dark die-cut seam between physical cardboard hexes */}
      <polygon
        points={points}
        fill="#1a120b"
        stroke="#120c07"
        strokeWidth={3.4}
        strokeLinejoin="round"
      />

      {/* Die-cut parchment cardboard outer margin (#EAD7B7) */}
      <polygon
        points={points}
        fill="#EAD7B7"
        stroke={
          isProducing
            ? '#fde047'
            : isRobberTarget && isHighlighted
              ? '#fb7185'
              : isRobberTarget
                ? 'rgba(251, 113, 133, 0.8)'
                : isHighlighted
                  ? '#fde68a'
                  : '#c8b08a'
        }
        strokeWidth={isProducing ? 2.8 : isRobberTarget ? 2.2 : 1.1}
        strokeLinejoin="round"
      />

      {/* Die-cut top illuminated edge & bottom shaded edge */}
      <polyline
        points={topBevelPoints}
        fill="none"
        stroke="rgba(255, 252, 240, 0.65)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        pointerEvents="none"
      />
      <polyline
        points={bottomBevelPoints}
        fill="none"
        stroke="rgba(72, 48, 18, 0.42)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        pointerEvents="none"
      />

      {/* Inner printed terrain artwork with recessed cardboard margin */}
      <g transform={`translate(${center.x}, ${center.y}) scale(0.905) translate(${-center.x}, ${-center.y})`}>
        <polygon
          points={points}
          fill={`url(#catan-terrain-${hex.terrain})`}
          stroke="rgba(54, 34, 14, 0.48)"
          strokeWidth={1.2}
          strokeLinejoin="round"
        />
        {/* Subtle tactile cardboard linen/grain overlay */}
        <polygon
          points={points}
          fill="url(#catan-cardboard-pattern)"
          opacity={0.38}
          pointerEvents="none"
        />
        <polygon
          points={points}
          fill={isHighlighted ? 'rgba(255, 255, 255, 0.11)' : 'none'}
          stroke="rgba(255, 255, 255, 0.18)"
          strokeWidth={0.9}
          pointerEvents="none"
        />
      </g>

      {isProducing && (
        <polygon
          key={`pulse-${hex.id}-${highlightPulseKey}`}
          points={points}
          className="hex-produce-glow"
          fill="rgba(253, 224, 71, 0.32)"
          stroke="#fef08a"
          strokeWidth={4}
          strokeLinejoin="round"
          pointerEvents="none"
        />
      )}

      {isRobberTarget && (
        <polygon
          points={points}
          fill={isHighlighted ? 'rgba(244, 63, 94, 0.24)' : 'rgba(244, 63, 94, 0.08)'}
          stroke="rgba(253, 164, 175, 0.7)"
          strokeWidth={1.6}
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      )}

      <TerrainIcon
        terrain={hex.terrain}
        cx={center.x}
        cy={iconY}
        scale={hexSize / 64}
      />

      {hex.numberToken !== null && (
        <NumberToken
          token={hex.numberToken}
          cx={center.x}
          cy={center.y + hexSize * 0.06}
          hexSize={hexSize}
          isProducing={isProducing}
        />
      )}

      {hex.hasRobber && (
        <CorsairMiniature
          cx={center.x}
          cy={center.y - hexSize * 0.03}
          hexSize={hexSize}
        />
      )}
    </g>
  );
}

export function HexBoard({
  board,
  hexSize = 64,
  activeElement = null,
  highlightedHexIds = [],
  highlightPulseKey = 0,
  buildMode = null,
  legalVertexIds,
  legalEdgeIds,
  legalHexIds,
  roads = {},
  settlements = {},
  enableNavigation = true,
  onSelectElement,
  onHoverElement,
}: HexBoardProps) {
  const [hovered, setHovered] = useState<BoardSelection | null>(null);
  const [transform, setTransform] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [isDragging, setIsDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const transformRef = useRef<ViewportTransform>(transform);

  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<GestureState>({ mode: 'idle' });
  const suppressNextClickRef = useRef(false);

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

  const updateHovered = (next: BoardSelection | null) => {
    setHovered(next);
    onHoverElement?.(next);
  };

  const clearHoveredIfMatches = (target: BoardSelection) => {
    if (hovered?.kind === target.kind && hovered.id === target.id) {
      updateHovered(null);
    }
  };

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
      if (!gesture.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        gesture.moved = true;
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

  const { viewBox, oceanRadius, shorelineHexPolygons } = useMemo(() => {
    const islandCircumradius = hexSize * Math.sqrt(3 * board.radius * (board.radius + 1) + 1);
    const radius = islandCircumradius + hexSize * 0.92;
    const halfExtent = radius + 28;

    const shorelinePolys = board.hexes.map((hex) =>
      getHexCorners(hex.coord, hexSize)
        .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(' '),
    );

    return {
      viewBox: `${-halfExtent} ${-halfExtent} ${halfExtent * 2} ${halfExtent * 2}`,
      oceanRadius: radius,
      shorelineHexPolygons: shorelinePolys,
    };
  }, [board.hexes, board.radius, hexSize]);

  const vertexPositions = useMemo(() => {
    const map: Record<string, { readonly x: number; readonly y: number }> = {};
    for (const vertex of board.vertices) {
      map[vertex.id] = latticeToPixel(vertex.u, vertex.v, hexSize);
    }
    return map;
  }, [board.vertices, hexSize]);

  const handleSelect = (selection: BoardSelection | null) => {
    onSelectElement?.(selection);
  };

  const isZoomModified =
    Math.abs(transform.scale - 1) > 0.02 ||
    Math.abs(transform.x) > 4 ||
    Math.abs(transform.y) > 4;

  return (
    <div
      ref={viewportRef}
      className={`hex-board-viewport ${isDragging ? 'is-dragging' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClickCapture={handleClickCapture}
    >
      <div className="hex-board-tilt-plane">
        <div
          className="hex-board-transform-layer"
          style={{
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
          }}
        >
          <svg
            viewBox={viewBox}
            className="hex-board-svg"
            role="img"
            aria-label="Tablero hexagonal del archipiélago con 19 losetas, 54 vértices, 72 aristas y 9 puertos"
            onClick={() => handleSelect(null)}
          >
            <defs>
              {/* Coastal turquoise -> deep ocean blue gradient */}
              <radialGradient id="catan-ocean-grad" cx="50%" cy="46%" r="58%">
                <stop offset="0%" stopColor="#2ca7c2" />
                <stop offset="52%" stopColor="#166996" />
                <stop offset="82%" stopColor="#0a3b61" />
                <stop offset="100%" stopColor="#04182e" />
              </radialGradient>

              <linearGradient id="catan-mahogany-rim" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#925b29" />
                <stop offset="50%" stopColor="#5a3214" />
                <stop offset="100%" stopColor="#351b09" />
              </linearGradient>

              <linearGradient id="catan-token-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#fffdf6" />
                <stop offset="65%" stopColor="#f3e5c7" />
                <stop offset="100%" stopColor="#dec99e" />
              </linearGradient>

              {/* Subtle tactile cardboard linen pattern */}
              <pattern
                id="catan-cardboard-pattern"
                width="10"
                height="10"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M0 5 H10 M5 0 V10"
                  stroke="#fff8e8"
                  strokeWidth="0.45"
                  opacity="0.22"
                />
                <path
                  d="M0 0 L10 10 M10 0 L0 10"
                  stroke="#1c1106"
                  strokeWidth="0.35"
                  opacity="0.16"
                />
              </pattern>

              {/* Subtle SVG turbulence grain for sea & island shelf */}
              <filter id="catan-island-relief" x="-15%" y="-15%" width="130%" height="130%">
                <feDropShadow dx="0" dy="10" stdDeviation="11" floodColor="#020813" floodOpacity="0.65" />
              </filter>

              <filter id="catan-sea-texture" x="-5%" y="-5%" width="110%" height="110%">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.028"
                  numOctaves="2"
                  result="seaNoise"
                />
                <feColorMatrix
                  type="matrix"
                  values="0 0 0 0 0.7  0 0 0 0 0.92  0 0 0 0 1  0 0 0 0.08 0"
                  in="seaNoise"
                  result="tintedNoise"
                />
                <feComposite in="tintedNoise" in2="SourceGraphic" operator="atop" />
              </filter>

              <filter id="catan-piece-shadow" x="-35%" y="-35%" width="170%" height="170%">
                <feDropShadow dx="1.2" dy="3.2" stdDeviation="2.2" floodColor="#020617" floodOpacity="0.55" />
              </filter>

              <filter id="catan-board-shadow" x="-15%" y="-15%" width="135%" height="135%">
                <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#01040c" floodOpacity="0.72" />
              </filter>

              {(Object.keys(TERRAIN_VISUALS) as TerrainType[]).map((terrain) => {
                const visual = TERRAIN_VISUALS[terrain];
                return (
                  <linearGradient
                    key={terrain}
                    id={`catan-terrain-${terrain}`}
                    x1="12%"
                    y1="0%"
                    x2="88%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor={visual.gradientStart} />
                    <stop offset="100%" stopColor={visual.gradientEnd} />
                  </linearGradient>
                );
              })}
            </defs>

            {/* Outer Mahogany & Brass Ocean Frame */}
            <circle
              cx="0"
              cy="0"
              r={oceanRadius + 8}
              fill="url(#catan-mahogany-rim)"
              stroke="#d4a644"
              strokeWidth="2.2"
              filter="url(#catan-board-shadow)"
            />
            <circle
              cx="0"
              cy="0"
              r={oceanRadius}
              fill="url(#catan-ocean-grad)"
              stroke="#d4a644"
              strokeWidth="1.6"
            />
            <circle
              cx="0"
              cy="0"
              r={oceanRadius - 4}
              fill="rgba(255,255,255,0.02)"
              filter="url(#catan-sea-texture)"
              pointerEvents="none"
            />

            {/* Subtle compass/nautical wave rings */}
            <circle
              cx="0"
              cy="0"
              r={oceanRadius - 12}
              fill="none"
              stroke="rgba(186, 230, 253, 0.2)"
              strokeWidth="1"
              strokeDasharray="8 8"
            />
            <circle
              cx="0"
              cy="0"
              r={oceanRadius - 32}
              fill="none"
              stroke="rgba(186, 230, 253, 0.1)"
              strokeWidth="1.2"
              strokeDasharray="18 14"
            />

            {/* Island ambient shadow & turquoise shoal halo */}
            <g pointerEvents="none" filter="url(#catan-island-relief)">
              {shorelineHexPolygons.map((points, index) => (
                <polygon
                  key={`shoal-${index}`}
                  points={points}
                  fill="#299bb3"
                  stroke="#35b4cc"
                  strokeWidth={hexSize * 0.25}
                  strokeLinejoin="round"
                  opacity={0.78}
                />
              ))}
              {shorelineHexPolygons.map((points, index) => (
                <polygon
                  key={`sand-${index}`}
                  points={points}
                  fill="#ead7b7"
                  stroke="#e3c99b"
                  strokeWidth={hexSize * 0.14}
                  strokeLinejoin="round"
                />
              ))}
            </g>

            {/* 9 Wooden Piers & Port Discs */}
            <g pointerEvents="none">
              {board.ports.map((port: Port) => {
                const pA = vertexPositions[port.vertexIds[0]];
                const pB = vertexPositions[port.vertexIds[1]];
                if (!pA || !pB) {
                  return null;
                }
                const mx = (pA.x + pB.x) / 2;
                const my = (pA.y + pB.y) / 2;
                const dist = Math.max(1, Math.hypot(mx, my));
                const nx = mx / dist;
                const ny = my / dist;
                const bx = mx + nx * (hexSize * 0.5);
                const by = my + ny * (hexSize * 0.5);
                const meta = port.resource ? RESOURCE_META[port.resource] : null;
                const badgeRadius = hexSize * 0.255;

                // Cross-planks along each wooden pier
                const plankT = [0.32, 0.56, 0.78];

                return (
                  <g key={port.id}>
                    {/* Pier water shadows */}
                    <line
                      x1={pA.x + 1.5}
                      y1={pA.y + 3}
                      x2={bx + 1.5}
                      y2={by + 3}
                      stroke="rgba(2, 6, 23, 0.45)"
                      strokeWidth={4.5}
                      strokeLinecap="round"
                    />
                    <line
                      x1={pB.x + 1.5}
                      y1={pB.y + 3}
                      x2={bx + 1.5}
                      y2={by + 3}
                      stroke="rgba(2, 6, 23, 0.45)"
                      strokeWidth={4.5}
                      strokeLinecap="round"
                    />

                    {/* Wooden dock beams */}
                    <line
                      x1={pA.x}
                      y1={pA.y}
                      x2={bx}
                      y2={by}
                      stroke="#6d4019"
                      strokeWidth={4.4}
                      strokeLinecap="round"
                    />
                    <line
                      x1={pB.x}
                      y1={pB.y}
                      x2={bx}
                      y2={by}
                      stroke="#6d4019"
                      strokeWidth={4.4}
                      strokeLinecap="round"
                    />
                    <line
                      x1={pA.x}
                      y1={pA.y}
                      x2={bx}
                      y2={by}
                      stroke="#c88d4b"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                    <line
                      x1={pB.x}
                      y1={pB.y}
                      x2={bx}
                      y2={by}
                      stroke="#c88d4b"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />

                    {/* Wooden cross-planks */}
                    {plankT.map((t) => {
                      const ax = pA.x + (bx - pA.x) * t;
                      const ay = pA.y + (by - pA.y) * t;
                      const cx = pB.x + (bx - pB.x) * t;
                      const cy = pB.y + (by - pB.y) * t;
                      return (
                        <line
                          key={t}
                          x1={ax}
                          y1={ay}
                          x2={cx}
                          y2={cy}
                          stroke="#9e642d"
                          strokeWidth={2.4}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Port dock pilings */}
                    <circle cx={pA.x} cy={pA.y} r={2.8} fill="#4b290d" stroke="#d4a644" strokeWidth="0.7" />
                    <circle cx={pB.x} cy={pB.y} r={2.8} fill="#4b290d" stroke="#d4a644" strokeWidth="0.7" />

                    {/* Harbor Port Medallion */}
                    <g transform={`translate(${bx}, ${by})`} filter="url(#catan-piece-shadow)">
                      <circle cx="0" cy="1.8" r={badgeRadius} fill="#4b2c10" />
                      <circle
                        r={badgeRadius}
                        fill={meta ? meta.accentDark : '#16243b'}
                        stroke="#e2be67"
                        strokeWidth={2}
                      />
                      <circle
                        r={badgeRadius - 2.6}
                        fill="none"
                        stroke={meta ? meta.color : 'rgba(243, 212, 120, 0.5)'}
                        strokeWidth={0.9}
                      />
                      <text
                        x="0"
                        y={meta ? -3.2 : 0.5}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="#fef3c7"
                        fontSize={hexSize * 0.165}
                        fontWeight={800}
                      >
                        {port.ratio}:1
                      </text>
                      {meta && (
                        <text
                          x="0"
                          y={badgeRadius * 0.45}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={meta.color}
                          fontSize={hexSize * 0.11}
                          fontWeight={700}
                        >
                          {meta.shortLabel}
                        </text>
                      )}
                    </g>
                  </g>
                );
              })}
            </g>

            {/* 19 Die-Cut Hex Tiles */}
            <g>
              {board.hexes.map((hex) => {
                const isHighlighted =
                  currentHighlight?.kind === 'hex' && currentHighlight.id === hex.id;
                const isProducing = highlightedHexSet.has(hex.id);
                const isRobberTarget = legalHexSet ? legalHexSet.has(hex.id) : false;

                return (
                  <HexTileView
                    key={hex.id}
                    hex={hex}
                    hexSize={hexSize}
                    isHighlighted={isHighlighted}
                    isProducing={isProducing}
                    isRobberTarget={isRobberTarget}
                    highlightPulseKey={highlightPulseKey}
                    onEnter={() => updateHovered({ kind: 'hex', id: hex.id })}
                    onLeave={() => clearHoveredIfMatches({ kind: 'hex', id: hex.id })}
                    onSelect={() => handleSelect({ kind: 'hex', id: hex.id })}
                  />
                );
              })}
            </g>

            {/* 72 Interactive Edges (3D Isometric Maritime Routes) */}
            <g>
              {board.edges.map((edge) => {
                const pA = vertexPositions[edge.vertexIds[0]];
                const pB = vertexPositions[edge.vertexIds[1]];
                const roadColor = roads[edge.id];
                const isLegalEdge = legalEdgeSet ? legalEdgeSet.has(edge.id) : !roadColor;
                const showRoadTarget = buildMode === 'road' && isLegalEdge && !roadColor;
                const canHoverHighlight = !legalEdgeSet || isLegalEdge;
                const isActive =
                  canHoverHighlight &&
                  currentHighlight?.kind === 'edge' &&
                  currentHighlight.id === edge.id;

                return (
                  <g
                    key={edge.id}
                    onPointerEnter={() => updateHovered({ kind: 'edge', id: edge.id })}
                    onPointerLeave={() => clearHoveredIfMatches({ kind: 'edge', id: edge.id })}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleSelect({ kind: 'edge', id: edge.id });
                    }}
                    style={{ cursor: showRoadTarget ? 'pointer' : 'default' }}
                  >
                    {(isActive || showRoadTarget) && (
                      <line
                        x1={pA.x}
                        y1={pA.y}
                        x2={pB.x}
                        y2={pB.y}
                        stroke={
                          isActive
                            ? 'rgba(56, 189, 248, 0.56)'
                            : 'rgba(56, 189, 248, 0.34)'
                        }
                        strokeWidth={isActive ? 14 : 11}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    )}

                    {roadColor ? (
                      <g pointerEvents="none">
                        {/* Cast shadow on board */}
                        <line
                          x1={pA.x + 1.5}
                          y1={pA.y + 3.2}
                          x2={pB.x + 1.5}
                          y2={pB.y + 3.2}
                          stroke="rgba(2, 6, 23, 0.55)"
                          strokeWidth={9}
                          strokeLinecap="round"
                        />
                        {/* 3D shaded base edge */}
                        <line
                          x1={pA.x}
                          y1={pA.y + 1.8}
                          x2={pB.x}
                          y2={pB.y + 1.8}
                          stroke="#0f172a"
                          strokeWidth={8.5}
                          strokeLinecap="round"
                        />
                        <line
                          x1={pA.x}
                          y1={pA.y + 1.2}
                          x2={pB.x}
                          y2={pB.y + 1.2}
                          stroke={roadColor}
                          strokeWidth={6.5}
                          strokeLinecap="round"
                        />
                        {/* Top specular ridge */}
                        <line
                          x1={pA.x}
                          y1={pA.y - 0.6}
                          x2={pB.x}
                          y2={pB.y - 0.6}
                          stroke="#fffbeb"
                          strokeWidth={2.1}
                          strokeLinecap="round"
                          opacity={0.75}
                        />
                      </g>
                    ) : (
                      <line
                        x1={pA.x}
                        y1={pA.y}
                        x2={pB.x}
                        y2={pB.y}
                        stroke={
                          isActive
                            ? '#38bdf8'
                            : showRoadTarget
                              ? '#7dd3fc'
                              : 'rgba(234, 215, 183, 0.2)'
                        }
                        strokeWidth={isActive ? 6 : showRoadTarget ? 4.2 : 1.4}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    )}

                    <line
                      x1={pA.x}
                      y1={pA.y}
                      x2={pB.x}
                      y2={pB.y}
                      stroke="transparent"
                      strokeWidth={15}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </g>

            {/* 54 Interactive Vertices (3D Isometric Puertos & Ciudadelas) */}
            <g>
              {board.vertices.map((vertex) => {
                const pos = vertexPositions[vertex.id];
                const building = settlements[vertex.id];
                const isVertexTargetedMode =
                  buildMode === 'settlement' || buildMode === 'city';
                const isLegalVertex = legalVertexSet
                  ? legalVertexSet.has(vertex.id)
                  : !building;
                const isPlacementTarget = isVertexTargetedMode && isLegalVertex;
                const canHoverHighlight = !legalVertexSet || isLegalVertex;
                const isActive =
                  canHoverHighlight &&
                  currentHighlight?.kind === 'vertex' &&
                  currentHighlight.id === vertex.id;

                return (
                  <g
                    key={vertex.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onPointerEnter={() => updateHovered({ kind: 'vertex', id: vertex.id })}
                    onPointerLeave={() => clearHoveredIfMatches({ kind: 'vertex', id: vertex.id })}
                    onClick={(event) => {
                      event.stopPropagation();
                      handleSelect({ kind: 'vertex', id: vertex.id });
                    }}
                    style={{ cursor: isPlacementTarget ? 'pointer' : 'default' }}
                  >
                    {(isActive || isPlacementTarget) && (
                      <circle
                        r={isActive ? 15 : 12}
                        fill={
                          isActive
                            ? 'rgba(251, 191, 36, 0.44)'
                            : 'rgba(251, 191, 36, 0.28)'
                        }
                        stroke={isPlacementTarget ? '#fde047' : 'none'}
                        strokeWidth={isPlacementTarget ? 1.5 : 0}
                        pointerEvents="none"
                      />
                    )}

                    {building ? (
                      <IsometricBuildingMiniature
                        color={building.color}
                        isCity={building.isCity}
                      />
                    ) : (
                      <circle
                        r={isActive ? 7.5 : isPlacementTarget ? 6.4 : 3}
                        fill={
                          isActive
                            ? '#fbbf24'
                            : isPlacementTarget
                              ? '#fde047'
                              : 'rgba(20, 14, 8, 0.55)'
                        }
                        stroke={
                          isActive || isPlacementTarget
                            ? '#fffbeb'
                            : 'rgba(234, 215, 183, 0.42)'
                        }
                        strokeWidth={isActive || isPlacementTarget ? 2 : 1}
                        pointerEvents="none"
                      />
                    )}

                    <circle r={14} fill="transparent" />
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>

      {enableNavigation && (
        <div className="board-zoom-controls" aria-label="Controles de zoom del tablero">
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
