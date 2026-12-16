import type {
  BuildingType,
  CubeCoord,
  Edge,
  GameBoard,
  HexTile,
  MapMode,
  Point2D,
  Port,
  ResourceType,
  TerrainType,
  Vertex,
} from './types.ts';

export const BOARD_RADIUS = 2;

export const TERRAIN_COUNTS: Readonly<Record<TerrainType, number>> = {
  wood: 4,
  sheep: 4,
  wheat: 4,
  brick: 3,
  ore: 3,
  desert: 1,
};

export const TERRAIN_POOL: readonly TerrainType[] = [
  ...Array<TerrainType>(TERRAIN_COUNTS.wood).fill('wood'),
  ...Array<TerrainType>(TERRAIN_COUNTS.sheep).fill('sheep'),
  ...Array<TerrainType>(TERRAIN_COUNTS.wheat).fill('wheat'),
  ...Array<TerrainType>(TERRAIN_COUNTS.brick).fill('brick'),
  ...Array<TerrainType>(TERRAIN_COUNTS.ore).fill('ore'),
  ...Array<TerrainType>(TERRAIN_COUNTS.desert).fill('desert'),
];

/** Standard 18 Catan number tokens (2..12 excluding 7). */
export const NUMBER_TOKENS: readonly number[] = [
  2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12,
];

export const CUBE_DIRECTIONS: readonly CubeCoord[] = [
  { q: 1, r: 0, s: -1 },
  { q: 1, r: -1, s: 0 },
  { q: 0, r: -1, s: 1 },
  { q: -1, r: 0, s: 1 },
  { q: -1, r: 1, s: 0 },
  { q: 0, r: 1, s: -1 },
];

/**
 * Exact integer lattice offsets (du, dv) for the 6 corners of a pointy-top hex
 * in clockwise order starting at -90 deg (top).
 */
const POINTY_CORNER_OFFSETS: readonly { readonly du: number; readonly dv: number }[] = [
  { du: 0, dv: -2 },
  { du: 1, dv: -1 },
  { du: 1, dv: 1 },
  { du: 0, dv: 2 },
  { du: -1, dv: 1 },
  { du: -1, dv: -1 },
];

const SQRT3 = Math.sqrt(3);
const RED_NUMBERS = new Set([6, 8]);

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function hexId(coord: CubeCoord): string {
  return `h:${normalizeZero(coord.q)},${normalizeZero(coord.r)},${normalizeZero(coord.s)}`;
}

export function vertexIdFromLattice(u: number, v: number): string {
  return `v:${normalizeZero(u)},${normalizeZero(v)}`;
}

export function edgeIdFromVertices(
  a: { readonly id: string; readonly u: number; readonly v: number },
  b: { readonly id: string; readonly u: number; readonly v: number },
): { readonly id: string; readonly vertexIds: readonly [string, string] } {
  const aFirst = a.v < b.v || (a.v === b.v && a.u <= b.u);
  const first = aFirst ? a : b;
  const second = aFirst ? b : a;
  return {
    id: `e:${first.id}|${second.id}`,
    vertexIds: [first.id, second.id],
  };
}

export function addCubeCoords(a: CubeCoord, b: CubeCoord): CubeCoord {
  return {
    q: normalizeZero(a.q + b.q),
    r: normalizeZero(a.r + b.r),
    s: normalizeZero(a.s + b.s),
  };
}

export function hexDistance(a: CubeCoord, b: CubeCoord): number {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.s - b.s)) / 2;
}

export function areHexesAdjacent(a: CubeCoord, b: CubeCoord): boolean {
  return hexDistance(a, b) === 1;
}

export function generateHexCoords(radius: number = BOARD_RADIUS): CubeCoord[] {
  const coords: CubeCoord[] = [];
  for (let r = -radius; r <= radius; r++) {
    const qMin = Math.max(-radius, -r - radius);
    const qMax = Math.min(radius, -r + radius);
    for (let q = qMin; q <= qMax; q++) {
      const s = normalizeZero(-q - r);
      coords.push({ q: normalizeZero(q), r: normalizeZero(r), s });
    }
  }
  return coords;
}

export function cubeToPixel(coord: CubeCoord, size: number): Point2D {
  return {
    x: size * SQRT3 * (coord.q + coord.r / 2),
    y: size * 1.5 * coord.r,
  };
}

export function latticeToPixel(u: number, v: number, size: number): Point2D {
  return {
    x: size * (SQRT3 / 2) * u,
    y: size * 0.5 * v,
  };
}

export function getHexCorners(coord: CubeCoord, size: number): Point2D[] {
  const uc = 2 * coord.q + coord.r;
  const vc = 3 * coord.r;
  return POINTY_CORNER_OFFSETS.map(({ du, dv }) =>
    latticeToPixel(uc + du, vc + dv, size),
  );
}

export function getProbabilityPips(token: number | null): number {
  if (token === null || token === 7) {
    return 0;
  }
  return Math.max(0, 6 - Math.abs(7 - token));
}

/** Cards that a port or citadel collects each time the number of `hex` comes up. */
export function getHexYield(hex: HexTile, building: BuildingType): number {
  return (building === 'city' ? 2 : 1) * (hex.isRich ? 2 : 1);
}

/** Pips of a tile as far as anyone can see: fog, reefs and water give none; rich tiles, double. */
export function getVisiblePips(hex: HexTile | undefined): number {
  if (!hex || hex.isHidden || hex.terrain === 'desert') return 0;
  return getProbabilityPips(hex.numberToken) * getHexYield(hex, 'settlement');
}

export interface VertexPips {
  readonly pips: number;
  /** Adjacent tiles still under the fog, which may add to the sum. */
  readonly hiddenHexes: number;
}

/** Sum of the pips around a vertex, to compare building sites. */
export function getVertexPips(board: GameBoard, vertexId: string): VertexPips {
  const hexes = (board.verticesById[vertexId]?.adjacentHexIds ?? []).map((id) => board.hexesById[id]);
  return {
    pips: hexes.reduce((sum, hex) => sum + getVisiblePips(hex), 0),
    hiddenHexes: hexes.filter((hex) => hex?.isHidden).length,
  };
}

export function isRedNumber(token: number | null): boolean {
  return token !== null && RED_NUMBERS.has(token);
}

interface MutableVertex {
  readonly id: string;
  readonly u: number;
  readonly v: number;
  readonly adjacentHexIds: Set<string>;
  readonly adjacentVertexIds: Set<string>;
  readonly adjacentEdgeIds: Set<string>;
}

interface MutableEdge {
  readonly id: string;
  readonly vertexIds: readonly [string, string];
  readonly adjacentHexIds: Set<string>;
}

export interface BoardTopology {
  readonly hexCoordsById: Readonly<Record<string, CubeCoord>>;
  readonly hexVertexIds: Readonly<Record<string, readonly string[]>>;
  readonly hexEdgeIds: Readonly<Record<string, readonly string[]>>;
  readonly vertices: readonly Vertex[];
  readonly edges: readonly Edge[];
}

/**
 * Builds the deduplicated graph of hexes, vertices, and edges for a cube grid.
 */
export function buildBoardTopology(coords: readonly CubeCoord[]): BoardTopology {
  const vertexMap = new Map<string, MutableVertex>();
  const edgeMap = new Map<string, MutableEdge>();
  const hexCoordsById: Record<string, CubeCoord> = {};
  const hexVertexIds: Record<string, readonly string[]> = {};
  const hexEdgeIds: Record<string, readonly string[]> = {};

  for (const coord of coords) {
    const hId = hexId(coord);
    hexCoordsById[hId] = coord;

    const uc = 2 * coord.q + coord.r;
    const vc = 3 * coord.r;

    const cornerVertices: MutableVertex[] = [];
    for (const { du, dv } of POINTY_CORNER_OFFSETS) {
      const u = normalizeZero(uc + du);
      const v = normalizeZero(vc + dv);
      const vId = vertexIdFromLattice(u, v);

      let vertex = vertexMap.get(vId);
      if (!vertex) {
        vertex = {
          id: vId,
          u,
          v,
          adjacentHexIds: new Set<string>(),
          adjacentVertexIds: new Set<string>(),
          adjacentEdgeIds: new Set<string>(),
        };
        vertexMap.set(vId, vertex);
      }
      vertex.adjacentHexIds.add(hId);
      cornerVertices.push(vertex);
    }

    const hEdges: string[] = [];
    for (let i = 0; i < 6; i++) {
      const a = cornerVertices[i];
      const b = cornerVertices[(i + 1) % 6];
      const { id: eId, vertexIds } = edgeIdFromVertices(a, b);

      let edge = edgeMap.get(eId);
      if (!edge) {
        edge = {
          id: eId,
          vertexIds,
          adjacentHexIds: new Set<string>(),
        };
        edgeMap.set(eId, edge);
      }
      edge.adjacentHexIds.add(hId);

      a.adjacentVertexIds.add(b.id);
      b.adjacentVertexIds.add(a.id);
      a.adjacentEdgeIds.add(eId);
      b.adjacentEdgeIds.add(eId);

      hEdges.push(eId);
    }

    hexVertexIds[hId] = cornerVertices.map((vertex) => vertex.id);
    hexEdgeIds[hId] = hEdges;
  }

  const vertices: Vertex[] = Array.from(vertexMap.values())
    .sort((a, b) => (a.v !== b.v ? a.v - b.v : a.u - b.u))
    .map((vertex) => ({
      id: vertex.id,
      u: vertex.u,
      v: vertex.v,
      adjacentHexIds: Array.from(vertex.adjacentHexIds).sort(),
      adjacentVertexIds: Array.from(vertex.adjacentVertexIds).sort(),
      adjacentEdgeIds: Array.from(vertex.adjacentEdgeIds).sort(),
    }));

  const edges: Edge[] = Array.from(edgeMap.values())
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((edge) => ({
      id: edge.id,
      vertexIds: edge.vertexIds,
      adjacentHexIds: Array.from(edge.adjacentHexIds).sort(),
    }));

  return {
    hexCoordsById,
    hexVertexIds,
    hexEdgeIds,
    vertices,
    edges,
  };
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function hasAdjacentRedNumbers(
  resourceHexes: readonly { readonly id: string; readonly coord: CubeCoord }[],
  tokensByHexId: ReadonlyMap<string, number>,
): boolean {
  for (let i = 0; i < resourceHexes.length; i++) {
    const a = resourceHexes[i];
    const tokenA = tokensByHexId.get(a.id);
    if (tokenA === undefined || !isRedNumber(tokenA)) {
      continue;
    }
    for (let j = i + 1; j < resourceHexes.length; j++) {
      const b = resourceHexes[j];
      const tokenB = tokensByHexId.get(b.id);
      if (tokenB !== undefined && isRedNumber(tokenB) && areHexesAdjacent(a.coord, b.coord)) {
        return true;
      }
    }
  }
  return false;
}

function assignTokensWithBacktracking(
  resourceHexes: readonly { readonly id: string; readonly coord: CubeCoord }[],
  rng: () => number,
): Map<string, number> {
  const redTokens = shuffle(
    NUMBER_TOKENS.filter((token) => isRedNumber(token)),
    rng,
  );
  const nonRedTokens = shuffle(
    NUMBER_TOKENS.filter((token) => !isRedNumber(token)),
    rng,
  );

  const candidateIndices = shuffle(
    resourceHexes.map((_, index) => index),
    rng,
  );
  const chosenIndices: number[] = [];

  function backtrack(startPos: number): boolean {
    if (chosenIndices.length === redTokens.length) {
      return true;
    }
    for (let pos = startPos; pos < candidateIndices.length; pos++) {
      const idx = candidateIndices[pos];
      const candidate = resourceHexes[idx];
      const conflicts = chosenIndices.some((chosenIdx) =>
        areHexesAdjacent(candidate.coord, resourceHexes[chosenIdx].coord),
      );
      if (conflicts) {
        continue;
      }
      chosenIndices.push(idx);
      if (backtrack(pos + 1)) {
        return true;
      }
      chosenIndices.pop();
    }
    return false;
  }

  if (!backtrack(0)) {
    throw new Error('Failed to place red number tokens without adjacent conflicts.');
  }

  const chosenSet = new Set(chosenIndices);
  const result = new Map<string, number>();

  chosenIndices.forEach((hexIdx, tokenIdx) => {
    result.set(resourceHexes[hexIdx].id, redTokens[tokenIdx]);
  });

  let nonRedCursor = 0;
  for (let i = 0; i < resourceHexes.length; i++) {
    if (!chosenSet.has(i)) {
      result.set(resourceHexes[i].id, nonRedTokens[nonRedCursor]);
      nonRedCursor++;
    }
  }

  return result;
}

const ORIGIN: CubeCoord = { q: 0, r: 0, s: 0 };

interface TileContent {
  readonly terrain: TerrainType;
  readonly token: number | null;
  readonly isSea?: boolean;
  readonly isRich?: boolean;
}

const ISLE_RING: readonly TileContent[] = [
  ...Array<TileContent>(4).fill({ terrain: 'desert', token: null, isSea: true }),
  ...Array<TileContent>(2).fill({ terrain: 'desert', token: null }),
];
const ISLE_OUTER_TERRAINS: readonly TerrainType[] = [
  'wood', 'wood', 'wood', 'brick', 'brick', 'brick', 'wheat', 'wheat', 'wheat', 'sheep', 'sheep',
];
/** The only other volcano is a poor one, so obsidian is fought over at the centre. */
const ISLE_OUTER_ORE_TOKEN = 3;
const ISLE_OUTER_TOKENS: readonly number[] = [4, 4, 5, 5, 6, 8, 9, 9, 10, 10, 11];

/** Isla de Obsidiana: central volcano, ring of water and reefs, and a fertile outer ring. */
function layOutObsidianIsle(coords: readonly CubeCoord[], rng: () => number): TileContent[] {
  const ring = shuffle(ISLE_RING, rng);
  const centreToken = rng() < 0.5 ? 6 : 8;
  const terrains = shuffle(ISLE_OUTER_TERRAINS, rng);
  const outerIds = coords.filter((c) => hexDistance(c, ORIGIN) === 2);
  let outer: TileContent[];
  let attempts = 0;
  do {
    attempts++;
    outer = shuffle(
      [
        ...shuffle(ISLE_OUTER_TOKENS, rng).map((token, i) => ({ terrain: terrains[i], token })),
        { terrain: 'ore' as const, token: ISLE_OUTER_ORE_TOKEN },
      ],
      rng,
    );
  } while (
    attempts < 200 &&
    outer.some((a, i) =>
      outer.some(
        (b, j) =>
          i < j && isRedNumber(a.token) && isRedNumber(b.token) && areHexesAdjacent(outerIds[i], outerIds[j]),
      ),
    )
  );
  return coords.map((coord) => {
    const distance = hexDistance(coord, ORIGIN);
    if (distance === 0) return { terrain: 'ore', token: centreToken, isRich: true };
    return (distance === 1 ? ring.pop() : outer.pop())!;
  });
}

function assignNumberTokens(
  resourceHexes: readonly { readonly id: string; readonly coord: CubeCoord }[],
  rng: () => number,
  mapMode: MapMode,
): Map<string, number> {
  const maxRandomAttempts = 500;

  for (let attempt = 0; attempt < maxRandomAttempts; attempt++) {
    const shuffledTokens = shuffle(NUMBER_TOKENS, rng);
    const candidate = new Map<string, number>();
    for (let i = 0; i < resourceHexes.length; i++) {
      candidate.set(resourceHexes[i].id, shuffledTokens[i]);
    }
    if (mapMode === 'random' || !hasAdjacentRedNumbers(resourceHexes, candidate)) {
      return candidate;
    }
  }

  return assignTokensWithBacktracking(resourceHexes, rng);
}

const PORT_SPECS: readonly { readonly ratio: 2 | 3; readonly resource: ResourceType | null }[] = [
  { ratio: 3, resource: null },
  { ratio: 3, resource: null },
  { ratio: 3, resource: null },
  { ratio: 3, resource: null },
  { ratio: 2, resource: 'wood' },
  { ratio: 2, resource: 'brick' },
  { ratio: 2, resource: 'sheep' },
  { ratio: 2, resource: 'wheat' },
  { ratio: 2, resource: 'ore' },
];

export function generatePorts(
  edges: readonly Edge[],
  verticesById: Readonly<Record<string, Vertex>>,
  rng: () => number,
): Port[] {
  const coastalEdges = edges
    .filter((edge) => edge.adjacentHexIds.length === 1)
    .map((edge) => {
      const vA = verticesById[edge.vertexIds[0]];
      const vB = verticesById[edge.vertexIds[1]];
      const pA = latticeToPixel(vA.u, vA.v, 1);
      const pB = latticeToPixel(vB.u, vB.v, 1);
      const midX = (pA.x + pB.x) / 2;
      const midY = (pA.y + pB.y) / 2;
      return {
        edge,
        angle: Math.atan2(midY, midX),
      };
    })
    .sort((a, b) => a.angle - b.angle);

  if (coastalEdges.length < PORT_SPECS.length) {
    return [];
  }

  const shuffledSpecs = shuffle(PORT_SPECS, rng);
  return shuffledSpecs.map((spec, idx) => {
    const coastalIndex = Math.floor((idx * coastalEdges.length) / PORT_SPECS.length);
    const chosen = coastalEdges[coastalIndex].edge;
    return {
      id: `port:${chosen.id}`,
      edgeId: chosen.id,
      vertexIds: chosen.vertexIds,
      ratio: spec.ratio,
      resource: spec.resource,
    };
  });
}

/**
 * Generates a randomized radius-2 Catan board (19 hexes, 54 vertices, 72 edges, 9 ports)
 * with the robber on the desert. In 'balanced' mode (default) no red numbers (6 or 8)
 * are adjacent; 'random' mode lets the tokens fall anywhere. 'fog' and 'obsidian_isle' are
 * scenarios on the same grid (see MapMode).
 */
export function generateBoard(
  rng: () => number = Math.random,
  mapMode: MapMode = 'balanced',
): GameBoard {
  const coords = generateHexCoords(BOARD_RADIUS);
  const topology = buildBoardTopology(coords);
  const isle = mapMode === 'obsidian_isle' ? layOutObsidianIsle(coords, rng) : null;
  const terrains = isle ? isle.map((tile) => tile.terrain) : shuffle(TERRAIN_POOL, rng);
  const isFoggy = (coord: CubeCoord) => mapMode === 'fog' && hexDistance(coord, ORIGIN) === BOARD_RADIUS;

  // The corsair starts in plain sight, and every tile under the fog rewards its finder.
  const desertIndex = terrains.indexOf('desert');
  if (isFoggy(coords[desertIndex])) {
    const inner = coords.flatMap((coord, index) => (isFoggy(coord) ? [] : [index]));
    const swap = inner[Math.floor(rng() * inner.length)];
    terrains[desertIndex] = terrains[swap];
    terrains[swap] = 'desert';
  }

  const hexDescriptors = coords.map((coord, index) => ({
    id: hexId(coord),
    coord,
    terrain: terrains[index],
  }));

  const resourceHexes = hexDescriptors.filter((hex) => hex.terrain !== 'desert');
  const tokensByHexId = isle
    ? new Map(hexDescriptors.map((hex, index) => [hex.id, isle[index].token]))
    : assignNumberTokens(resourceHexes, rng, mapMode);

  const robberHexId =
    hexDescriptors.find((hex, index) => hex.terrain === 'desert' && !isle?.[index].isSea)?.id ?? '';
  const hexes: HexTile[] = hexDescriptors.map((hex, index) => {
    const isDesert = hex.terrain === 'desert';
    return {
      id: hex.id,
      coord: hex.coord,
      terrain: hex.terrain,
      numberToken: isDesert ? null : (tokensByHexId.get(hex.id) ?? null),
      hasRobber: hex.id === robberHexId,
      ...(isFoggy(hex.coord) ? { isHidden: true } : {}),
      ...(isle?.[index].isSea ? { isSea: true } : {}),
      ...(isle?.[index].isRich ? { isRich: true } : {}),
      vertexIds: topology.hexVertexIds[hex.id],
      edgeIds: topology.hexEdgeIds[hex.id],
    };
  });

  const hexesById: Record<string, HexTile> = {};
  for (const hex of hexes) {
    hexesById[hex.id] = hex;
  }

  const verticesById: Record<string, Vertex> = {};
  for (const vertex of topology.vertices) {
    verticesById[vertex.id] = vertex;
  }

  const edgesById: Record<string, Edge> = {};
  for (const edge of topology.edges) {
    edgesById[edge.id] = edge;
  }

  const ports = generatePorts(topology.edges, verticesById, rng);

  return {
    radius: BOARD_RADIUS,
    hexes,
    vertices: topology.vertices,
    edges: topology.edges,
    ports,
    hexesById,
    verticesById,
    edgesById,
    robberHexId,
    mapMode,
  };
}
