/**
 * Core domain types for the hexagonal Catan-style board.
 * Pure TypeScript definitions with zero UI or framework dependencies.
 */

export interface CubeCoord {
  readonly q: number;
  readonly r: number;
  readonly s: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export type ResourceType = 'wood' | 'sheep' | 'wheat' | 'brick' | 'ore';

export type TerrainType = ResourceType | 'desert';

export interface HexTile {
  readonly id: string;
  readonly coord: CubeCoord;
  readonly terrain: TerrainType;
  readonly numberToken: number | null;
  readonly hasRobber: boolean;
  /** 6 corner vertex IDs in clockwise order starting from top (-90 deg). */
  readonly vertexIds: readonly string[];
  /** 6 boundary edge IDs in clockwise order starting from top-right edge. */
  readonly edgeIds: readonly string[];
}

export interface Vertex {
  readonly id: string;
  /**
   * Exact integer lattice coordinates for pointy-top hex vertices:
   * x = size * (sqrt(3) / 2) * u, y = size * 0.5 * v
   */
  readonly u: number;
  readonly v: number;
  readonly adjacentHexIds: readonly string[];
  readonly adjacentVertexIds: readonly string[];
  readonly adjacentEdgeIds: readonly string[];
}

export interface Edge {
  readonly id: string;
  /** Canonical ordered pair of endpoint vertex IDs. */
  readonly vertexIds: readonly [string, string];
  readonly adjacentHexIds: readonly string[];
}

export interface GameBoard {
  readonly radius: number;
  readonly hexes: readonly HexTile[];
  readonly vertices: readonly Vertex[];
  readonly edges: readonly Edge[];
  readonly hexesById: Readonly<Record<string, HexTile>>;
  readonly verticesById: Readonly<Record<string, Vertex>>;
  readonly edgesById: Readonly<Record<string, Edge>>;
  readonly robberHexId: string;
}

export type GamePhase =
  | 'SETUP_ROUND_1'
  | 'SETUP_ROUND_2'
  | 'ROLL_DICE'
  | 'MOVE_ROBBER'
  | 'MAIN_ACTION'
  | 'GAME_OVER';

export type SetupStep = 'SETTLEMENT' | 'ROAD';

export type BuildingType = 'settlement' | 'city';

export interface Building {
  readonly ownerId: string;
  readonly type: BuildingType;
}

export type ResourceHand = Readonly<Record<ResourceType, number>>;

export interface PlayerConfig {
  readonly id?: string;
  readonly name: string;
  readonly color: string;
}

export interface PlayerStats {
  readonly roadsBuilt: number;
  readonly settlementsBuilt: number;
  readonly citiesBuilt: number;
  readonly resourcesCollected: number;
  readonly tradesMade: number;
  readonly robberSteals: number;
}

export interface PlayerState {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly resources: ResourceHand;
  readonly victoryPoints: number;
  readonly stats: PlayerStats;
}

export interface DiceRoll {
  readonly die1: number;
  readonly die2: number;
  readonly total: number;
  readonly rollId: number;
  readonly producingHexIds: readonly string[];
}

export interface TurnLogEntry {
  readonly id: number;
  readonly turn: number;
  readonly phase: GamePhase;
  readonly playerId: string;
  readonly playerName: string;
  readonly playerColor: string;
  readonly message: string;
}

export interface GameState {
  readonly board: GameBoard;
  readonly players: readonly PlayerState[];
  readonly activePlayerIndex: number;
  readonly phase: GamePhase;
  readonly setupStep: SetupStep | null;
  readonly setupPendingVertexId: string | null;
  readonly turnNumber: number;
  readonly totalRolls: number;
  readonly lastRoll: DiceRoll | null;
  readonly roads: Readonly<Record<string, string>>;
  readonly buildings: Readonly<Record<string, Building>>;
  readonly pendingStealVictimIds: readonly string[];
  readonly winnerId: string | null;
  readonly victoryTarget: number;
  readonly logs: readonly TurnLogEntry[];
  readonly nextLogId: number;
}

