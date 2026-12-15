import type {
  Building,
  DiceRoll,
  GameBoard,
  GamePhase,
  GameState,
  HexTile,
  PlayerConfig,
  PlayerState,
  ResourceHand,
  ResourceType,
  TerrainType,
  TurnLogEntry,
} from './types.ts';

export type ResourceCost = Readonly<Partial<Record<ResourceType, number>>>;

export const VICTORY_POINTS_TARGET = 10;
export const BANK_TRADE_RATIO = 4;

export const ROAD_COST: ResourceCost = { wood: 1, brick: 1 };
export const SETTLEMENT_COST: ResourceCost = {
  wood: 1,
  brick: 1,
  sheep: 1,
  wheat: 1,
};
export const CITY_COST: ResourceCost = { wheat: 2, ore: 3 };

export const DEFAULT_PLAYER_PRESETS: readonly PlayerConfig[] = [
  { id: 'p1', name: 'Elena', color: '#ef4444' },
  { id: 'p2', name: 'Mateo', color: '#3b82f6' },
  { id: 'p3', name: 'Sofía', color: '#f59e0b' },
  { id: 'p4', name: 'Lucas', color: '#10b981' },
];

const RESOURCE_TYPES: readonly ResourceType[] = [
  'wood',
  'brick',
  'sheep',
  'wheat',
  'ore',
];

const RESOURCE_LABELS: Readonly<Record<ResourceType, string>> = {
  wood: 'Madera',
  brick: 'Arcilla',
  sheep: 'Lana',
  wheat: 'Trigo',
  ore: 'Mineral',
};

const TERRAIN_LABELS: Readonly<Record<TerrainType, string>> = {
  wood: 'Bosque',
  brick: 'Colina',
  sheep: 'Pasto',
  wheat: 'Campo',
  ore: 'Montaña',
  desert: 'Desierto',
};

export function createEmptyHand(): ResourceHand {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

export function getTotalResourceCards(hand: ResourceHand): number {
  return hand.wood + hand.brick + hand.sheep + hand.wheat + hand.ore;
}

export function canAfford(hand: ResourceHand, cost: ResourceCost): boolean {
  return RESOURCE_TYPES.every((res) => hand[res] >= (cost[res] ?? 0));
}

function addResource(
  hand: ResourceHand,
  resource: ResourceType,
  amount: number,
): ResourceHand {
  return {
    ...hand,
    [resource]: hand[resource] + amount,
  };
}

function subtractCost(hand: ResourceHand, cost: ResourceCost): ResourceHand {
  return {
    wood: hand.wood - (cost.wood ?? 0),
    brick: hand.brick - (cost.brick ?? 0),
    sheep: hand.sheep - (cost.sheep ?? 0),
    wheat: hand.wheat - (cost.wheat ?? 0),
    ore: hand.ore - (cost.ore ?? 0),
  };
}

export function getActivePlayer(state: GameState): PlayerState {
  return state.players[state.activePlayerIndex];
}

function appendLog(
  state: GameState,
  player: PlayerState,
  message: string,
  phase: GamePhase = state.phase,
  turn: number = state.turnNumber,
): { readonly logs: readonly TurnLogEntry[]; readonly nextLogId: number } {
  const entry: TurnLogEntry = {
    id: state.nextLogId,
    turn,
    phase,
    playerId: player.id,
    playerName: player.name,
    playerColor: player.color,
    message,
  };
  return {
    logs: [entry, ...state.logs].slice(0, 60),
    nextLogId: state.nextLogId + 1,
  };
}

function updatePlayer(
  players: readonly PlayerState[],
  playerId: string,
  updater: (player: PlayerState) => PlayerState,
): PlayerState[] {
  return players.map((player) =>
    player.id === playerId ? updater(player) : player,
  );
}

function checkDistanceRule(
  board: GameBoard,
  buildings: Readonly<Record<string, Building>>,
  vertexId: string,
): boolean {
  if (buildings[vertexId]) {
    return false;
  }
  const vertex = board.verticesById[vertexId];
  if (!vertex) {
    return false;
  }
  return vertex.adjacentVertexIds.every((adjId) => !buildings[adjId]);
}

function isVertexConnectedToPlayerRoad(
  board: GameBoard,
  roads: Readonly<Record<string, string>>,
  vertexId: string,
  playerId: string,
): boolean {
  const vertex = board.verticesById[vertexId];
  if (!vertex) {
    return false;
  }
  return vertex.adjacentEdgeIds.some((edgeId) => roads[edgeId] === playerId);
}

function isEdgeConnectedToPlayerNetwork(
  board: GameBoard,
  roads: Readonly<Record<string, string>>,
  buildings: Readonly<Record<string, Building>>,
  edgeId: string,
  playerId: string,
): boolean {
  if (roads[edgeId]) {
    return false;
  }
  const edge = board.edgesById[edgeId];
  if (!edge) {
    return false;
  }

  return edge.vertexIds.some((vertexId) => {
    const building = buildings[vertexId];
    if (building) {
      return building.ownerId === playerId;
    }
    return isVertexConnectedToPlayerRoad(board, roads, vertexId, playerId);
  });
}

function moveRobberOnBoard(board: GameBoard, targetHexId: string): GameBoard {
  const hexes: HexTile[] = board.hexes.map((hex) => ({
    ...hex,
    hasRobber: hex.id === targetHexId,
  }));
  const hexesById: Record<string, HexTile> = {};
  for (const hex of hexes) {
    hexesById[hex.id] = hex;
  }
  return {
    ...board,
    hexes,
    hexesById,
    robberHexId: targetHexId,
  };
}

function applyVictoryCheck(state: GameState): GameState {
  const active = getActivePlayer(state);
  if (active.victoryPoints < state.victoryTarget) {
    return state;
  }
  const logUpdate = appendLog(
    state,
    active,
    `¡${active.name} alcanza ${active.victoryPoints} PV y gana la partida!`,
    'GAME_OVER',
  );
  return {
    ...state,
    phase: 'GAME_OVER',
    winnerId: active.id,
    ...logUpdate,
  };
}

/**
 * Creates a fresh local pass-and-play game state for 3 or 4 players starting in SETUP_ROUND_1.
 */
export function createGameState(
  board: GameBoard,
  playerConfigs: readonly PlayerConfig[],
  victoryTarget: number = VICTORY_POINTS_TARGET,
): GameState {
  if (playerConfigs.length < 3 || playerConfigs.length > 4) {
    throw new Error('La partida requiere exactamente 3 o 4 jugadores.');
  }

  const players: PlayerState[] = playerConfigs.map((cfg, index) => ({
    id: cfg.id ?? `p${index + 1}`,
    name: cfg.name.trim() || `Jugador ${index + 1}`,
    color: cfg.color,
    resources: createEmptyHand(),
    victoryPoints: 0,
    stats: {
      roadsBuilt: 0,
      settlementsBuilt: 0,
      citiesBuilt: 0,
      resourcesCollected: 0,
      tradesMade: 0,
      robberSteals: 0,
    },
  }));

  const firstPlayer = players[0];
  return {
    board,
    players,
    activePlayerIndex: 0,
    phase: 'SETUP_ROUND_1',
    setupStep: 'SETTLEMENT',
    setupPendingVertexId: null,
    turnNumber: 1,
    totalRolls: 0,
    lastRoll: null,
    roads: {},
    buildings: {},
    pendingStealVictimIds: [],
    winnerId: null,
    victoryTarget,
    logs: [
      {
        id: 1,
        turn: 1,
        phase: 'SETUP_ROUND_1',
        playerId: firstPlayer.id,
        playerName: firstPlayer.name,
        playerColor: firstPlayer.color,
        message: 'Comienza la colocación inicial (Ronda 1). Elige un vértice para tu primer poblado.',
      },
    ],
    nextLogId: 2,
  };
}

export function getLegalSetupSettlementVertices(state: GameState): string[] {
  if (
    (state.phase !== 'SETUP_ROUND_1' && state.phase !== 'SETUP_ROUND_2') ||
    state.setupStep !== 'SETTLEMENT'
  ) {
    return [];
  }
  return state.board.vertices
    .filter((vertex) => checkDistanceRule(state.board, state.buildings, vertex.id))
    .map((vertex) => vertex.id);
}

export function getLegalSetupRoadEdges(state: GameState): string[] {
  if (
    (state.phase !== 'SETUP_ROUND_1' && state.phase !== 'SETUP_ROUND_2') ||
    state.setupStep !== 'ROAD' ||
    !state.setupPendingVertexId
  ) {
    return [];
  }
  const vertex = state.board.verticesById[state.setupPendingVertexId];
  if (!vertex) {
    return [];
  }
  return vertex.adjacentEdgeIds.filter((edgeId) => !state.roads[edgeId]);
}

export function getLegalRoadEdges(
  state: GameState,
  checkAffordability: boolean = true,
): string[] {
  if (state.phase !== 'MAIN_ACTION') {
    return [];
  }
  const active = getActivePlayer(state);
  if (checkAffordability && !canAfford(active.resources, ROAD_COST)) {
    return [];
  }
  return state.board.edges
    .filter((edge) =>
      isEdgeConnectedToPlayerNetwork(
        state.board,
        state.roads,
        state.buildings,
        edge.id,
        active.id,
      ),
    )
    .map((edge) => edge.id);
}

export function getLegalSettlementVertices(
  state: GameState,
  checkAffordability: boolean = true,
): string[] {
  if (state.phase !== 'MAIN_ACTION') {
    return [];
  }
  const active = getActivePlayer(state);
  if (checkAffordability && !canAfford(active.resources, SETTLEMENT_COST)) {
    return [];
  }
  return state.board.vertices
    .filter(
      (vertex) =>
        checkDistanceRule(state.board, state.buildings, vertex.id) &&
        isVertexConnectedToPlayerRoad(state.board, state.roads, vertex.id, active.id),
    )
    .map((vertex) => vertex.id);
}

export function getLegalCityVertices(
  state: GameState,
  checkAffordability: boolean = true,
): string[] {
  if (state.phase !== 'MAIN_ACTION') {
    return [];
  }
  const active = getActivePlayer(state);
  if (checkAffordability && !canAfford(active.resources, CITY_COST)) {
    return [];
  }
  return Object.entries(state.buildings)
    .filter(
      ([, building]) =>
        building.ownerId === active.id && building.type === 'settlement',
    )
    .map(([vertexId]) => vertexId);
}

export function getLegalRobberHexIds(state: GameState): string[] {
  if (state.phase !== 'MOVE_ROBBER' || state.pendingStealVictimIds.length > 0) {
    return [];
  }
  return state.board.hexes
    .filter((hex) => hex.id !== state.board.robberHexId)
    .map((hex) => hex.id);
}

export function getRobberStealVictims(
  state: GameState,
  hexId: string,
): string[] {
  const hex = state.board.hexesById[hexId];
  if (!hex) {
    return [];
  }
  const active = getActivePlayer(state);
  const victimIds = new Set<string>();

  for (const vertexId of hex.vertexIds) {
    const building = state.buildings[vertexId];
    if (!building || building.ownerId === active.id) {
      continue;
    }
    const rival = state.players.find((p) => p.id === building.ownerId);
    if (rival && getTotalResourceCards(rival.resources) > 0) {
      victimIds.add(rival.id);
    }
  }

  return Array.from(victimIds);
}

export function getTradeableBankResources(hand: ResourceHand): ResourceType[] {
  return RESOURCE_TYPES.filter((res) => hand[res] >= BANK_TRADE_RATIO);
}

export function placeSetupSettlement(
  state: GameState,
  vertexId: string,
): GameState {
  if (state.phase !== 'SETUP_ROUND_1' && state.phase !== 'SETUP_ROUND_2') {
    throw new Error('Solo se puede colocar un poblado inicial durante la fase de preparación.');
  }
  if (state.setupStep !== 'SETTLEMENT') {
    throw new Error('Ahora debes colocar un camino adyacente a tu poblado.');
  }
  if (!checkDistanceRule(state.board, state.buildings, vertexId)) {
    throw new Error('Vértice inválido: debe estar libre y respetar la distancia mínima.');
  }

  const active = getActivePlayer(state);
  const nextBuildings: Record<string, Building> = {
    ...state.buildings,
    [vertexId]: { ownerId: active.id, type: 'settlement' },
  };

  let gainedResources: ResourceType[] = [];
  if (state.phase === 'SETUP_ROUND_2') {
    const vertex = state.board.verticesById[vertexId];
    if (vertex) {
      gainedResources = vertex.adjacentHexIds
        .map((hId) => state.board.hexesById[hId]?.terrain)
        .filter(
          (terrain): terrain is ResourceType =>
            terrain !== undefined && terrain !== 'desert',
        );
    }
  }

  const nextPlayers = updatePlayer(state.players, active.id, (player) => {
    let nextHand = player.resources;
    for (const res of gainedResources) {
      nextHand = addResource(nextHand, res, 1);
    }
    return {
      ...player,
      resources: nextHand,
      victoryPoints: player.victoryPoints + 1,
      stats: {
        ...player.stats,
        settlementsBuilt: player.stats.settlementsBuilt + 1,
        resourcesCollected: player.stats.resourcesCollected + gainedResources.length,
      },
    };
  });

  const gainedMsg =
    gainedResources.length > 0
      ? ` Recibió ${gainedResources.map((r) => RESOURCE_LABELS[r]).join(', ')}.`
      : '';
  const logUpdate = appendLog(
    state,
    active,
    `Colocó poblado inicial (+1 PV).${gainedMsg}`,
  );

  return {
    ...state,
    players: nextPlayers,
    buildings: nextBuildings,
    setupStep: 'ROAD',
    setupPendingVertexId: vertexId,
    ...logUpdate,
  };
}

export function placeSetupRoad(state: GameState, edgeId: string): GameState {
  if (state.phase !== 'SETUP_ROUND_1' && state.phase !== 'SETUP_ROUND_2') {
    throw new Error('Solo se puede colocar un camino inicial durante la fase de preparación.');
  }
  if (state.setupStep !== 'ROAD' || !state.setupPendingVertexId) {
    throw new Error('Primero debes colocar un poblado.');
  }

  const legalEdges = getLegalSetupRoadEdges(state);
  if (!legalEdges.includes(edgeId)) {
    throw new Error('La arista debe estar libre y ser adyacente al poblado recién colocado.');
  }

  const active = getActivePlayer(state);
  const nextRoads: Record<string, string> = {
    ...state.roads,
    [edgeId]: active.id,
  };

  const nextPlayers = updatePlayer(state.players, active.id, (player) => ({
    ...player,
    stats: {
      ...player.stats,
      roadsBuilt: player.stats.roadsBuilt + 1,
    },
  }));

  const playerCount = state.players.length;
  let nextPhase: GamePhase = state.phase;
  let nextPlayerIndex = state.activePlayerIndex;
  let nextSetupStep: 'SETTLEMENT' | null = 'SETTLEMENT';

  if (state.phase === 'SETUP_ROUND_1') {
    if (state.activePlayerIndex < playerCount - 1) {
      nextPlayerIndex = state.activePlayerIndex + 1;
    } else {
      nextPhase = 'SETUP_ROUND_2';
      nextPlayerIndex = playerCount - 1;
    }
  } else {
    if (state.activePlayerIndex > 0) {
      nextPlayerIndex = state.activePlayerIndex - 1;
    } else {
      nextPhase = 'ROLL_DICE';
      nextPlayerIndex = 0;
      nextSetupStep = null;
    }
  }

  const nextPlayer = nextPlayers[nextPlayerIndex];
  const transitionNote =
    nextPhase === 'ROLL_DICE'
      ? `Colocó su camino inicial. ¡Comienza la partida! Turno de ${nextPlayer.name}.`
      : nextPhase === 'SETUP_ROUND_2' && state.phase === 'SETUP_ROUND_1'
        ? `Colocó camino inicial. Inicia Ronda 2 de colocación con ${nextPlayer.name}.`
        : `Colocó camino inicial. Sigue ${nextPlayer.name}.`;

  const logUpdate = appendLog(state, active, transitionNote, nextPhase);

  return {
    ...state,
    players: nextPlayers,
    roads: nextRoads,
    activePlayerIndex: nextPlayerIndex,
    phase: nextPhase,
    setupStep: nextSetupStep,
    setupPendingVertexId: null,
    ...logUpdate,
  };
}

export function rollDice(
  state: GameState,
  rng: () => number = Math.random,
): GameState {
  if (state.phase !== 'ROLL_DICE') {
    throw new Error('Solo puedes tirar los dados en la fase ROLL_DICE.');
  }

  const die1 = Math.min(6, Math.floor(rng() * 6) + 1);
  const die2 = Math.min(6, Math.floor(rng() * 6) + 1);
  const total = die1 + die2;
  const rollId = state.totalRolls + 1;
  const active = getActivePlayer(state);

  if (total === 7) {
    const roll: DiceRoll = {
      die1,
      die2,
      total,
      rollId,
      producingHexIds: [],
    };
    const logUpdate = appendLog(
      state,
      active,
      `Tiró 7 (${die1} + ${die2}). Debe mover el ladrón.`,
      'MOVE_ROBBER',
    );
    return {
      ...state,
      phase: 'MOVE_ROBBER',
      totalRolls: rollId,
      lastRoll: roll,
      pendingStealVictimIds: [],
      ...logUpdate,
    };
  }

  const producingHexes = state.board.hexes.filter(
    (hex) =>
      hex.numberToken === total &&
      hex.id !== state.board.robberHexId &&
      hex.terrain !== 'desert',
  );
  const producingHexIds = producingHexes.map((hex) => hex.id);

  let nextPlayers = [...state.players];
  const gainsSummary = new Map<string, number>();

  for (const hex of producingHexes) {
    if (hex.terrain === 'desert') {
      continue;
    }
    const resource = hex.terrain;
    for (const vertexId of hex.vertexIds) {
      const building = state.buildings[vertexId];
      if (!building) {
        continue;
      }
      const amount = building.type === 'city' ? 2 : 1;
      nextPlayers = updatePlayer(nextPlayers, building.ownerId, (player) => ({
        ...player,
        resources: addResource(player.resources, resource, amount),
        stats: {
          ...player.stats,
          resourcesCollected: player.stats.resourcesCollected + amount,
        },
      }));
      gainsSummary.set(
        building.ownerId,
        (gainsSummary.get(building.ownerId) ?? 0) + amount,
      );
    }
  }

  const roll: DiceRoll = {
    die1,
    die2,
    total,
    rollId,
    producingHexIds,
  };

  const terrainSummary =
    producingHexes.length > 0
      ? producingHexes.map((h) => TERRAIN_LABELS[h.terrain]).join(', ')
      : 'sin producción';
  const totalCardsDelivered = Array.from(gainsSummary.values()).reduce(
    (sum, val) => sum + val,
    0,
  );
  const message =
    totalCardsDelivered > 0
      ? `Tiró ${total} (${die1} + ${die2}) en ${terrainSummary}. Se repartieron ${totalCardsDelivered} carta(s).`
      : `Tiró ${total} (${die1} + ${die2}) (${terrainSummary}).`;

  const logUpdate = appendLog(state, active, message, 'MAIN_ACTION');

  return {
    ...state,
    players: nextPlayers,
    phase: 'MAIN_ACTION',
    totalRolls: rollId,
    lastRoll: roll,
    ...logUpdate,
  };
}

function executeSteal(
  state: GameState,
  victimId: string,
  rng: () => number,
): GameState {
  const active = getActivePlayer(state);
  const victim = state.players.find((p) => p.id === victimId);
  if (!victim || victim.id === active.id) {
    throw new Error('Víctima inválida para el robo.');
  }

  const cardPool: ResourceType[] = [];
  for (const res of RESOURCE_TYPES) {
    for (let i = 0; i < victim.resources[res]; i++) {
      cardPool.push(res);
    }
  }

  if (cardPool.length === 0) {
    const logUpdate = appendLog(
      state,
      active,
      `${victim.name} no tenía cartas que robar.`,
      'MAIN_ACTION',
    );
    return {
      ...state,
      phase: 'MAIN_ACTION',
      pendingStealVictimIds: [],
      ...logUpdate,
    };
  }

  const chosenIndex = Math.min(
    cardPool.length - 1,
    Math.floor(rng() * cardPool.length),
  );
  const stolenResource = cardPool[chosenIndex];

  let nextPlayers = updatePlayer(state.players, victim.id, (player) => ({
    ...player,
    resources: addResource(player.resources, stolenResource, -1),
  }));
  nextPlayers = updatePlayer(nextPlayers, active.id, (player) => ({
    ...player,
    resources: addResource(player.resources, stolenResource, 1),
    stats: {
      ...player.stats,
      robberSteals: player.stats.robberSteals + 1,
    },
  }));

  const logUpdate = appendLog(
    state,
    active,
    `Robó 1 carta aleatoria a ${victim.name}.`,
    'MAIN_ACTION',
  );

  return {
    ...state,
    players: nextPlayers,
    phase: 'MAIN_ACTION',
    pendingStealVictimIds: [],
    ...logUpdate,
  };
}

export function moveRobber(
  state: GameState,
  targetHexId: string,
  victimId?: string,
  rng: () => number = Math.random,
): GameState {
  if (state.phase !== 'MOVE_ROBBER') {
    throw new Error('El ladrón solo puede moverse en la fase MOVE_ROBBER.');
  }
  if (state.pendingStealVictimIds.length > 0) {
    throw new Error('Primero elige a qué rival robar.');
  }
  if (targetHexId === state.board.robberHexId) {
    throw new Error('Debes mover el ladrón a un hexágono distinto al actual.');
  }
  const targetHex = state.board.hexesById[targetHexId];
  if (!targetHex) {
    throw new Error('Hexágono destino no encontrado.');
  }

  const active = getActivePlayer(state);
  const nextBoard = moveRobberOnBoard(state.board, targetHexId);
  const victims = getRobberStealVictims(state, targetHexId);

  const movedLog = appendLog(
    state,
    active,
    `Movió el ladrón a ${TERRAIN_LABELS[targetHex.terrain]}${
      targetHex.numberToken ? ` (${targetHex.numberToken})` : ''
    }.`,
  );

  const movedState: GameState = {
    ...state,
    board: nextBoard,
    ...movedLog,
  };

  if (victims.length === 0) {
    return {
      ...movedState,
      phase: 'MAIN_ACTION',
      pendingStealVictimIds: [],
    };
  }

  if (victims.length === 1) {
    return executeSteal(movedState, victims[0], rng);
  }

  if (victimId) {
    if (!victims.includes(victimId)) {
      throw new Error('El rival elegido no tiene edificios con cartas en ese hexágono.');
    }
    return executeSteal(movedState, victimId, rng);
  }

  return {
    ...movedState,
    pendingStealVictimIds: victims,
  };
}

export function stealFromVictim(
  state: GameState,
  victimId: string,
  rng: () => number = Math.random,
): GameState {
  if (state.phase !== 'MOVE_ROBBER' || state.pendingStealVictimIds.length === 0) {
    throw new Error('No hay ningún robo pendiente en este momento.');
  }
  if (!state.pendingStealVictimIds.includes(victimId)) {
    throw new Error('El jugador seleccionado no es un objetivo válido para el robo.');
  }
  return executeSteal(state, victimId, rng);
}

export function buildRoad(state: GameState, edgeId: string): GameState {
  if (state.phase !== 'MAIN_ACTION') {
    throw new Error('Solo puedes construir caminos en MAIN_ACTION.');
  }
  const active = getActivePlayer(state);
  if (!canAfford(active.resources, ROAD_COST)) {
    throw new Error('Recursos insuficientes para construir un camino.');
  }
  if (
    !isEdgeConnectedToPlayerNetwork(
      state.board,
      state.roads,
      state.buildings,
      edgeId,
      active.id,
    )
  ) {
    throw new Error('El camino debe estar libre y conectado a tu red.');
  }

  const nextPlayers = updatePlayer(state.players, active.id, (player) => ({
    ...player,
    resources: subtractCost(player.resources, ROAD_COST),
    stats: {
      ...player.stats,
      roadsBuilt: player.stats.roadsBuilt + 1,
    },
  }));

  const logUpdate = appendLog(state, active, 'Construyó un Camino.');

  return {
    ...state,
    players: nextPlayers,
    roads: { ...state.roads, [edgeId]: active.id },
    ...logUpdate,
  };
}

export function buildSettlement(state: GameState, vertexId: string): GameState {
  if (state.phase !== 'MAIN_ACTION') {
    throw new Error('Solo puedes construir poblados en MAIN_ACTION.');
  }
  const active = getActivePlayer(state);
  if (!canAfford(active.resources, SETTLEMENT_COST)) {
    throw new Error('Recursos insuficientes para construir un poblado.');
  }
  if (!checkDistanceRule(state.board, state.buildings, vertexId)) {
    throw new Error('El vértice debe estar libre y respetar la distancia mínima.');
  }
  if (!isVertexConnectedToPlayerRoad(state.board, state.roads, vertexId, active.id)) {
    throw new Error('El poblado debe conectarse a uno de tus caminos.');
  }

  const nextPlayers = updatePlayer(state.players, active.id, (player) => ({
    ...player,
    resources: subtractCost(player.resources, SETTLEMENT_COST),
    victoryPoints: player.victoryPoints + 1,
    stats: {
      ...player.stats,
      settlementsBuilt: player.stats.settlementsBuilt + 1,
    },
  }));

  const logUpdate = appendLog(state, active, 'Construyó un Poblado (+1 PV).');

  return applyVictoryCheck({
    ...state,
    players: nextPlayers,
    buildings: {
      ...state.buildings,
      [vertexId]: { ownerId: active.id, type: 'settlement' },
    },
    ...logUpdate,
  });
}

export function buildCity(state: GameState, vertexId: string): GameState {
  if (state.phase !== 'MAIN_ACTION') {
    throw new Error('Solo puedes mejorar a ciudad en MAIN_ACTION.');
  }
  const active = getActivePlayer(state);
  if (!canAfford(active.resources, CITY_COST)) {
    throw new Error('Recursos insuficientes para mejorar a ciudad.');
  }
  const existing = state.buildings[vertexId];
  if (!existing || existing.ownerId !== active.id || existing.type !== 'settlement') {
    throw new Error('Solo puedes mejorar uno de tus propios poblados.');
  }

  const nextPlayers = updatePlayer(state.players, active.id, (player) => ({
    ...player,
    resources: subtractCost(player.resources, CITY_COST),
    victoryPoints: player.victoryPoints + 1,
    stats: {
      ...player.stats,
      citiesBuilt: player.stats.citiesBuilt + 1,
    },
  }));

  const logUpdate = appendLog(state, active, 'Mejoró un Poblado a Ciudad (+1 PV).');

  return applyVictoryCheck({
    ...state,
    players: nextPlayers,
    buildings: {
      ...state.buildings,
      [vertexId]: { ownerId: active.id, type: 'city' },
    },
    ...logUpdate,
  });
}

export function tradeWithBank(
  state: GameState,
  giveResource: ResourceType,
  receiveResource: ResourceType,
): GameState {
  if (state.phase !== 'MAIN_ACTION') {
    throw new Error('Solo puedes comerciar con la banca en MAIN_ACTION.');
  }
  if (giveResource === receiveResource) {
    throw new Error('Debes elegir un recurso distinto para recibir.');
  }
  const active = getActivePlayer(state);
  if (active.resources[giveResource] < BANK_TRADE_RATIO) {
    throw new Error(`Necesitas ${BANK_TRADE_RATIO} de ${RESOURCE_LABELS[giveResource]} para el cambio 4:1.`);
  }

  const nextPlayers = updatePlayer(state.players, active.id, (player) => ({
    ...player,
    resources: addResource(
      addResource(player.resources, giveResource, -BANK_TRADE_RATIO),
      receiveResource,
      1,
    ),
    stats: {
      ...player.stats,
      tradesMade: player.stats.tradesMade + 1,
    },
  }));

  const logUpdate = appendLog(
    state,
    active,
    `Intercambió 4 ${RESOURCE_LABELS[giveResource]} por 1 ${RESOURCE_LABELS[receiveResource]} con la banca.`,
  );

  return {
    ...state,
    players: nextPlayers,
    ...logUpdate,
  };
}

export function endTurn(state: GameState): GameState {
  if (state.phase !== 'MAIN_ACTION') {
    throw new Error('Solo puedes terminar el turno durante MAIN_ACTION.');
  }

  const active = getActivePlayer(state);
  const nextPlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
  const nextTurn = nextPlayerIndex === 0 ? state.turnNumber + 1 : state.turnNumber;
  const nextPlayer = state.players[nextPlayerIndex];

  const logUpdate = appendLog(
    state,
    active,
    `Terminó su turno. Turno de ${nextPlayer.name}.`,
    'ROLL_DICE',
    nextTurn,
  );

  return {
    ...state,
    activePlayerIndex: nextPlayerIndex,
    turnNumber: nextTurn,
    phase: 'ROLL_DICE',
    ...logUpdate,
  };
}
