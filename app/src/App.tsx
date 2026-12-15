import { useEffect, useMemo, useRef, useState } from 'react';
import { DiceRoller } from './components/DiceRoller.tsx';
import type { DiceRollResult } from './components/DiceRoller.tsx';
import { HexBoard } from './components/HexBoard.tsx';
import type {
  BoardSelection,
  BuildMode,
  PlacedBuilding,
} from './components/HexBoard.tsx';
import { ResourceIcon } from './components/ResourceIcon.tsx';
import { RESOURCE_META, RESOURCE_ORDER } from './components/resourceMeta.ts';
import {
  BANK_TRADE_RATIO,
  buildCity,
  buildRoad,
  buildSettlement,
  CITY_COST,
  createGameState,
  DEFAULT_PLAYER_PRESETS,
  endTurn,
  getActivePlayer,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalRobberHexIds,
  getLegalSettlementVertices,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getTotalResourceCards,
  getTradeableBankResources,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  ROAD_COST,
  rollDice,
  SETTLEMENT_COST,
  stealFromVictim,
  tradeWithBank,
} from './core/gameEngine.ts';
import type { ResourceCost } from './core/gameEngine.ts';
import { generateBoard } from './core/hexMath.ts';
import type { GameState, PlayerConfig, ResourceType } from './core/types.ts';
import './App.css';

interface BuildActionDef {
  readonly id: Exclude<BuildMode, null>;
  readonly label: string;
  readonly shortLabel: string;
  readonly cost: ResourceCost;
}

const BUILD_ACTIONS: readonly BuildActionDef[] = [
  {
    id: 'road',
    label: 'Construir Camino',
    shortLabel: 'Camino',
    cost: ROAD_COST,
  },
  {
    id: 'settlement',
    label: 'Construir Poblado',
    shortLabel: 'Poblado',
    cost: SETTLEMENT_COST,
  },
  {
    id: 'city',
    label: 'Mejorar a Ciudad',
    shortLabel: 'Ciudad',
    cost: CITY_COST,
  },
];

function StartScreen({
  onStartGame,
}: {
  readonly onStartGame: (players: readonly PlayerConfig[]) => void;
}) {
  const [playerCount, setPlayerCount] = useState<3 | 4>(4);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerConfig[]>(() =>
    DEFAULT_PLAYER_PRESETS.map((p) => ({ ...p })),
  );

  const activeConfigs = playerConfigs.slice(0, playerCount);

  const handleNameChange = (index: number, name: string) => {
    setPlayerConfigs((prev) =>
      prev.map((cfg, idx) => (idx === index ? { ...cfg, name } : cfg)),
    );
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onStartGame(
      activeConfigs.map((cfg, idx) => ({
        ...cfg,
        name: cfg.name.trim() || `Jugador ${idx + 1}`,
      })),
    );
  };

  return (
    <div className="start-shell">
      <form className="start-card" onSubmit={handleSubmit}>
        <div className="start-badge">Pasa y juega · Local</div>
        <h1 className="start-title">Catan Digital</h1>
        <p className="start-subtitle">
          Elige el número de jugadores para generar la isla e iniciar la colocación
          por turnos.
        </p>

        <div className="count-selector" role="group" aria-label="Número de jugadores">
          <button
            type="button"
            className={`count-btn ${playerCount === 3 ? 'is-active' : ''}`}
            onClick={() => setPlayerCount(3)}
          >
            3 Jugadores
          </button>
          <button
            type="button"
            className={`count-btn ${playerCount === 4 ? 'is-active' : ''}`}
            onClick={() => setPlayerCount(4)}
          >
            4 Jugadores
          </button>
        </div>

        <div className="start-players-list">
          {activeConfigs.map((cfg, idx) => (
            <label key={cfg.id ?? idx} className="start-player-row">
              <span
                className="start-player-dot"
                style={{ backgroundColor: cfg.color }}
                aria-hidden="true"
              />
              <span className="start-player-index">J{idx + 1}</span>
              <input
                type="text"
                maxLength={16}
                value={cfg.name}
                onChange={(e) => handleNameChange(idx, e.target.value)}
                placeholder={`Jugador ${idx + 1}`}
                className="start-player-input"
              />
            </label>
          ))}
        </div>

        <div className="start-rules-note">
          <span>Colocación 1-2-3{playerCount === 4 ? '-4' : ''} / {playerCount === 4 ? '4-' : ''}3-2-1</span>
          <span>·</span>
          <span>10 PV para ganar</span>
          <span>·</span>
          <span>Banca 4:1</span>
        </div>

        <button type="submit" className="primary-cta-btn cta-roll start-submit-btn">
          Empezar partida
        </button>
      </form>
    </div>
  );
}

function BankTradeModal({
  resources,
  onTrade,
  onClose,
}: {
  readonly resources: GameState['players'][number]['resources'];
  readonly onTrade: (give: ResourceType, receive: ResourceType) => void;
  readonly onClose: () => void;
}) {
  const tradeable = getTradeableBankResources(resources);
  const [giveResource, setGiveResource] = useState<ResourceType>(
    tradeable[0] ?? 'wood',
  );
  const [receiveResource, setReceiveResource] = useState<ResourceType>(() => {
    const first = tradeable[0] ?? 'wood';
    return RESOURCE_ORDER.find((r) => r !== first) ?? 'brick';
  });

  const handleSelectGive = (res: ResourceType) => {
    setGiveResource(res);
    if (receiveResource === res) {
      const fallback = RESOURCE_ORDER.find((r) => r !== res);
      if (fallback) {
        setReceiveResource(fallback);
      }
    }
  };

  const canConfirm =
    resources[giveResource] >= BANK_TRADE_RATIO &&
    giveResource !== receiveResource;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Intercambio 4:1 con la banca"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Comercio con la Banca (4:1)</h2>
          <button
            type="button"
            className="log-close-btn"
            onClick={onClose}
            aria-label="Cerrar comercio"
          >
            ✕
          </button>
        </div>

        <div className="trade-section">
          <span className="trade-label">Entregas {BANK_TRADE_RATIO} cartas de:</span>
          <div className="trade-options">
            {RESOURCE_ORDER.map((res) => {
              const meta = RESOURCE_META[res];
              const available = resources[res];
              const enabled = available >= BANK_TRADE_RATIO;
              const selected = giveResource === res;

              return (
                <button
                  key={res}
                  type="button"
                  disabled={!enabled}
                  className={`trade-chip ${selected ? 'is-selected' : ''}`}
                  onClick={() => handleSelectGive(res)}
                >
                  <ResourceIcon resource={res} size={16} />
                  <span>{meta.shortLabel}</span>
                  <small>{available}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="trade-section">
          <span className="trade-label">Recibes 1 carta de:</span>
          <div className="trade-options">
            {RESOURCE_ORDER.map((res) => {
              const meta = RESOURCE_META[res];
              const disabled = res === giveResource;
              const selected = receiveResource === res;

              return (
                <button
                  key={res}
                  type="button"
                  disabled={disabled}
                  className={`trade-chip ${selected ? 'is-selected' : ''}`}
                  onClick={() => setReceiveResource(res)}
                >
                  <ResourceIcon resource={res} size={16} />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          className="primary-cta-btn cta-roll"
          disabled={!canConfirm}
          onClick={() => onTrade(giveResource, receiveResource)}
        >
          Intercambiar 4 {RESOURCE_META[giveResource].label} → 1{' '}
          {RESOURCE_META[receiveResource].label}
        </button>
      </div>
    </div>
  );
}

function RobberStealModal({
  state,
  onSelectVictim,
}: {
  readonly state: GameState;
  readonly onSelectVictim: (victimId: string) => void;
}) {
  const victims = state.pendingStealVictimIds
    .map((id) => state.players.find((p) => p.id === id))
    .filter((p): p is GameState['players'][number] => p !== undefined);

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Elegir rival para robar"
      >
        <div className="modal-header">
          <h2>Robar carta aleatoria</h2>
        </div>
        <p className="modal-desc">
          Elige a qué jugador con edificio en ese hexágono quieres robar 1 carta:
        </p>
        <div className="steal-list">
          {victims.map((victim) => (
            <button
              key={victim.id}
              type="button"
              className="steal-btn"
              onClick={() => onSelectVictim(victim.id)}
            >
              <span
                className="player-dot"
                style={{ backgroundColor: victim.color }}
                aria-hidden="true"
              />
              <strong>{victim.name}</strong>
              <span className="steal-cards">
                {getTotalResourceCards(victim.resources)} cartas
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function VictoryModal({
  state,
  onPlayAgainSamePlayers,
  onChangePlayers,
}: {
  readonly state: GameState;
  readonly onPlayAgainSamePlayers: () => void;
  readonly onChangePlayers: () => void;
}) {
  const winner =
    state.players.find((p) => p.id === state.winnerId) ?? getActivePlayer(state);

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card victory-card"
        role="dialog"
        aria-modal="true"
        aria-label="Fin de la partida"
      >
        <div className="victory-banner">
          <span
            className="victory-dot"
            style={{ backgroundColor: winner.color }}
            aria-hidden="true"
          />
          <div>
            <span className="victory-eyebrow">¡Victoria!</span>
            <h2>{winner.name} gana la partida</h2>
          </div>
          <div className="vp-pill">
            <span className="vp-value">{winner.victoryPoints}</span>
            <span className="vp-sep">/</span>
            <span className="vp-target">{state.victoryTarget} PV</span>
          </div>
        </div>

        <div className="victory-meta">
          <span>{state.turnNumber} rondas jugadas</span>
          <span>·</span>
          <span>{state.totalRolls} tiradas de dados</span>
        </div>

        <div className="victory-stats-table">
          <div className="stats-header">
            <span>Jugador</span>
            <span>PV</span>
            <span>Pob/Ciu</span>
            <span>Cam</span>
            <span>Cartas</span>
          </div>
          {state.players.map((p) => (
            <div
              key={p.id}
              className={`stats-row ${p.id === winner.id ? 'is-winner' : ''}`}
            >
              <span className="stats-player">
                <span
                  className="log-dot"
                  style={{ backgroundColor: p.color }}
                  aria-hidden="true"
                />
                {p.name}
              </span>
              <strong>{p.victoryPoints}</strong>
              <span>
                {p.stats.settlementsBuilt}/{p.stats.citiesBuilt}
              </span>
              <span>{p.stats.roadsBuilt}</span>
              <span>{p.stats.resourcesCollected}</span>
            </div>
          ))}
        </div>

        <div className="victory-actions">
          <button
            type="button"
            className="primary-cta-btn cta-roll"
            onClick={onPlayAgainSamePlayers}
          >
            Nueva partida
          </button>
          <button
            type="button"
            className="top-btn victory-secondary-btn"
            onClick={onChangePlayers}
          >
            Cambiar jugadores
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const [highlightedHexIds, setHighlightedHexIds] = useState<readonly string[]>([]);
  const [highlightPulseKey, setHighlightPulseKey] = useState(0);

  const [buildMode, setBuildMode] = useState<BuildMode>(null);
  const [isTradeOpen, setIsTradeOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);

  const rollTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (rollTimerRef.current !== null) {
      window.clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, []);

  const startNewGame = (configs: readonly PlayerConfig[]) => {
    clearTimers();
    setIsRollingDice(false);
    setHighlightedHexIds([]);
    setBuildMode(null);
    setIsTradeOpen(false);
    setIsLogOpen(false);
    setGameState(createGameState(generateBoard(), configs));
  };

  const handleRegenerateMap = () => {
    if (!gameState) {
      return;
    }
    const configs: PlayerConfig[] = gameState.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
    }));
    startNewGame(configs);
  };

  const handleRollDice = () => {
    if (!gameState || gameState.phase !== 'ROLL_DICE' || isRollingDice) {
      return;
    }
    setIsRollingDice(true);
    setBuildMode(null);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }

    rollTimerRef.current = window.setTimeout(() => {
      rollTimerRef.current = null;
      setIsRollingDice(false);

      setGameState((prev) => {
        if (!prev || prev.phase !== 'ROLL_DICE') {
          return prev;
        }
        const next = rollDice(prev);
        const producingIds = next.lastRoll?.producingHexIds ?? [];
        setHighlightedHexIds(producingIds);
        setHighlightPulseKey((k) => k + 1);

        if (producingIds.length > 0) {
          highlightTimerRef.current = window.setTimeout(() => {
            setHighlightedHexIds([]);
            highlightTimerRef.current = null;
          }, 2500);
        }
        return next;
      });
    }, 480);
  };

  const handleEndTurn = () => {
    if (!gameState || gameState.phase !== 'MAIN_ACTION') {
      return;
    }
    setBuildMode(null);
    setIsTradeOpen(false);
    setHighlightedHexIds([]);
    setGameState((prev) => (prev && prev.phase === 'MAIN_ACTION' ? endTurn(prev) : prev));
  };

  // Derive board visualization props from GameState
  const {
    boardRoads,
    boardSettlements,
    effectiveBuildMode,
    legalVertexIds,
    legalEdgeIds,
    legalHexIds,
  } = useMemo(() => {
    if (!gameState) {
      return {
        boardRoads: {},
        boardSettlements: {},
        effectiveBuildMode: null as BuildMode,
        legalVertexIds: [] as string[],
        legalEdgeIds: [] as string[],
        legalHexIds: undefined as string[] | undefined,
      };
    }

    const colorByPlayerId: Record<string, string> = {};
    for (const p of gameState.players) {
      colorByPlayerId[p.id] = p.color;
    }

    const roadColors: Record<string, string> = {};
    for (const [edgeId, ownerId] of Object.entries(gameState.roads)) {
      roadColors[edgeId] = colorByPlayerId[ownerId] ?? '#f8fafc';
    }

    const buildingVisuals: Record<string, PlacedBuilding> = {};
    for (const [vertexId, b] of Object.entries(gameState.buildings)) {
      buildingVisuals[vertexId] = {
        color: colorByPlayerId[b.ownerId] ?? '#f8fafc',
        isCity: b.type === 'city',
      };
    }

    let mode: BuildMode = null;
    let legalVertices: string[] = [];
    let legalEdges: string[] = [];
    let legalHexes: string[] | undefined = undefined;

    if (
      gameState.phase === 'SETUP_ROUND_1' ||
      gameState.phase === 'SETUP_ROUND_2'
    ) {
      if (gameState.setupStep === 'SETTLEMENT') {
        mode = 'settlement';
        legalVertices = getLegalSetupSettlementVertices(gameState);
      } else if (gameState.setupStep === 'ROAD') {
        mode = 'road';
        legalEdges = getLegalSetupRoadEdges(gameState);
      }
    } else if (gameState.phase === 'MOVE_ROBBER') {
      if (gameState.pendingStealVictimIds.length === 0) {
        legalHexes = getLegalRobberHexIds(gameState);
      }
    } else if (gameState.phase === 'MAIN_ACTION') {
      mode = buildMode;
      if (buildMode === 'road') {
        legalEdges = getLegalRoadEdges(gameState);
      } else if (buildMode === 'settlement') {
        legalVertices = getLegalSettlementVertices(gameState);
      } else if (buildMode === 'city') {
        legalVertices = getLegalCityVertices(gameState);
      }
    }

    return {
      boardRoads: roadColors,
      boardSettlements: buildingVisuals,
      effectiveBuildMode: mode,
      legalVertexIds: legalVertices,
      legalEdgeIds: legalEdges,
      legalHexIds: legalHexes,
    };
  }, [buildMode, gameState]);

  if (!gameState) {
    return <StartScreen onStartGame={startNewGame} />;
  }

  const activePlayer = getActivePlayer(gameState);
  const diceRollView: DiceRollResult | null = gameState.lastRoll
    ? {
        die1: gameState.lastRoll.die1,
        die2: gameState.lastRoll.die2,
        total: gameState.lastRoll.total,
        rollId: gameState.lastRoll.rollId,
      }
    : null;

  const legalRoadEdgesCount = getLegalRoadEdges(gameState).length;
  const legalSettlementVerticesCount = getLegalSettlementVertices(gameState).length;
  const legalCityVerticesCount = getLegalCityVertices(gameState).length;
  const tradeableResources = getTradeableBankResources(activePlayer.resources);

  const handleBoardSelect = (selection: BoardSelection | null) => {
    if (!selection) {
      if (gameState.phase === 'MAIN_ACTION') {
        setBuildMode(null);
      }
      return;
    }

    if (
      gameState.phase === 'SETUP_ROUND_1' ||
      gameState.phase === 'SETUP_ROUND_2'
    ) {
      if (
        gameState.setupStep === 'SETTLEMENT' &&
        selection.kind === 'vertex' &&
        legalVertexIds.includes(selection.id)
      ) {
        setGameState((prev) =>
          prev ? placeSetupSettlement(prev, selection.id) : prev,
        );
      } else if (
        gameState.setupStep === 'ROAD' &&
        selection.kind === 'edge' &&
        legalEdgeIds.includes(selection.id)
      ) {
        setGameState((prev) => (prev ? placeSetupRoad(prev, selection.id) : prev));
      }
      return;
    }

    if (
      gameState.phase === 'MOVE_ROBBER' &&
      gameState.pendingStealVictimIds.length === 0 &&
      selection.kind === 'hex' &&
      legalHexIds?.includes(selection.id)
    ) {
      setGameState((prev) => (prev ? moveRobber(prev, selection.id) : prev));
      return;
    }

    if (gameState.phase === 'MAIN_ACTION' && buildMode) {
      if (
        buildMode === 'road' &&
        selection.kind === 'edge' &&
        legalEdgeIds.includes(selection.id)
      ) {
        setGameState((prev) => (prev ? buildRoad(prev, selection.id) : prev));
        setBuildMode(null);
      } else if (
        buildMode === 'settlement' &&
        selection.kind === 'vertex' &&
        legalVertexIds.includes(selection.id)
      ) {
        setGameState((prev) =>
          prev ? buildSettlement(prev, selection.id) : prev,
        );
        setBuildMode(null);
      } else if (
        buildMode === 'city' &&
        selection.kind === 'vertex' &&
        legalVertexIds.includes(selection.id)
      ) {
        setGameState((prev) => (prev ? buildCity(prev, selection.id) : prev));
        setBuildMode(null);
      }
    }
  };

  const phaseLabel =
    gameState.phase === 'SETUP_ROUND_1'
      ? 'Inicio 1/2'
      : gameState.phase === 'SETUP_ROUND_2'
        ? 'Inicio 2/2'
        : `Turno ${gameState.turnNumber}`;

  const boardBanner = (() => {
    if (gameState.phase === 'SETUP_ROUND_1' || gameState.phase === 'SETUP_ROUND_2') {
      const roundTag = gameState.phase === 'SETUP_ROUND_1' ? 'Ronda 1' : 'Ronda 2';
      return gameState.setupStep === 'SETTLEMENT'
        ? `${roundTag} · ${activePlayer.name}: coloca un poblado en un vértice iluminado`
        : `${roundTag} · ${activePlayer.name}: coloca un camino adyacente`;
    }
    if (gameState.phase === 'MOVE_ROBBER') {
      return gameState.pendingStealVictimIds.length > 0
        ? 'Elige a qué rival robar 1 carta'
        : '¡Salió 7! Toca otro hexágono para mover el ladrón';
    }
    if (gameState.phase === 'MAIN_ACTION' && buildMode) {
      if (buildMode === 'road') return 'Elige una arista legal para Camino';
      if (buildMode === 'settlement') return 'Elige un vértice legal para Poblado';
      return 'Elige uno de tus poblados para Ciudad';
    }
    if (highlightedHexIds.length > 0 && gameState.lastRoll) {
      return `¡Salió ${gameState.lastRoll.total}! ${highlightedHexIds.length} ${
        highlightedHexIds.length === 1 ? 'hexágono produce' : 'hexágonos producen'
      } recursos`;
    }
    return null;
  })();

  const isBuildDisabled = (id: Exclude<BuildMode, null>) => {
    if (gameState.phase !== 'MAIN_ACTION') {
      return true;
    }
    if (id === 'road') return legalRoadEdgesCount === 0;
    if (id === 'settlement') return legalSettlementVerticesCount === 0;
    return legalCityVerticesCount === 0;
  };

  return (
    <div className="game-shell">
      {/* Compact Top Bar */}
      <header className="top-bar">
        <div
          className="player-pill"
          aria-label={`Jugador activo: ${activePlayer.name}`}
        >
          <span
            className="player-dot"
            style={{ backgroundColor: activePlayer.color }}
            aria-hidden="true"
          />
          <div className="player-meta">
            <span className="player-turn-tag">{phaseLabel}</span>
            <strong className="player-name">{activePlayer.name}</strong>
          </div>
        </div>

        <div
          className="vp-pill"
          aria-label={`${activePlayer.victoryPoints} de ${gameState.victoryTarget} puntos de victoria`}
        >
          <span className="vp-value">{activePlayer.victoryPoints}</span>
          <span className="vp-sep">/</span>
          <span className="vp-target">{gameState.victoryTarget} PV</span>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={`top-btn ${isLogOpen ? 'is-active' : ''}`}
            onClick={() => setIsLogOpen((prev) => !prev)}
            aria-expanded={isLogOpen}
            aria-label="Historial de turnos"
            title="Historial de turnos"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 8v4l3 3" />
              <circle cx="12" cy="12" r="9" />
            </svg>
            <span className="top-btn-label">Historial</span>
          </button>

          <button
            type="button"
            className="top-btn top-btn-map"
            onClick={handleRegenerateMap}
            aria-label="Regenerar mapa y reiniciar partida"
            title="Regenerar mapa"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 0 1 15.5-6.3L21 8" />
              <path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16" />
              <path d="M8 16H3v5" />
            </svg>
            <span className="top-btn-label">Mapa</span>
          </button>
        </div>
      </header>

      {/* Central ~70% Board Stage */}
      <main className="board-stage" aria-label="Tablero de juego">
        <HexBoard
          board={gameState.board}
          highlightedHexIds={highlightedHexIds}
          highlightPulseKey={highlightPulseKey}
          buildMode={effectiveBuildMode}
          legalVertexIds={legalVertexIds}
          legalEdgeIds={legalEdgeIds}
          legalHexIds={legalHexIds}
          roads={boardRoads}
          settlements={boardSettlements}
          onSelectElement={handleBoardSelect}
        />

        <div className="board-overlay-top">
          <DiceRoller
            roll={diceRollView}
            isRolling={isRollingDice}
            canRoll={gameState.phase === 'ROLL_DICE' && !isRollingDice}
            onRoll={handleRollDice}
          />

          {boardBanner && (
            <div className="board-status-pill" role="status">
              <span>{boardBanner}</span>
              {gameState.phase === 'MAIN_ACTION' && buildMode && (
                <button
                  type="button"
                  className="pill-cancel-btn"
                  onClick={() => setBuildMode(null)}
                >
                  Cancelar
                </button>
              )}
            </div>
          )}
        </div>

        {/* Turn Log Drawer */}
        {isLogOpen && (
          <section className="turn-log-drawer" aria-label="Historial de turnos">
            <div className="turn-log-header">
              <h2>Historial de turnos</h2>
              <button
                type="button"
                className="log-close-btn"
                onClick={() => setIsLogOpen(false)}
                aria-label="Cerrar historial"
              >
                ✕
              </button>
            </div>
            <ul className="turn-log-list">
              {gameState.logs.map((entry) => (
                <li key={entry.id} className="turn-log-item">
                  <span
                    className="log-dot"
                    style={{ backgroundColor: entry.playerColor }}
                    aria-hidden="true"
                  />
                  <div className="log-body">
                    <div className="log-meta">
                      <strong>{entry.playerName}</strong>
                      <span>Turno {entry.turn}</span>
                    </div>
                    <p>{entry.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Bottom Player HUD */}
      <footer className="player-hud" aria-label="Panel del jugador">
        <div className="hud-inner">
          {/* Resource Cards Hand */}
          <div
            className="resource-hand"
            role="region"
            aria-label="Mano de cartas de recursos"
          >
            {RESOURCE_ORDER.map((res) => {
              const meta = RESOURCE_META[res];
              const count = activePlayer.resources[res];
              return (
                <div
                  key={res}
                  className={`resource-card ${count === 0 ? 'is-empty' : ''}`}
                  style={{
                    backgroundColor: meta.bg,
                    borderColor: meta.border,
                  }}
                >
                  <div className="resource-card-top">
                    <ResourceIcon resource={res} size={17} />
                    <span className="resource-count">{count}</span>
                  </div>
                  <span className="resource-label">{meta.label}</span>
                </div>
              );
            })}
          </div>

          {/* Quick Actions Bar */}
          <div className="quick-actions" role="group" aria-label="Acciones rápidas">
            {BUILD_ACTIONS.map((action) => {
              const disabled = isBuildDisabled(action.id);
              const isSelected = buildMode === action.id;

              return (
                <button
                  key={action.id}
                  type="button"
                  className={`action-btn ${isSelected ? 'is-selected' : ''} ${
                    disabled ? 'is-disabled' : ''
                  }`}
                  disabled={disabled}
                  onClick={() =>
                    setBuildMode((prev) => (prev === action.id ? null : action.id))
                  }
                  title={action.label}
                >
                  <span className="action-title">{action.shortLabel}</span>
                  <span className="action-cost">
                    {(Object.keys(action.cost) as ResourceType[]).map((res) => {
                      const amount = action.cost[res] ?? 0;
                      const enough = activePlayer.resources[res] >= amount;
                      return (
                        <span
                          key={res}
                          className={`cost-chip ${enough ? 'is-met' : 'is-missing'}`}
                        >
                          <ResourceIcon resource={res} size={11} />
                          <span>{amount}</span>
                        </span>
                      );
                    })}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              className={`action-btn ${
                gameState.phase !== 'MAIN_ACTION' || tradeableResources.length === 0
                  ? 'is-disabled'
                  : ''
              }`}
              disabled={
                gameState.phase !== 'MAIN_ACTION' || tradeableResources.length === 0
              }
              onClick={() => {
                setBuildMode(null);
                setIsTradeOpen(true);
              }}
              title="Intercambio 4:1 con la banca"
            >
              <span className="action-title">Banca 4:1</span>
              <span className="action-cost">
                <span
                  className={`cost-chip ${
                    tradeableResources.length > 0 ? 'is-met' : 'is-missing'
                  }`}
                >
                  4 → 1
                </span>
              </span>
            </button>
          </div>

          {/* Contextual Primary CTA */}
          <div className="primary-cta-wrap">
            {gameState.phase === 'ROLL_DICE' || isRollingDice ? (
              <button
                type="button"
                className="primary-cta-btn cta-roll"
                disabled={isRollingDice}
                onClick={handleRollDice}
              >
                {isRollingDice ? 'Lanzando...' : 'Tirar dados'}
              </button>
            ) : gameState.phase === 'MAIN_ACTION' ? (
              <button
                type="button"
                className="primary-cta-btn cta-end-turn"
                onClick={handleEndTurn}
              >
                Terminar turno
              </button>
            ) : (
              <button
                type="button"
                className="primary-cta-btn cta-waiting"
                disabled
              >
                {gameState.phase === 'MOVE_ROBBER'
                  ? 'Mueve el ladrón'
                  : gameState.phase === 'GAME_OVER'
                    ? 'Partida finalizada'
                    : gameState.setupStep === 'SETTLEMENT'
                      ? 'Coloca poblado inicial'
                      : 'Coloca camino inicial'}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modals */}
      {isTradeOpen && gameState.phase === 'MAIN_ACTION' && (
        <BankTradeModal
          resources={activePlayer.resources}
          onClose={() => setIsTradeOpen(false)}
          onTrade={(give, receive) => {
            setGameState((prev) =>
              prev ? tradeWithBank(prev, give, receive) : prev,
            );
            setIsTradeOpen(false);
          }}
        />
      )}

      {gameState.phase === 'MOVE_ROBBER' &&
        gameState.pendingStealVictimIds.length > 0 && (
          <RobberStealModal
            state={gameState}
            onSelectVictim={(victimId) =>
              setGameState((prev) => (prev ? stealFromVictim(prev, victimId) : prev))
            }
          />
        )}

      {gameState.phase === 'GAME_OVER' && (
        <VictoryModal
          state={gameState}
          onPlayAgainSamePlayers={handleRegenerateMap}
          onChangePlayers={() => {
            clearTimers();
            setGameState(null);
          }}
        />
      )}
    </div>
  );
}

export default App;
