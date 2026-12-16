import type {
  BoardSize,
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

/** «Gran Flota»: 30 tiles in rows of 3-4-5-6-5-4-3, so the widest row is not centred on q = 0. */
export const LARGE_BOARD_RADIUS = 3;

export const LARGE_TERRAIN_COUNTS: Readonly<Record<TerrainType, number>> = {
  wood: 6,
  sheep: 6,
  wheat: 6,
  brick: 5,
  ore: 5,
  desert: 2,
};

const LARGE_TERRAIN_POOL: readonly TerrainType[] = (
  Object.keys(LARGE_TERRAIN_COUNTS) as TerrainType[]
).flatMap((terrain) => Array<TerrainType>(LARGE_TERRAIN_COUNTS[terrain]).fill(terrain));

/** 28 tokens in the same proportions: three of each, two at both ends. */
export const LARGE_NUMBER_TOKENS: readonly number[] = [
  2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12,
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

export function generateLargeHexCoords(): CubeCoord[] {
  const coords: CubeCoord[] = [];
  for (let r = -LARGE_BOARD_RADIUS; r <= LARGE_BOARD_RADIUS; r++) {
    const qMin = -LARGE_BOARD_RADIUS + Math.max(0, -r);
    const rowLength = 2 * LARGE_BOARD_RADIUS - Math.abs(r);
    for (let q = qMin; q < qMin + rowLength; q++) {
      coords.push({ q: normalizeZero(q), r: normalizeZero(r), s: normalizeZero(-q - r) });
    }
  }
  return coords;
}

export function getBoardSizeOf(board: GameBoard): BoardSize {
  const largeRadius = board.isArchipelago ? ARCHIPELAGO_LAYOUTS.large.radius : LARGE_BOARD_RADIUS;
  return board.radius === largeRadius ? 'large' : 'standard';
}

/** Beyond the edge of the board there is only open sea. */
export function isSeaEdge(board: GameBoard, edge: Edge): boolean {
  return edge.adjacentHexIds.length === 1 || edge.adjacentHexIds.some((id) => board.hexesById[id].isSea);
}

export function isLandEdge(board: GameBoard, edge: Edge): boolean {
  return edge.adjacentHexIds.some((id) => !board.hexesById[id].isSea);
}

export function isLandVertex(board: GameBoard, vertex: Vertex): boolean {
  return vertex.adjacentHexIds.some((id) => !board.hexesById[id].isSea);
}

/** Tile ids of each group of land tiles that touch one another. */
export function getIslands(board: GameBoard): string[][] {
  const pending = new Map(board.hexes.filter((hex) => !hex.isSea).map((hex) => [hex.id, hex]));
  const islands: string[][] = [];
  for (const start of pending.values()) {
    pending.delete(start.id);
    const island = [start];
    // Grows while it is being walked
    for (const hex of island) {
      for (const direction of CUBE_DIRECTIONS) {
        const neighbour = pending.get(hexId(addCubeCoords(hex.coord, direction)));
        if (neighbour) {
          pending.delete(neighbour.id);
          island.push(neighbour);
        }
      }
    }
    islands.push(island.map((hex) => hex.id));
  }
  return islands;
}

/** Tiles of the islands with an Islote de Obsidiana, which can only be reached by ship. */
export function getOuterIsleHexIds(board: GameBoard): ReadonlySet<string> {
  return new Set(
    board.isArchipelago
      ? getIslands(board)
          .filter((island) => island.some((id) => board.hexesById[id].isObsidianIslet))
          .flat()
      : [],
  );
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
  if (hex.isObsidianIslet) return 1;
  return (building === 'city' ? 2 : 1) * (hex.isRich ? 2 : 1);
}

/** Pips of a tile as far as anyone can see: fog, reefs and water give none; rich tiles, double. */
export function getVisiblePips(hex: HexTile | undefined): number {
  if (!hex || hex.isHidden || (hex.terrain === 'desert' && !hex.isObsidianIslet)) return 0;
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
  tokens: readonly number[],
): Map<string, number> {
  const redTokens = shuffle(
    tokens.filter((token) => isRedNumber(token)),
    rng,
  );
  const nonRedTokens = shuffle(
    tokens.filter((token) => !isRedNumber(token)),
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

const RESOURCE_TERRAINS: readonly ResourceType[] = ['wood', 'sheep', 'wheat', 'brick', 'ore'];

const ORIGIN: CubeCoord = { q: 0, r: 0, s: 0 };

interface TileContent {
  readonly terrain: TerrainType;
  readonly token: number | null;
  readonly isSea?: boolean;
  readonly isRich?: boolean;
  readonly isObsidianIslet?: boolean;
}

const SEA_TILE: TileContent = { terrain: 'desert', token: null, isSea: true };
const REEF_TILE: TileContent = { terrain: 'desert', token: null };

interface IsleLayout {
  readonly centre: readonly CubeCoord[];
  /** Tokens of the second crater, if there is one: never red, since both touch. */
  readonly secondCraterTokens: readonly [number, number] | null;
  readonly ring: readonly TileContent[];
  readonly outerTerrains: readonly TerrainType[];
  readonly outerTokens: readonly number[];
  /** The other volcanoes are poor ones, so obsidian is fought over at the centre. */
  readonly outerOreTokens: readonly number[];
}

const ISLE_LAYOUTS: Readonly<Record<BoardSize, IsleLayout>> = {
  standard: {
    centre: [ORIGIN],
    secondCraterTokens: null,
    ring: [...Array<TileContent>(4).fill(SEA_TILE), ...Array<TileContent>(2).fill(REEF_TILE)],
    outerTerrains: [
      'wood', 'wood', 'wood', 'brick', 'brick', 'brick', 'wheat', 'wheat', 'wheat', 'sheep', 'sheep',
    ],
    outerTokens: [4, 4, 5, 5, 6, 8, 9, 9, 10, 10, 11],
    outerOreTokens: [3],
  },
  large: {
    centre: [{ q: -1, r: 0, s: 1 }, ORIGIN],
    secondCraterTokens: [4, 10],
    ring: [...Array<TileContent>(5).fill(SEA_TILE), ...Array<TileContent>(3).fill(REEF_TILE)],
    outerTerrains: [
      'wood', 'wood', 'wood', 'wood', 'wood', 'brick', 'brick', 'brick', 'brick', 'brick',
      'wheat', 'wheat', 'wheat', 'wheat', 'sheep', 'sheep', 'sheep', 'sheep',
    ],
    outerTokens: [2, 4, 4, 5, 5, 5, 6, 6, 8, 8, 9, 9, 9, 10, 10, 11, 11, 12],
    outerOreTokens: [3, 3],
  },
};

/** Isla de Obsidiana: central volcano, ring of water and reefs, and a fertile outer ring. */
function layOutObsidianIsle(
  coords: readonly CubeCoord[],
  rng: () => number,
  size: BoardSize,
): TileContent[] {
  const layout = ISLE_LAYOUTS[size];
  const distanceToCentre = (coord: CubeCoord) =>
    Math.min(...layout.centre.map((centre) => hexDistance(coord, centre)));
  const ring = shuffle(layout.ring, rng);
  const craterTokens = [rng() < 0.5 ? 6 : 8];
  if (layout.secondCraterTokens) {
    craterTokens.push(layout.secondCraterTokens[rng() < 0.5 ? 0 : 1]);
    if (rng() < 0.5) craterTokens.reverse();
  }
  const terrains = shuffle(layout.outerTerrains, rng);
  const outerIds = coords.filter((c) => distanceToCentre(c) >= 2);
  let outer: TileContent[];
  let attempts = 0;
  do {
    attempts++;
    outer = shuffle(
      [
        ...shuffle(layout.outerTokens, rng).map((token, i) => ({ terrain: terrains[i], token })),
        ...layout.outerOreTokens.map((token) => ({ terrain: 'ore' as const, token })),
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
    const distance = distanceToCentre(coord);
    if (distance === 0) return { terrain: 'ore', token: craterTokens.pop()!, isRich: true };
    return (distance === 1 ? ring.pop() : outer.pop())!;
  });
}

interface ArchipelagoLayout {
  readonly radius: number;
  /** One letter per tile in reading order: main island, outer isle or sea (dot). */
  readonly map: string;
  /** The deserts always fall on the main islands. */
  readonly terrains: Readonly<Record<TerrainType, number>>;
  readonly tokens: readonly number[];
}

/**
 * «Rutas y Corsarios»: two main islands, where everyone starts, and two outer isles, all of
 * them one or more tiles of water apart.
 */
const ARCHIPELAGO_LAYOUTS: Readonly<Record<BoardSize, ArchipelagoLayout>> = {
  standard: {
    radius: 3,
    map: ['MMM.', 'MMM.O', 'MMM..O', '.......', 'O..MMM', 'O.MMM', '.MMM'].join(''),
    terrains: { wood: 4, sheep: 4, wheat: 4, brick: 4, ore: 3, desert: 1 },
    tokens: [...NUMBER_TOKENS, 4],
  },
  large: {
    radius: 4,
    map: [
      'MMMM.', 'MMMM.O', 'MMMM.OO', 'MMM.....', '.........', '.....MMM', 'OO.MMMM', 'O.MMMM', '.MMMM',
    ].join(''),
    terrains: { wood: 7, sheep: 7, wheat: 7, brick: 6, ore: 5, desert: 2 },
    tokens: [...LARGE_NUMBER_TOKENS, 4, 5, 9, 10],
  },
};

/** Good numbers, but not the best ones. */
const ISLET_TOKENS: readonly number[] = [5, 9];

function layOutArchipelago(
  coords: readonly CubeCoord[],
  rng: () => number,
  layout: ArchipelagoLayout,
  mapMode: MapMode,
): TileContent[] {
  // The same islands face a different way each time: any of the 12 symmetries of the hexagon
  const turns = Math.floor(rng() * 6);
  const isMirrored = rng() < 0.5;
  const kindById = new Map<string, string>();
  coords.forEach((coord, index) => {
    let { q, r, s } = coord;
    for (let i = 0; i < turns; i++) [q, r, s] = [-r, -s, -q];
    kindById.set(hexId(isMirrored ? { q: r, r: q, s } : { q, r, s }), layout.map[index]);
  });
  const kinds = coords.map((coord) => kindById.get(hexId(coord)));
  const tiles = coords.map((): TileContent => SEA_TILE);

  const outer = shuffle(coords.flatMap((_, i) => (kinds[i] === 'O' ? [i] : [])), rng);
  const firstIslet = outer[0];
  const opposite = outer.find((i) => hexDistance(coords[i], coords[firstIslet]) > layout.radius)!;
  const islets = [firstIslet, opposite];
  shuffle(ISLET_TOKENS, rng).forEach((token, i) => {
    tiles[islets[i]] = { terrain: 'desert', token, isObsidianIslet: true };
  });

  const main = shuffle(coords.flatMap((_, i) => (kinds[i] === 'M' ? [i] : [])), rng);
  for (const i of main.splice(0, layout.terrains.desert)) tiles[i] = REEF_TILE;

  const resources = [...main, ...outer.filter((i) => !islets.includes(i))];
  const terrains = shuffle(
    RESOURCE_TERRAINS.flatMap((terrain) => Array<TerrainType>(layout.terrains[terrain]).fill(terrain)),
    rng,
  );
  const tokens = assignNumberTokens(
    resources.map((i) => ({ id: hexId(coords[i]), coord: coords[i] })),
    rng,
    mapMode,
    layout.tokens,
  );
  resources.forEach((i, n) => {
    tiles[i] = { terrain: terrains[n], token: tokens.get(hexId(coords[i]))! };
  });
  return tiles;
}

function assignNumberTokens(
  resourceHexes: readonly { readonly id: string; readonly coord: CubeCoord }[],
  rng: () => number,
  mapMode: MapMode,
  tokens: readonly number[],
): Map<string, number> {
  const maxRandomAttempts = 500;

  for (let attempt = 0; attempt < maxRandomAttempts; attempt++) {
    const shuffledTokens = shuffle(tokens, rng);
    const candidate = new Map<string, number>();
    for (let i = 0; i < resourceHexes.length; i++) {
      candidate.set(resourceHexes[i].id, shuffledTokens[i]);
    }
    if (mapMode === 'random' || !hasAdjacentRedNumbers(resourceHexes, candidate)) {
      return candidate;
    }
  }

  return assignTokensWithBacktracking(resourceHexes, rng, tokens);
}

interface PortSpec {
  readonly ratio: 2 | 3;
  readonly resource: ResourceType | null;
}

const PORT_SPECS: readonly PortSpec[] = [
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

/** «Gran Flota» adds one open dock and a second one for hemp. */
const LARGE_PORT_SPECS: readonly PortSpec[] = [
  ...PORT_SPECS,
  { ratio: 3, resource: null },
  { ratio: 2, resource: 'sheep' },
];

export function generatePorts(
  edges: readonly Edge[],
  verticesById: Readonly<Record<string, Vertex>>,
  rng: () => number,
  specs: readonly PortSpec[] = PORT_SPECS,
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

  if (coastalEdges.length < specs.length) {
    return [];
  }

  const shuffledSpecs = shuffle(specs, rng);
  return shuffledSpecs.map((spec, idx) => {
    const coastalIndex = Math.floor((idx * coastalEdges.length) / specs.length);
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

/** Docks spread along the coasts of the main islands; the outer isles have none. */
function generateArchipelagoPorts(
  board: Omit<GameBoard, 'ports'>,
  rng: () => number,
  specs: readonly PortSpec[],
): Port[] {
  const withoutPorts: GameBoard = { ...board, ports: [] };
  const outerIds = getOuterIsleHexIds(withoutPorts);
  const mainIslands = getIslands(withoutPorts).filter((island) => !outerIds.has(island[0]));
  const shuffledSpecs = shuffle(specs, rng);
  return mainIslands.flatMap((island, n) => {
    const centres = island.map((id) => cubeToPixel(board.hexesById[id].coord, 1));
    const centreX = centres.reduce((sum, { x }) => sum + x, 0) / centres.length;
    const centreY = centres.reduce((sum, { y }) => sum + y, 0) / centres.length;
    const coast = board.edges
      .filter(
        (edge) => isSeaEdge(withoutPorts, edge) && edge.adjacentHexIds.some((id) => island.includes(id)),
      )
      .map((edge) => {
        const [a, b] = edge.vertexIds.map((id) =>
          latticeToPixel(board.verticesById[id].u, board.verticesById[id].v, 1),
        );
        return { edge, angle: Math.atan2((a.y + b.y) / 2 - centreY, (a.x + b.x) / 2 - centreX) };
      })
      .sort((a, b) => a.angle - b.angle);
    const ownSpecs = shuffledSpecs.filter((_, i) => i % mainIslands.length === n);
    const start = Math.floor(rng() * coast.length);
    return ownSpecs.map((spec, i): Port => {
      const { edge } = coast[(start + Math.floor((i * coast.length) / ownSpecs.length)) % coast.length];
      return { id: `port:${edge.id}`, edgeId: edge.id, vertexIds: edge.vertexIds, ...spec };
    });
  });
}

/** The corsair ship starts as far from the coasts as it can. */
function pickPirateHexId(hexes: readonly HexTile[], rng: () => number): string {
  const sea = shuffle(hexes.filter((hex) => hex.isSea), rng);
  const landAround = (hex: HexTile) =>
    hexes.filter((other) => !other.isSea && areHexesAdjacent(hex.coord, other.coord)).length;
  return sea.reduce((best, hex) => (landAround(hex) < landAround(best) ? hex : best)).id;
}

/**
 * Generates a randomized radius-2 Catan board (19 hexes, 54 vertices, 72 edges, 9 ports)
 * with the robber on the desert. In 'balanced' mode (default) no red numbers (6 or 8)
 * are adjacent; 'random' mode lets the tokens fall anywhere. 'fog' and 'obsidian_isle' are
 * scenarios on the same grid (see MapMode). The 'large' size of «Gran Flota» has 30 hexes,
 * 80 vertices, 109 edges and 11 ports, with a second desert. `isArchipelago` lays out the
 * four islands of «Rutas y Corsarios» instead, on 37 hexes (61 when large); of the map modes
 * it only tells 'random' apart.
 */
export function generateBoard(
  rng: () => number = Math.random,
  mapMode: MapMode = 'balanced',
  size: BoardSize = 'standard',
  isArchipelago: boolean = false,
): GameBoard {
  const isLarge = size === 'large';
  const archipelago = isArchipelago ? ARCHIPELAGO_LAYOUTS[size] : null;
  if (archipelago && mapMode !== 'random') mapMode = 'balanced';
  const coords = archipelago
    ? generateHexCoords(archipelago.radius)
    : isLarge
      ? generateLargeHexCoords()
      : generateHexCoords(BOARD_RADIUS);
  const topology = buildBoardTopology(coords);
  const layout = archipelago
    ? layOutArchipelago(coords, rng, archipelago, mapMode)
    : mapMode === 'obsidian_isle'
      ? layOutObsidianIsle(coords, rng, size)
      : null;
  const terrains = layout ? layout.map((tile) => tile.terrain) : shuffle(isLarge ? LARGE_TERRAIN_POOL : TERRAIN_POOL, rng);
  const isCoastal = (coord: CubeCoord) =>
    coords.filter((other) => areHexesAdjacent(coord, other)).length < 6;
  const isFoggy = (coord: CubeCoord) => mapMode === 'fog' && isCoastal(coord);

  // The corsair starts in plain sight, and every tile under the fog rewards its finder.
  coords.forEach((coord, index) => {
    if (terrains[index] !== 'desert' || !isFoggy(coord)) return;
    const inner = coords.flatMap((other, i) =>
      isFoggy(other) || terrains[i] === 'desert' ? [] : [i],
    );
    const swap = inner[Math.floor(rng() * inner.length)];
    terrains[index] = terrains[swap];
    terrains[swap] = 'desert';
  });

  const hexDescriptors = coords.map((coord, index) => ({
    id: hexId(coord),
    coord,
    terrain: terrains[index],
  }));

  const resourceHexes = hexDescriptors.filter((hex) => hex.terrain !== 'desert');
  const tokensByHexId = layout
    ? new Map(hexDescriptors.map((hex, index) => [hex.id, layout[index].token]))
    : assignNumberTokens(
        resourceHexes,
        rng,
        mapMode,
        isLarge ? LARGE_NUMBER_TOKENS : NUMBER_TOKENS,
      );

  const robberHexId =
    hexDescriptors.find(
      (hex, index) =>
        hex.terrain === 'desert' && !layout?.[index].isSea && !layout?.[index].isObsidianIslet,
    )?.id ?? '';
  const hexes: HexTile[] = hexDescriptors.map((hex, index) => {
    const tile = layout?.[index];
    return {
      id: hex.id,
      coord: hex.coord,
      terrain: hex.terrain,
      numberToken: tokensByHexId.get(hex.id) ?? null,
      hasRobber: hex.id === robberHexId,
      ...(isFoggy(hex.coord) ? { isHidden: true } : {}),
      ...(tile?.isSea ? { isSea: true } : {}),
      ...(tile?.isRich ? { isRich: true } : {}),
      ...(tile?.isObsidianIslet ? { isObsidianIslet: true } : {}),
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

  const specs = isLarge ? LARGE_PORT_SPECS : PORT_SPECS;
  const board: Omit<GameBoard, 'ports'> = {
    radius: archipelago?.radius ?? (isLarge ? LARGE_BOARD_RADIUS : BOARD_RADIUS),
    hexes,
    vertices: topology.vertices,
    edges: topology.edges,
    hexesById,
    verticesById,
    edgesById,
    robberHexId,
    mapMode,
    ...(archipelago ? { isArchipelago: true, pirateHexId: pickPirateHexId(hexes, rng) } : {}),
  };
  return {
    ...board,
    ports: archipelago
      ? generateArchipelagoPorts(board, rng, specs)
      : generatePorts(topology.edges, verticesById, rng, specs),
  };
}
