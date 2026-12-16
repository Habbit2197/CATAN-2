import { cubeToPixel, getHexCorners, latticeToPixel } from '../../core/hexMath.ts';
import type { GameBoard, Point2D, ResourceType, TerrainType } from '../../core/types.ts';

/** Fraction of the hex radius used by the raised top face (the rest is the bevel gap). */
export const TILE_INSET = 0.935;
/** Extrusion depth of a tile as a fraction of the hex size. */
export const TILE_DEPTH = 0.12;
/** Visible wall of a tile. The seam between two tiles is 0.13 high, so a thread of soil still shows. */
export const TILE_WALL = 0.112;
/** Light comes from the top-left; every cast shadow is offset by this vector (× hexSize). */
export const SHADOW_VECTOR = { x: 0.05, y: 0.085 } as const;

export interface HexGeo {
  readonly id: string;
  readonly terrain: TerrainType;
  readonly token: number | null;
  readonly surface: 'land' | 'sea' | 'fog';
  readonly isRich: boolean;
  readonly isIslet: boolean;
  readonly cx: number;
  readonly cy: number;
  readonly corners: readonly Point2D[];
  readonly points: string;
  /** Deterministic 0/1 used to mirror biome layouts so neighbouring tiles differ. */
  readonly variant: 0 | 1;
}

export interface EdgeGeo {
  readonly id: string;
  readonly a: Point2D;
  readonly b: Point2D;
}

export interface VertexGeo {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface PortGeo {
  readonly id: string;
  readonly ratio: 2 | 3;
  readonly resource: ResourceType | null;
  readonly a: Point2D;
  readonly b: Point2D;
  /** Medallion / sail anchor out at sea. */
  readonly bx: number;
  readonly by: number;
  /** Outward unit normal from the island. */
  readonly nx: number;
  readonly ny: number;
}

/** Closed outline of one island. */
export interface CoastGeo {
  readonly path: string;
  /** Surf grows from here. */
  readonly cx: number;
  readonly cy: number;
}

export interface BoardGeometry {
  readonly hexSize: number;
  readonly hexes: readonly HexGeo[];
  readonly hexById: Readonly<Record<string, HexGeo>>;
  readonly vertices: readonly VertexGeo[];
  readonly vertexPos: Readonly<Record<string, Point2D>>;
  readonly edges: readonly EdgeGeo[];
  readonly ports: readonly PortGeo[];
  readonly coasts: readonly CoastGeo[];
  /** The water tiles of «Rutas y Corsarios» are open sea, not lagoons inside an island. */
  readonly isArchipelago: boolean;
  readonly viewBox: string;
  readonly oceanRadius: number;
  readonly islandRadius: number;
}

export function pointsToString(points: readonly Point2D[]): string {
  return points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

/** Changes only when the island layout changes (not on every socket update). */
export function getBoardSignature(board: GameBoard): string {
  return `${board.radius}|${board.hexes
    .map((h) => `${h.id}:${h.isHidden ? 'fog' : `${h.isSea ? 'sea' : h.isObsidianIslet ? 'islet' : h.terrain}:${h.numberToken ?? '-'}`}`)
    .join(',')}|${board.ports.map((p) => p.id).join(',')}`;
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Perimeter edges chained in order, one outline per island. */
function buildCoasts(board: GameBoard, vertexPos: Record<string, Point2D>): CoastGeo[] {
  const isCoast = (hexIds: readonly string[]) =>
    board.isArchipelago
      ? hexIds.filter((id) => !board.hexesById[id].isSea).length === 1
      : hexIds.length === 1;
  const adjacency = new Map<string, string[]>();
  for (const edge of board.edges) {
    if (!isCoast(edge.adjacentHexIds)) continue;
    const [v1, v2] = edge.vertexIds;
    adjacency.set(v1, [...(adjacency.get(v1) ?? []), v2]);
    adjacency.set(v2, [...(adjacency.get(v2) ?? []), v1]);
  }

  const coasts: CoastGeo[] = [];
  const pending = new Set(adjacency.keys());
  for (const start of pending) {
    const outline: Point2D[] = [];
    let current: string | undefined = start;
    while (current !== undefined) {
      pending.delete(current);
      outline.push(vertexPos[current]);
      current = adjacency.get(current)!.find((id) => pending.has(id));
    }
    const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
    coasts.push({
      path: `${outline
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
        .join(' ')} Z`,
      cx: board.isArchipelago ? mean(outline.map((p) => p.x)) : 0,
      cy: board.isArchipelago ? mean(outline.map((p) => p.y)) : 0,
    });
  }
  return coasts;
}

/** Everything is drawn around the middle of the island, which «Gran Flota» has between two tiles. */
export function buildBoardGeometry(board: GameBoard, hexSize: number): BoardGeometry {
  const us = board.vertices.map((vertex) => vertex.u);
  const middle = latticeToPixel((Math.min(...us) + Math.max(...us)) / 2, 0, hexSize);
  const centred = ({ x, y }: Point2D): Point2D => ({ x: x - middle.x, y });

  const vertexPos: Record<string, Point2D> = {};
  for (const vertex of board.vertices) {
    vertexPos[vertex.id] = centred(latticeToPixel(vertex.u, vertex.v, hexSize));
  }

  const hexes: HexGeo[] = board.hexes
    .map((hex) => {
      const center = centred(cubeToPixel(hex.coord, hexSize));
      const corners = getHexCorners(hex.coord, hexSize).map(centred);
      return {
        id: hex.id,
        terrain: hex.terrain,
        token: hex.isHidden ? null : hex.numberToken,
        surface: (hex.isHidden ? 'fog' : hex.isSea ? 'sea' : 'land') as HexGeo['surface'],
        isRich: hex.isRich === true,
        isIslet: hex.isObsidianIslet === true,
        cx: center.x,
        cy: center.y,
        corners,
        points: pointsToString(corners),
        variant: (hashString(hex.id) % 2) as 0 | 1,
      };
    })
    // Back-to-front so lower tiles overlap the walls of the tiles above them.
    .sort((a, b) => a.cy - b.cy || a.cx - b.cx);

  const hexById: Record<string, HexGeo> = {};
  for (const hex of hexes) hexById[hex.id] = hex;

  const edges: EdgeGeo[] = board.edges.map((edge) => ({
    id: edge.id,
    a: vertexPos[edge.vertexIds[0]],
    b: vertexPos[edge.vertexIds[1]],
  }));

  const vertices: VertexGeo[] = board.vertices.map((vertex) => ({
    id: vertex.id,
    x: vertexPos[vertex.id].x,
    y: vertexPos[vertex.id].y,
  }));

  const ports: PortGeo[] = [];
  for (const port of board.ports) {
    const a = vertexPos[port.vertexIds[0]];
    const b = vertexPos[port.vertexIds[1]];
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    // Docks point away from the board or, in an archipelago, from the tile they belong to
    const shore = board.isArchipelago
      ? board.edgesById[port.edgeId].adjacentHexIds.find((id) => !board.hexesById[id].isSea)
      : undefined;
    const dx = mx - (shore ? hexById[shore].cx : 0);
    const dy = my - (shore ? hexById[shore].cy : 0);
    const dist = Math.max(1, Math.hypot(dx, dy));
    const nx = dx / dist;
    const ny = dy / dist;
    ports.push({
      id: port.id,
      ratio: port.ratio,
      resource: port.resource,
      a,
      b,
      bx: mx + nx * hexSize * 0.52,
      by: my + ny * hexSize * 0.52,
      nx,
      ny,
    });
  }

  const islandRadius = Math.max(...vertices.map(({ x, y }) => Math.hypot(x, y)));
  const oceanRadius = islandRadius + hexSize * 1.05;
  const halfExtent = oceanRadius + hexSize * 0.55;

  return {
    hexSize,
    hexes,
    hexById,
    vertices,
    vertexPos,
    edges,
    ports,
    coasts: buildCoasts(board, vertexPos),
    isArchipelago: board.isArchipelago === true,
    viewBox: `${-halfExtent} ${-halfExtent} ${halfExtent * 2} ${halfExtent * 2}`,
    oceanRadius,
    islandRadius,
  };
}
