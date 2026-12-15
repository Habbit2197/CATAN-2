import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  cubeToPixel,
  getHexCorners,
  getProbabilityPips,
  isRedNumber,
  latticeToPixel,
} from '../core/hexMath.ts';
import type { GameBoard, HexTile, TerrainType } from '../core/types.ts';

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
    label: 'Bosque',
    gradientStart: '#23643a',
    gradientEnd: '#143b22',
    accent: '#86efac',
  },
  sheep: {
    label: 'Pasto',
    gradientStart: '#72b84a',
    gradientEnd: '#49862b',
    accent: '#f0fdf4',
  },
  wheat: {
    label: 'Campo',
    gradientStart: '#eab13d',
    gradientEnd: '#b87d14',
    accent: '#fef3c7',
  },
  brick: {
    label: 'Colina',
    gradientStart: '#c95c3f',
    gradientEnd: '#8f3620',
    accent: '#fed7aa',
  },
  ore: {
    label: 'Montaña',
    gradientStart: '#637384',
    gradientEnd: '#3b4754',
    accent: '#e2e8f0',
  },
  desert: {
    label: 'Desierto',
    gradientStart: '#dcc188',
    gradientEnd: '#b39252',
    accent: '#6b4f1d',
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampPan(x: number, y: number, scale: number): { readonly x: number; readonly y: number } {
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
      opacity={terrain === 'desert' ? 0.5 : 0.92}
    >
      {terrain === 'wood' && (
        <g fill={color}>
          <polygon points="-10,6 -4,-7 2,6" opacity={0.78} />
          <polygon points="0,7 6,-6 12,7" opacity={0.78} />
          <polygon points="-5,9 1,-11 7,9" />
          <rect x="-0.6" y="9" width="2.8" height="4" rx="0.8" fill="#14532d" />
        </g>
      )}

      {terrain === 'sheep' && (
        <g fill={color}>
          <circle cx="-4" cy="-1" r="4.5" />
          <circle cx="2" cy="-3" r="5" />
          <circle cx="7" cy="0" r="4.2" />
          <circle cx="1" cy="2" r="4.8" />
          <circle cx="-8.5" cy="1" r="2.7" fill="#334155" />
          <line
            x1="-3"
            y1="5"
            x2="-3"
            y2="9.5"
            stroke="#334155"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="4.5"
            y1="5"
            x2="4.5"
            y2="9.5"
            stroke="#334155"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {terrain === 'wheat' && (
        <g stroke={color} strokeWidth="1.7" strokeLinecap="round" fill={color}>
          <line x1="0" y1="10" x2="0" y2="-9" />
          <ellipse cx="-3.5" cy="-4.5" rx="2.1" ry="3.4" transform="rotate(-28 -3.5 -4.5)" />
          <ellipse cx="3.5" cy="-4.5" rx="2.1" ry="3.4" transform="rotate(28 3.5 -4.5)" />
          <ellipse cx="-3.8" cy="1.2" rx="2.1" ry="3.4" transform="rotate(-32 -3.8 1.2)" />
          <ellipse cx="3.8" cy="1.2" rx="2.1" ry="3.4" transform="rotate(32 3.8 1.2)" />
          <ellipse cx="0" cy="-9.5" rx="2" ry="3.2" />
        </g>
      )}

      {terrain === 'brick' && (
        <g fill={color} stroke="#7c2d12" strokeWidth="0.9">
          <rect x="-11" y="2" width="10" height="5.5" rx="1" />
          <rect x="0.5" y="2" width="10" height="5.5" rx="1" />
          <rect x="-5.2" y="-4.5" width="10.4" height="5.5" rx="1" />
          <rect x="-10" y="-10.5" width="8.5" height="5" rx="1" opacity="0.88" />
          <rect x="0.5" y="-10.5" width="8.5" height="5" rx="1" opacity="0.88" />
        </g>
      )}

      {terrain === 'ore' && (
        <g>
          <polygon points="-13,8 -3,-10 7,8" fill="#cbd5e1" />
          <polygon points="-3,-10 1.2,-2.4 -2,-1.2 -4.2,-3.2 -6.5,-2" fill="#ffffff" />
          <polygon points="-1,8 6.5,-6 14,8" fill="#94a3b8" />
          <polygon points="6.5,-6 9.5,-0.5 7,0.4 5.2,-1.2 3.8,-0.2" fill="#f8fafc" />
        </g>
      )}

      {terrain === 'desert' && (
        <g fill="none" stroke={color} strokeWidth="1.9" strokeLinecap="round">
          <path d="M-13,4 Q-6,-2 1,4 T14,4" />
          <path d="M-9,9 Q-2,4 5,9 T12,9" opacity="0.7" />
        </g>
      )}
    </g>
  );
}

function RobberPawn({
  cx,
  cy,
  hexSize,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly hexSize: number;
}) {
  const scale = hexSize / 64;
  return (
    <g
      transform={`translate(${cx}, ${cy}) scale(${scale})`}
      pointerEvents="none"
      filter="url(#catan-token-shadow)"
    >
      <circle
        cx="0"
        cy="2"
        r="19"
        fill="rgba(24, 24, 27, 0.2)"
        stroke="rgba(255, 255, 255, 0.32)"
        strokeWidth="1.2"
        strokeDasharray="3 2.5"
      />
      <ellipse cx="0" cy="14" rx="11.5" ry="4" fill="rgba(0, 0, 0, 0.35)" />
      <path
        d="M -9 13 C -9 6, -6 2, -4.5 -1 C -7 -3, -7 -9.5, 0 -9.5 C 7 -9.5, 7 -3, 4.5 -1 C 6 2, 9 6, 9 13 Z"
        fill="url(#catan-robber-grad)"
        stroke="#e4e4e7"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="-1.8" cy="-5.2" r="1.4" fill="rgba(255,255,255,0.4)" />
    </g>
  );
}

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
  const radius = hexSize * 0.3;
  const pipRadius = Math.max(1.3, hexSize * 0.024);
  const pipSpacing = Math.max(3.6, hexSize * 0.066);
  const pipStartX = -((pips - 1) * pipSpacing) / 2;
  const inkColor = red ? '#dc2626' : '#1e293b';

  return (
    <g
      transform={`translate(${cx}, ${cy})`}
      pointerEvents="none"
      filter="url(#catan-token-shadow)"
    >
      {isProducing && (
        <circle
          cx="0"
          cy="0"
          r={radius + 5}
          fill="rgba(253, 224, 71, 0.4)"
          stroke="#fde047"
          strokeWidth="2"
        />
      )}
      <circle
        cx="0"
        cy="0"
        r={radius}
        fill="url(#catan-token-grad)"
        stroke={isProducing ? '#facc15' : red ? '#fca5a5' : '#d6c6a5'}
        strokeWidth={isProducing ? '2.4' : '1.8'}
      />
      <circle
        cx="0"
        cy="0"
        r={radius - 2.4}
        fill="none"
        stroke={red ? 'rgba(220, 38, 38, 0.25)' : 'rgba(120, 95, 55, 0.22)'}
        strokeWidth="0.9"
      />
      <text
        x="0"
        y={-radius * 0.05}
        textAnchor="middle"
        dominantBaseline="central"
        fill={inkColor}
        fontSize={hexSize * 0.28}
        fontWeight={800}
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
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

function SettlementShape({
  color,
  isCity,
}: {
  readonly color: string;
  readonly isCity: boolean;
}) {
  if (isCity) {
    return (
      <g pointerEvents="none" filter="url(#catan-token-shadow)">
        <path
          d="M -10 8 L -10 -3 L -4 -9 L 2 -3 L 2 -1 L 10 -1 L 10 8 Z"
          fill={color}
          stroke="#f8fafc"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </g>
    );
  }

  return (
    <g pointerEvents="none" filter="url(#catan-token-shadow)">
      <path
        d="M -7.5 7 L -7.5 -1.5 L 0 -8 L 7.5 -1.5 L 7.5 7 Z"
        fill={color}
        stroke="#f8fafc"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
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
  const iconY = hex.terrain === 'desert' ? center.y + hexSize * 0.44 : center.y - hexSize * 0.46;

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
      <polygon
        points={points}
        fill={`url(#catan-terrain-${hex.terrain})`}
        stroke={
          isProducing
            ? '#fde047'
            : isRobberTarget && isHighlighted
              ? '#fb7185'
              : isRobberTarget
                ? 'rgba(251, 113, 133, 0.7)'
                : isHighlighted
                  ? '#fde68a'
                  : 'rgba(248, 244, 232, 0.35)'
        }
        strokeWidth={
          isProducing ? 3.2 : isRobberTarget ? 2.4 : isHighlighted ? 2.4 : 1.2
        }
        strokeLinejoin="round"
      />

      {isRobberTarget && (
        <polygon
          points={points}
          fill={isHighlighted ? 'rgba(244, 63, 94, 0.22)' : 'rgba(244, 63, 94, 0.08)'}
          stroke="rgba(253, 164, 175, 0.65)"
          strokeWidth={1.5}
          strokeDasharray="6 4"
          pointerEvents="none"
        />
      )}

      {isProducing && (
        <polygon
          key={`pulse-${hex.id}-${highlightPulseKey}`}
          points={points}
          className="hex-produce-glow"
          fill="rgba(253, 224, 71, 0.34)"
          stroke="#fef08a"
          strokeWidth={4}
          strokeLinejoin="round"
          pointerEvents="none"
        />
      )}

      {/* Subtle inner bevel highlight */}
      <polygon
        points={points}
        fill={isHighlighted ? 'rgba(255, 255, 255, 0.09)' : 'none'}
        stroke="rgba(255, 255, 255, 0.14)"
        strokeWidth={0.8}
        transform={`translate(${center.x}, ${center.y}) scale(0.955) translate(${-center.x}, ${-center.y})`}
        pointerEvents="none"
      />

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
        <RobberPawn cx={center.x} cy={center.y - hexSize * 0.04} hexSize={hexSize} />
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

  // Native non-passive wheel listener for smooth zoom toward cursor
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
    // Don't hijack clicks on floating zoom buttons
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
    const radius = islandCircumradius + hexSize * 0.8;
    const halfExtent = radius + 24;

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
          aria-label="Tablero hexagonal de Catan con 19 hexágonos, 54 vértices y 72 aristas"
          onClick={() => handleSelect(null)}
        >
          <defs>
            <radialGradient id="catan-ocean-grad" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#1c648f" />
              <stop offset="65%" stopColor="#0f4468" />
              <stop offset="100%" stopColor="#082840" />
            </radialGradient>

            <linearGradient id="catan-token-grad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fffdf6" />
              <stop offset="100%" stopColor="#efe3c8" />
            </linearGradient>

            <linearGradient id="catan-robber-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3f3f46" />
              <stop offset="55%" stopColor="#18181b" />
              <stop offset="100%" stopColor="#09090b" />
            </linearGradient>

            {(Object.keys(TERRAIN_VISUALS) as TerrainType[]).map((terrain) => {
              const visual = TERRAIN_VISUALS[terrain];
              return (
                <linearGradient
                  key={terrain}
                  id={`catan-terrain-${terrain}`}
                  x1="15%"
                  y1="0%"
                  x2="85%"
                  y2="100%"
                >
                  <stop offset="0%" stopColor={visual.gradientStart} />
                  <stop offset="100%" stopColor={visual.gradientEnd} />
                </linearGradient>
              );
            })}

            <filter id="catan-token-shadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2.5" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.4" />
            </filter>

            <filter id="catan-board-shadow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#020617" floodOpacity="0.55" />
            </filter>
          </defs>

          {/* Ocean backdrop medallion */}
          <circle
            cx="0"
            cy="0"
            r={oceanRadius}
            fill="url(#catan-ocean-grad)"
            stroke="#2a7aa8"
            strokeWidth="3"
            filter="url(#catan-board-shadow)"
          />
          <circle
            cx="0"
            cy="0"
            r={oceanRadius - 8}
            fill="none"
            stroke="rgba(186, 230, 253, 0.2)"
            strokeWidth="1"
            strokeDasharray="6 6"
          />

          {/* Coastal sand shoreline silhouette behind the 19 hexes */}
          <g pointerEvents="none">
            {shorelineHexPolygons.map((points, index) => (
              <polygon
                key={index}
                points={points}
                fill="#e2c992"
                stroke="#e2c992"
                strokeWidth={hexSize * 0.19}
                strokeLinejoin="round"
              />
            ))}
            {shorelineHexPolygons.map((points, index) => (
              <polygon
                key={`foam-${index}`}
                points={points}
                fill="none"
                stroke="rgba(186, 230, 253, 0.28)"
                strokeWidth={hexSize * 0.29}
                strokeLinejoin="round"
              />
            ))}
          </g>

          {/* 19 Hex Tiles */}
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

          {/* 72 Interactive Edges (Roads) */}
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
                    <>
                      <line
                        x1={pA.x}
                        y1={pA.y}
                        x2={pB.x}
                        y2={pB.y}
                        stroke="#f8fafc"
                        strokeWidth={9}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                      <line
                        x1={pA.x}
                        y1={pA.y}
                        x2={pB.x}
                        y2={pB.y}
                        stroke={roadColor}
                        strokeWidth={6}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    </>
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
                            : 'rgba(248, 240, 222, 0.28)'
                      }
                      strokeWidth={isActive ? 6 : showRoadTarget ? 4.2 : 1.8}
                      strokeLinecap="round"
                      pointerEvents="none"
                    />
                  )}

                  {/* Wide hit target for effortless mouse & touch targeting */}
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

          {/* 54 Interactive Vertices (Settlement / City Intersections) */}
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
                          ? 'rgba(251, 191, 36, 0.42)'
                          : 'rgba(251, 191, 36, 0.26)'
                      }
                      stroke={isPlacementTarget ? '#fde047' : 'none'}
                      strokeWidth={isPlacementTarget ? 1.4 : 0}
                      pointerEvents="none"
                    />
                  )}

                  {building ? (
                    <SettlementShape color={building.color} isCity={building.isCity} />
                  ) : (
                    <circle
                      r={isActive ? 7.5 : isPlacementTarget ? 6.4 : 3.2}
                      fill={
                        isActive
                          ? '#fbbf24'
                          : isPlacementTarget
                            ? '#fde047'
                            : 'rgba(15, 23, 42, 0.72)'
                      }
                      stroke={
                        isActive || isPlacementTarget
                          ? '#fffbeb'
                          : 'rgba(248, 250, 252, 0.42)'
                      }
                      strokeWidth={isActive || isPlacementTarget ? 2 : 1.1}
                      pointerEvents="none"
                    />
                  )}

                  {/* Wide hit target for effortless mouse & touch targeting */}
                  <circle r={14} fill="transparent" />
                </g>
              );
            })}
          </g>
        </svg>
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
