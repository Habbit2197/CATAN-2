import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DiceRoller } from './components/DiceRoller.tsx';
import type { DiceRollResult } from './components/DiceRoller.tsx';
import { GameCard } from './components/GameCard.tsx';
import type { CostCardType, ManeuverKind } from './components/GameCard.tsx';
import { HexBoard } from './components/HexBoard.tsx';
import type {
  BoardSelection,
  BuildMode,
  GhostPiece,
  PlacedBuilding,
} from './components/HexBoard.tsx';
import { DiscardModal } from './components/hud/DiscardModal.tsx';
import {
  EventToasts,
  LogRow,
  LogTicker,
  PhaseBar,
  StealFx,
} from './components/hud/GameFeedback.tsx';
import type { GameToast, PhaseInfo } from './components/hud/GameFeedback.tsx';
import { GameIcon } from './components/hud/GameIcons.tsx';
import { ScoreBoard } from './components/hud/ScoreBoard.tsx';
import { getQuickTrades } from './components/hud/tradeSuggestions.ts';
import { ResourceIcon } from './components/ResourceIcon.tsx';
import { RESOURCE_META, RESOURCE_ORDER } from './components/resourceMeta.ts';
import { IncomingTradeCard, TradeModal } from './components/TradeModal.tsx';
import type { CounterPrefill } from './components/TradeModal.tsx';
import {
  getNextPendingBotDiscarder,
  getNextPendingBotTradeResponder,
  respondBotDiscard,
  respondBotToTradeOffer,
  stepBot,
} from './core/botPlayer.ts';
import { CAPTAIN_ORDER, CAPTAINS, getCaptainDef } from './core/captains.ts';
import type { CaptainId } from './core/captains.ts';
import {
  acceptPlayerTrade,
  buildCity,
  buildRoad,
  buildSettlement,
  buyManeuverCard,
  canAfford,
  CITY_COST,
  counterPlayerTrade,
  createGameState,
  DEFAULT_PLAYER_PRESETS,
  discardResources,
  endTurn,
  getActivePlayer,
  getCartographerWaivedOptions,
  getEffectiveCityCost,
  getLegalCityVertices,
  getLegalRoadEdges,
  getLegalRobberHexIds,
  getLegalSettlementVertices,
  getLegalSetupRoadEdges,
  getLegalSetupSettlementVertices,
  getLongestRoadLengths,
  getPendingDiscards,
  getPlayableManeuverCards,
  getPlayerPieceCounts,
  getPlayerTradeRatios,
  getTotalResourceCards,
  getTradeableBankResources,
  MANEUVER_COST,
  moveRobber,
  placeSetupRoad,
  placeSetupSettlement,
  playManeuverCard,
  proposePlayerTrade,
  redeemTideTokens,
  rejectPlayerTrade,
  ROAD_COST,
  rollDice,
  SETTLEMENT_COST,
  stealFromVictim,
  TIDE_TRADE_COST,
  TRADE_ACTION_TYPES,
  tradeWithBank,
} from './core/gameEngine.ts';
import type { ResourceCost } from './core/gameEngine.ts';
import { generateBoard } from './core/hexMath.ts';
import type {
  GameState,
  ManeuverCard,
  ManeuverCardType,
  PlayerConfig,
  PlayerState,
  ResourceType,
  TradeOffer,
} from './core/types.ts';
import { useMultiplayerGame } from './hooks/useMultiplayerGame.ts';
import type { MultiplayerGameAction } from './hooks/useMultiplayerGame.ts';
import {
  isSoundMuted,
  playBuildCitadel,
  playBuildPort,
  playBuildRoad,
  playCaptainAbility,
  playCardFlip,
  playCoinGain,
  playCorsairAlert,
  playDiceRoll,
  playError,
  playResourceLoss,
  playSteal,
  playTitleGained,
  playTradeConfirm,
  playTurnStart,
  playUiTap,
  playVictoryFanfare,
  toggleSoundMuted,
  triggerHaptic,
} from './utils/soundEffects.ts';
import './App.css';

type PlayMode = 'pass_and_play' | 'vs_bots' | 'online';

interface BuildActionDef {
  readonly id: Exclude<BuildMode, null>;
  readonly label: string;
  readonly shortLabel: string;
  readonly cost: ResourceCost;
}

const BUILD_ACTIONS: readonly BuildActionDef[] = [
  {
    id: 'road',
    label: 'Trazar Ruta Marítima',
    shortLabel: 'Ruta',
    cost: ROAD_COST,
  },
  {
    id: 'settlement',
    label: 'Fundar Puerto',
    shortLabel: 'Puerto',
    cost: SETTLEMENT_COST,
  },
  {
    id: 'city',
    label: 'Erigir Ciudadela',
    shortLabel: 'Ciudadela',
    cost: CITY_COST,
  },
];

const COST_CARD_ORDER: readonly CostCardType[] = [
  'route',
  'port',
  'citadel',
  'maneuver',
];

const FAN_LAYOUT: readonly {
  readonly rotateDeg: number;
  readonly offsetY: number;
}[] = [
  { rotateDeg: -7, offsetY: 7 },
  { rotateDeg: -3.5, offsetY: 2.5 },
  { rotateDeg: 0, offsetY: 0 },
  { rotateDeg: 3.5, offsetY: 2.5 },
  { rotateDeg: 7, offsetY: 7 },
];

function mapCardTypeToVisual(type: ManeuverCardType): ManeuverKind {
  switch (type) {
    case 'knight':
      return 'corsair';
    case 'road_building':
      return 'tradewind';
    case 'year_of_plenty':
    case 'monopoly':
      return 'chart';
    case 'victory_point':
      return 'expedition';
  }
}

const MANEUVER_TITLES: Readonly<Record<ManeuverCardType, string>> = {
  knight: 'Vigía (Corsario)',
  victory_point: 'Gran Expedición (+1 PV)',
  road_building: 'Construcción de Rutas (2 gratis)',
  year_of_plenty: 'Abundancia (+2 recursos)',
  monopoly: 'Monopolio',
};

/**
 * Who is "looking at the screen": online it is the socket's player; locally it is
 * the active human, or the first human while bots are playing.
 */
function getViewerPlayer(
  state: GameState,
  isOnline: boolean,
  onlinePlayerId: string | null,
): PlayerState {
  const active = getActivePlayer(state);
  if (isOnline) {
    return state.players.find((p) => p.id === onlinePlayerId) ?? active;
  }
  if (!active.isBot) return active;
  return state.players.find((p) => !p.isBot) ?? active;
}

function isCoarsePointer(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function playActionSound(action: MultiplayerGameAction): void {
  switch (action.type) {
    case 'place_setup_settlement':
    case 'build_settlement':
      playBuildPort();
      break;
    case 'place_setup_road':
    case 'build_road':
      playBuildRoad();
      break;
    case 'build_city':
      playBuildCitadel();
      break;
    case 'move_robber':
      playCorsairAlert();
      break;
    case 'discard_resources':
      playResourceLoss();
      break;
    case 'buy_maneuver':
    case 'play_maneuver':
      playCardFlip();
      break;
    case 'trade_bank':
    case 'redeem_tide':
    case TRADE_ACTION_TYPES.ACCEPT:
    case TRADE_ACTION_TYPES.PROPOSE:
    case TRADE_ACTION_TYPES.COUNTER:
      playTradeConfirm();
      break;
    default:
      break;
  }
}

const PIECE_LABELS: Readonly<Record<Exclude<BuildMode, null>, string>> = {
  road: 'Ruta Marítima',
  settlement: 'Puerto',
  city: 'Ciudadela',
};

function nextCaptain(current: CaptainId): CaptainId {
  const idx = CAPTAIN_ORDER.indexOf(current);
  return CAPTAIN_ORDER[(idx + 1) % CAPTAIN_ORDER.length];
}

function StartScreen({
  mp,
  onStartLocal,
}: {
  readonly mp: ReturnType<typeof useMultiplayerGame>;
  readonly onStartLocal: (players: readonly PlayerConfig[]) => void;
}) {
  const [playMode, setPlayMode] = useState<PlayMode>('vs_bots');
  const [playerCount, setPlayerCount] = useState<3 | 4>(4);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerConfig[]>(() =>
    DEFAULT_PLAYER_PRESETS.map((p, idx) => ({
      ...p,
      captainId: CAPTAIN_ORDER[idx % CAPTAIN_ORDER.length],
    })),
  );

  // Online fields
  const [onlineName, setOnlineName] = useState('Elena');
  const [onlineCaptain, setOnlineCaptain] = useState<CaptainId>('cartographer');
  const [joinCode, setJoinCode] = useState('');

  const activeConfigs = playerConfigs.slice(0, playerCount);

  const handleNameChange = (index: number, name: string) => {
    setPlayerConfigs((prev) =>
      prev.map((cfg, idx) => (idx === index ? { ...cfg, name } : cfg)),
    );
  };

  const handleCycleCaptain = (index: number) => {
    setPlayerConfigs((prev) =>
      prev.map((cfg, idx) =>
        idx === index
          ? {
              ...cfg,
              captainId: nextCaptain(
                cfg.captainId ?? CAPTAIN_ORDER[idx % CAPTAIN_ORDER.length],
              ),
            }
          : cfg,
      ),
    );
  };

  const handleSubmitLocal = (event: React.FormEvent) => {
    event.preventDefault();
    onStartLocal(
      activeConfigs.map((cfg, idx) => ({
        ...cfg,
        name:
          playMode === 'vs_bots' && idx > 0
            ? `${cfg.name.trim() || `Bot ${idx}`} (IA)`
            : cfg.name.trim() || `Navegante ${idx + 1}`,
        isBot: playMode === 'vs_bots' && idx > 0,
        captainId: cfg.captainId ?? CAPTAIN_ORDER[idx % CAPTAIN_ORDER.length],
      })),
    );
  };

  // Online Lobby View
  if (mp.room && !mp.room.started) {
    const isHost = mp.room.hostPlayerId === mp.playerId;
    const canStart = mp.room.players.length >= 3 && mp.room.players.length <= 4;
    const myLobbyPlayer = mp.room.players.find((p) => p.id === mp.playerId);

    return (
      <div className="start-shell">
        <div className="start-card">
          <div className="start-badge">
            Sala Online · {mp.connected ? 'Conectado' : 'Reconectando'}
          </div>
          <h1 className="start-title">Código: {mp.room.code}</h1>
          <p className="start-subtitle">
            Comparte el código ({mp.room.players.length}/{mp.room.maxPlayers} navegantes) y
            elige tu Capitán antes de zarpar.
          </p>

          <div className="start-players-list">
            {mp.room.players.map((p) => {
              const cap = getCaptainDef(p.captainId);
              return (
                <div key={p.id} className="start-player-row">
                  <span
                    className="start-player-dot"
                    style={{ backgroundColor: p.color }}
                    aria-hidden="true"
                  />
                  <strong className="lobby-player-name">{p.name}</strong>
                  <span
                    className="captain-pill-badge"
                    style={{ borderColor: cap.accentColor, color: cap.accentColor }}
                  >
                    {cap.name}
                  </span>
                  <span className="lobby-tags">
                    {p.isHost ? 'Host' : ''}
                    {p.id === mp.playerId ? ' (Tú)' : ''}
                    {!p.connected ? ' · Offline' : ''}
                  </span>
                </div>
              );
            })}
          </div>

          {myLobbyPlayer && (
            <div className="captain-selector-box">
              <span className="trade-label">Elige tu Capitán:</span>
              <div className="captain-grid">
                {CAPTAIN_ORDER.map((cId) => {
                  const cap = CAPTAINS[cId];
                  const selected = myLobbyPlayer.captainId === cId;
                  return (
                    <button
                      key={cId}
                      type="button"
                      className={`captain-option-btn ${selected ? 'is-selected' : ''}`}
                      style={
                        selected ? { borderColor: cap.accentColor } : undefined
                      }
                      onClick={() => void mp.selectCaptain(cId)}
                    >
                      <strong style={{ color: cap.accentColor }}>{cap.name}</strong>
                      <small>{cap.shortBadge}</small>
                    </button>
                  );
                })}
              </div>
              <p className="captain-preview-desc">
                {getCaptainDef(myLobbyPlayer.captainId).description}
              </p>
            </div>
          )}

          {mp.error && <div className="error-banner">{mp.error}</div>}

          <div className="victory-actions">
            {isHost ? (
              <button
                type="button"
                className="primary-cta-btn cta-roll"
                disabled={!canStart}
                onClick={() => void mp.startGame()}
              >
                {canStart ? 'Iniciar partida' : 'Esperando (mín. 3)'}
              </button>
            ) : (
              <button type="button" className="primary-cta-btn cta-waiting" disabled>
                Esperando al anfitrión...
              </button>
            )}
            <button
              type="button"
              className="top-btn victory-secondary-btn"
              onClick={mp.leaveRoom}
            >
              Salir
            </button>
          </div>
        </div>
      </div>
    );
  }

  const previewCaptain = getCaptainDef(
    activeConfigs[0]?.captainId ?? CAPTAIN_ORDER[0],
  );

  return (
    <div className="start-shell">
      <div className="start-card">
        <div className="start-badge">Archipiélago Volcánico</div>
        <h1 className="start-title">Islas de Obsidiana</h1>

        <div className="mode-tabs" role="tablist" aria-label="Modo de juego">
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'vs_bots'}
            className={`mode-tab ${playMode === 'vs_bots' ? 'is-active' : ''}`}
            onClick={() => setPlayMode('vs_bots')}
          >
            Vs Bots (IA)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'pass_and_play'}
            className={`mode-tab ${playMode === 'pass_and_play' ? 'is-active' : ''}`}
            onClick={() => setPlayMode('pass_and_play')}
          >
            Pasa y Juega
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={playMode === 'online'}
            className={`mode-tab ${playMode === 'online' ? 'is-active' : ''}`}
            onClick={() => setPlayMode('online')}
          >
            Online
          </button>
        </div>

        <div className="count-selector" role="group" aria-label="Número de jugadores">
          <button
            type="button"
            className={`count-btn ${playerCount === 3 ? 'is-active' : ''}`}
            onClick={() => setPlayerCount(3)}
          >
            3 Navegantes
          </button>
          <button
            type="button"
            className={`count-btn ${playerCount === 4 ? 'is-active' : ''}`}
            onClick={() => setPlayerCount(4)}
          >
            4 Navegantes
          </button>
        </div>

        {playMode === 'online' ? (
          <div className="online-panel">
            {mp.savedSession && (
              <button
                type="button"
                className="reconnect-banner"
                onClick={() => void mp.resumeSavedSession()}
              >
                Reconectar a sala <strong>{mp.savedSession.roomCode}</strong> como{' '}
                {mp.savedSession.playerName}
              </button>
            )}

            <label className="start-player-row">
              <span className="start-player-index">Tú</span>
              <input
                type="text"
                maxLength={16}
                value={onlineName}
                onChange={(e) => setOnlineName(e.target.value)}
                placeholder="Tu nombre"
                className="start-player-input"
              />
            </label>

            <div className="captain-selector-box">
              <span className="trade-label">Tu Capitán inicial:</span>
              <div className="captain-grid">
                {CAPTAIN_ORDER.map((cId) => {
                  const cap = CAPTAINS[cId];
                  const selected = onlineCaptain === cId;
                  return (
                    <button
                      key={cId}
                      type="button"
                      className={`captain-option-btn ${selected ? 'is-selected' : ''}`}
                      style={
                        selected ? { borderColor: cap.accentColor } : undefined
                      }
                      onClick={() => setOnlineCaptain(cId)}
                    >
                      <strong style={{ color: cap.accentColor }}>{cap.name}</strong>
                      <small>{cap.shortBadge}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {mp.error && <div className="error-banner">{mp.error}</div>}

            <button
              type="button"
              className="primary-cta-btn cta-roll"
              disabled={mp.connecting}
              onClick={() =>
                void mp.createRoom(onlineName, playerCount, onlineCaptain)
              }
            >
              {mp.connecting ? 'Conectando...' : `Crear sala (${playerCount} jug.)`}
            </button>

            <div className="join-row">
              <input
                type="text"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ABCD"
                className="code-input"
                aria-label="Código de sala de 4 letras"
              />
              <button
                type="button"
                className="top-btn join-btn"
                disabled={mp.connecting || joinCode.trim().length !== 4}
                onClick={() => void mp.joinRoom(joinCode, onlineName)}
              >
                Unirse
              </button>
            </div>
          </div>
        ) : (
          <form className="local-start-form" onSubmit={handleSubmitLocal}>
            <div className="start-players-list">
              {activeConfigs.map((cfg, idx) => {
                const capId =
                  cfg.captainId ?? CAPTAIN_ORDER[idx % CAPTAIN_ORDER.length];
                const cap = getCaptainDef(capId);
                return (
                  <div key={cfg.id ?? idx} className="start-player-row">
                    <span
                      className="start-player-dot"
                      style={{ backgroundColor: cfg.color }}
                      aria-hidden="true"
                    />
                    <span className="start-player-index">
                      {playMode === 'vs_bots' && idx > 0 ? 'IA' : `J${idx + 1}`}
                    </span>
                    <input
                      type="text"
                      maxLength={16}
                      value={cfg.name}
                      onChange={(e) => handleNameChange(idx, e.target.value)}
                      placeholder={`Navegante ${idx + 1}`}
                      className="start-player-input"
                    />
                    <button
                      type="button"
                      className="captain-cycle-btn"
                      style={{ borderColor: cap.accentColor, color: cap.accentColor }}
                      onClick={() => handleCycleCaptain(idx)}
                      title={`${cap.name}: ${cap.description}`}
                    >
                      {cap.name}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="captain-preview-box">
              <strong style={{ color: previewCaptain.accentColor }}>
                {previewCaptain.name}:
              </strong>{' '}
              <span>{previewCaptain.description}</span>
            </div>

            <button type="submit" className="primary-cta-btn cta-roll start-submit-btn">
              Empezar travesía
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

function CardAndManeuverModal({
  state,
  viewerPlayer,
  isMyTurn,
  onBuyManeuver,
  onPlayManeuver,
  onClose,
}: {
  readonly state: GameState;
  readonly viewerPlayer: GameState['players'][number];
  readonly isMyTurn: boolean;
  readonly onBuyManeuver: () => void;
  readonly onPlayManeuver: (
    card: ManeuverCard,
    options?: {
      readonly resources?: readonly [ResourceType, ResourceType];
      readonly resource?: ResourceType;
    },
  ) => void;
  readonly onClose: () => void;
}) {
  const [previewFlipped, setPreviewFlipped] = useState(false);
  const [pickingForCard, setPickingForCard] = useState<ManeuverCard | null>(null);
  const [pickResA, setPickResA] = useState<ResourceType>('wood');
  const [pickResB, setPickResB] = useState<ResourceType>('ore');

  const canBuy =
    isMyTurn &&
    state.phase === 'MAIN_ACTION' &&
    state.maneuverDeck.length > 0 &&
    canAfford(viewerPlayer.resources, MANEUVER_COST);

  const playableIds = new Set(
    isMyTurn ? getPlayableManeuverCards(state).map((c) => c.id) : [],
  );
  const ownedUnplayed = viewerPlayer.maneuverCards.filter((c) => !c.played);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card cards-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Cartas de costes y maniobras"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Maniobras ({state.maneuverDeck.length} en mazo)</h2>
          <button
            type="button"
            className="log-close-btn"
            onClick={onClose}
            aria-label="Cerrar cartas"
          >
            ✕
          </button>
        </div>

        <div className="cards-modal-section">
          <div className="maneuver-buy-row">
            <span className="trade-label">
              Tu mano ({ownedUnplayed.length}) · Gran Vigía: {viewerPlayer.knightsPlayed}/3
            </span>
            <button
              type="button"
              className="top-btn flip-toggle-btn"
              disabled={!canBuy}
              onClick={onBuyManeuver}
            >
              Comprar Maniobra (1 Cáñ · 1 Esp · 1 Obs)
            </button>
          </div>

          {ownedUnplayed.length > 0 ? (
            <div className="owned-maneuver-list">
              {ownedUnplayed.map((card) => {
                const canPlay = playableIds.has(card.id);
                const sameTurnLocked = card.boughtOnTurn >= state.turnSequence;
                return (
                  <div key={card.id} className="owned-maneuver-item">
                    <GameCard
                      variant="maneuver"
                      maneuverKind={mapCardTypeToVisual(card.type)}
                      flipped
                      size="sm"
                    />
                    <span className="owned-maneuver-name">
                      {MANEUVER_TITLES[card.type]}
                    </span>
                    {card.type !== 'victory_point' ? (
                      <button
                        type="button"
                        className="top-btn"
                        disabled={!canPlay}
                        onClick={() => {
                          if (
                            card.type === 'year_of_plenty' ||
                            card.type === 'monopoly'
                          ) {
                            setPickingForCard(card);
                          } else {
                            onPlayManeuver(card);
                            onClose();
                          }
                        }}
                      >
                        {canPlay
                          ? 'Jugar'
                          : sameTurnLocked
                            ? 'Próx. turno'
                            : 'Bloqueada'}
                      </button>
                    ) : (
                      <span className="vp-hidden-tag">Oculta (+1 PV)</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="maneuver-showcase">
              <div className="maneuver-controls">
                <span className="trade-label">
                  Toca la carta para voltear en 3D (dorso / anverso).
                </span>
                <button
                  type="button"
                  className="top-btn flip-toggle-btn"
                  onClick={() => {
                    playCardFlip();
                    setPreviewFlipped((p) => !p);
                  }}
                >
                  {previewFlipped ? 'Ver Dorso' : 'Voltear Carta'}
                </button>
              </div>
              <div className="maneuver-card-stage">
                <GameCard
                  variant="maneuver"
                  maneuverKind="corsair"
                  flipped={previewFlipped}
                  size="lg"
                  onClick={() => {
                    playCardFlip();
                    setPreviewFlipped((p) => !p);
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {pickingForCard && (
          <div className="maneuver-picker-box">
            <strong>
              {pickingForCard.type === 'year_of_plenty'
                ? 'Elige 2 recursos de la reserva:'
                : 'Elige el recurso a monopolizar:'}
            </strong>
            <div className="trade-options">
              {RESOURCE_ORDER.map((res) => (
                <button
                  key={res}
                  type="button"
                  className={`trade-chip ${pickResA === res ? 'is-selected' : ''}`}
                  onClick={() => setPickResA(res)}
                >
                  <ResourceIcon resource={res} size={15} />
                  <span>{RESOURCE_META[res].shortLabel}</span>
                </button>
              ))}
            </div>
            {pickingForCard.type === 'year_of_plenty' && (
              <div className="trade-options">
                {RESOURCE_ORDER.map((res) => (
                  <button
                    key={`b-${res}`}
                    type="button"
                    className={`trade-chip ${pickResB === res ? 'is-selected' : ''}`}
                    onClick={() => setPickResB(res)}
                  >
                    <ResourceIcon resource={res} size={15} />
                    <span>{RESOURCE_META[res].shortLabel}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="victory-actions">
              <button
                type="button"
                className="primary-cta-btn cta-roll"
                onClick={() => {
                  onPlayManeuver(
                    pickingForCard,
                    pickingForCard.type === 'year_of_plenty'
                      ? { resources: [pickResA, pickResB] }
                      : { resource: pickResA },
                  );
                  setPickingForCard(null);
                  onClose();
                }}
              >
                Confirmar Maniobra
              </button>
              <button
                type="button"
                className="top-btn victory-secondary-btn"
                onClick={() => setPickingForCard(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        <div className="cards-modal-section">
          <span className="trade-label">Cartas de Coste</span>
          <div className="cost-cards-grid">
            {COST_CARD_ORDER.map((costType) => (
              <GameCard
                key={costType}
                variant="cost"
                costType={costType}
                size="sm"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function RobberStealModal({
  state,
  activePlayer,
  onSelectVictim,
}: {
  readonly state: GameState;
  readonly activePlayer: GameState['players'][number];
  readonly onSelectVictim: (victimId: string, chosenResource?: ResourceType) => void;
}) {
  const isLookout = activePlayer.captainId === 'lookout';
  const victims = state.pendingStealVictimIds
    .map((id) => state.players.find((p) => p.id === id))
    .filter((p): p is GameState['players'][number] => p !== undefined);

  const [selectedVictimId, setSelectedVictimId] = useState<string>(
    victims[0]?.id ?? '',
  );

  const getAvailableResourcesForVictim = (
    victim: GameState['players'][number],
  ): readonly ResourceType[] => {
    const inspected = state.robberInspectableResources?.[victim.id];
    if (inspected) {
      return inspected;
    }
    return RESOURCE_ORDER.filter((res) => victim.resources[res] > 0);
  };

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Elegir rival para saquear"
      >
        <div className="modal-header">
          <h2>
            {isLookout ? 'Ojo del Vigía · Robo Dirigido' : 'Abordaje del Corsario'}
          </h2>
        </div>
        <p className="modal-desc">
          {isLookout
            ? 'Tu habilidad de El Vigía te permite elegir qué recurso específico robar de la mano rival:'
            : 'Elige a qué navegante con puerto o ciudadela en ese hexágono robar 1 carta aleatoria:'}
        </p>

        {isLookout ? (
          <div className="lookout-steal-box">
            {victims.length > 1 && (
              <div className="trade-target-pills">
                {victims.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`kind-pill ${selectedVictimId === v.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedVictimId(v.id)}
                  >
                    <span
                      className="mini-dot"
                      style={{ backgroundColor: v.color }}
                      aria-hidden="true"
                    />
                    {v.name}
                  </button>
                ))}
              </div>
            )}

            {(() => {
              const target =
                victims.find((v) => v.id === selectedVictimId) ?? victims[0];
              if (!target) return null;
              const available = getAvailableResourcesForVictim(target);

              return (
                <div className="lookout-resources-grid">
                  {available.map((res) => (
                    <button
                      key={res}
                      type="button"
                      className="trade-chip is-selected"
                      onClick={() => onSelectVictim(target.id, res)}
                    >
                      <ResourceIcon resource={res} size={18} />
                      <span>Robar {RESOURCE_META[res].shortLabel}</span>
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        ) : (
          <div className="steal-list">
            {victims.map((victim) => {
              const count =
                victim.publicResourceCount ??
                getTotalResourceCards(victim.resources);
              return (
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
                  <span className="steal-cards">{count} cartas</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function VictoryModal({
  state,
  isOnline,
  onPlayAgainSamePlayers,
  onChangePlayers,
}: {
  readonly state: GameState;
  readonly isOnline: boolean;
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
            <span className="victory-eyebrow">¡Señor del Archipiélago!</span>
            <h2>{winner.name} gana la partida</h2>
          </div>
          <div className="vp-pill">
            <span className="vp-value">{winner.victoryPoints}</span>
            <span className="vp-sep">/</span>
            <span className="vp-target">{state.victoryTarget} PV</span>
          </div>
        </div>

        <div className="victory-meta">
          <span>{state.turnNumber} rondas</span>
          <span>·</span>
          <span>{state.totalRolls} tiradas</span>
          {state.longestRoadOwnerId && (
            <>
              <span>·</span>
              <span>Ruta máx: {state.longestRoadLength}</span>
            </>
          )}
        </div>

        <div className="victory-stats-table">
          <div className="stats-header">
            <span>Navegante</span>
            <span>PV</span>
            <span>Pto/Ciu</span>
            <span>Rut</span>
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
          {!isOnline && (
            <button
              type="button"
              className="primary-cta-btn cta-roll"
              onClick={onPlayAgainSamePlayers}
            >
              Nueva partida
            </button>
          )}
          <button
            type="button"
            className="top-btn victory-secondary-btn"
            onClick={onChangePlayers}
          >
            {isOnline ? 'Volver al inicio' : 'Cambiar jugadores'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const mp = useMultiplayerGame();
  const [localGameState, setLocalGameState] = useState<GameState | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const [highlightedHexIds, setHighlightedHexIds] = useState<readonly string[]>([]);
  const [highlightPulseKey, setHighlightPulseKey] = useState(0);

  const [buildMode, setBuildMode] = useState<BuildMode>(null);
  const [cartographerWaive, setCartographerWaive] = useState<'wood' | 'brick'>('brick');
  const [elevatedCard, setElevatedCard] = useState<ResourceType | null>(null);
  const [isTradeOpen, setIsTradeOpen] = useState(false);
  const [counterPrefill, setCounterPrefill] = useState<CounterPrefill | null>(null);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isCardsOpen, setIsCardsOpen] = useState(false);
  const [isCaptainInfoOpen, setIsCaptainInfoOpen] = useState(false);
  const [isMuted, setIsMuted] = useState<boolean>(() => isSoundMuted());
  const [pendingPlacement, setPendingPlacement] = useState<GhostPiece | null>(null);
  const [toasts, setToasts] = useState<readonly GameToast[]>([]);
  const toastIdRef = useRef(0);

  const rollTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const lastSeenRollIdRef = useRef<number>(0);
  const lastSeenTradeIdRef = useRef<string | null>(null);
  const victoryPlayedRef = useRef<boolean>(false);

  const isOnline = mp.gameState !== null;
  const gameState = isOnline ? mp.gameState : localGameState;
  const viewer = gameState ? getViewerPlayer(gameState, isOnline, mp.playerId) : null;
  const viewerId = viewer?.id ?? null;

  const pushToast = useCallback((toast: Omit<GameToast, 'id'>) => {
    toastIdRef.current += 1;
    const id = toastIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
  }, []);
  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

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

  // Flash producing hexes and trigger corsair sound whenever a new roll arrives
  const latestRollId = gameState?.lastRoll?.rollId ?? 0;
  const latestRollTotal = gameState?.lastRoll?.total ?? null;
  const latestProducingIds = gameState?.lastRoll?.producingHexIds;

  useEffect(() => {
    if (latestRollId <= lastSeenRollIdRef.current) {
      return;
    }
    lastSeenRollIdRef.current = latestRollId;
    if (latestRollTotal === 7) {
      playCorsairAlert();
    }
    const ids = latestProducingIds ?? [];
    setHighlightedHexIds(ids);
    setHighlightPulseKey((k) => k + 1);

    // Coins clink when the viewer's chips land in their hand
    if (gameState && viewerId) {
      let gained = 0;
      for (const hexId of ids) {
        const hex = gameState.board.hexesById[hexId];
        for (const vId of hex?.vertexIds ?? []) {
          const b = gameState.buildings[vId];
          if (b?.ownerId === viewerId) gained += b.type === 'city' ? 2 : 1;
        }
      }
      if (gained > 0) {
        window.setTimeout(() => playCoinGain(gained), 1450);
      }
    }

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (ids.length > 0) {
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedHexIds([]);
        highlightTimerRef.current = null;
      }, 2500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestProducingIds, latestRollId, latestRollTotal]);

  const currentPhase = gameState?.phase;
  useEffect(() => {
    if (currentPhase === 'GAME_OVER' && !victoryPlayedRef.current) {
      victoryPlayedRef.current = true;
      playVictoryFanfare();
    } else if (currentPhase !== 'GAME_OVER') {
      victoryPlayedRef.current = false;
    }
  }, [currentPhase]);

  // Corsair robbery: animate the stolen card between scoreboard chips
  const lastStealId = gameState?.lastSteal?.id ?? null;
  const lastSeenStealRef = useRef<number | null>(lastStealId);
  const [stealFx, setStealFx] = useState<GameState['lastSteal']>(null);
  useEffect(() => {
    if (lastStealId === null || lastStealId === lastSeenStealRef.current) return;
    lastSeenStealRef.current = lastStealId;
    const steal = gameState?.lastSteal ?? null;
    if (!steal) return;
    setStealFx(steal);
    if (steal.victimId === viewerId) {
      playResourceLoss();
    } else {
      playSteal();
    }
    const timer = window.setTimeout(() => setStealFx(null), 1300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastStealId]);

  // Captain abilities: shimmering toast in the captain's colour
  const lastAbilityId = gameState?.lastCaptainAbility?.id ?? null;
  const lastSeenAbilityRef = useRef<number | null>(lastAbilityId);
  useEffect(() => {
    if (lastAbilityId === null || lastAbilityId === lastSeenAbilityRef.current) return;
    lastSeenAbilityRef.current = lastAbilityId;
    const ability = gameState?.lastCaptainAbility;
    if (!ability) return;
    const captain = CAPTAINS[ability.captainId];
    const owner = gameState?.players.find((p) => p.id === ability.playerId);
    playCaptainAbility();
    pushToast({
      icon: 'spark',
      tone: 'ability',
      accent: captain.accentColor,
      title: `${captain.name} · ${owner?.name ?? ''}`,
      message: ability.message,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastAbilityId]);

  // Titles (Gran Ruta Comercial / Mayor Ejército) changing hands
  const routeOwnerId = gameState?.longestRoadOwnerId ?? null;
  const armyOwnerId = gameState?.largestArmyOwnerId ?? null;
  const titleOwnersRef = useRef({ route: routeOwnerId, army: armyOwnerId });
  useEffect(() => {
    const prev = titleOwnersRef.current;
    titleOwnersRef.current = { route: routeOwnerId, army: armyOwnerId };
    const announce = (ownerId: string | null, previous: string | null, title: string, detail: string) => {
      if (ownerId === previous) return;
      const owner = gameState?.players.find((p) => p.id === ownerId);
      if (owner) {
        playTitleGained();
        pushToast({ icon: 'trophy', tone: 'title', accent: owner.color, title: `${owner.name} conquista ${title}`, message: `${detail} · +2 PV` });
      } else if (previous) {
        const loser = gameState?.players.find((p) => p.id === previous);
        pushToast({ icon: 'trophy', tone: 'info', accent: '#a8a29e', title: `${title} queda vacante`, message: loser ? `${loser.name} pierde 2 PV` : undefined });
      }
    };
    announce(routeOwnerId, prev.route, 'la Gran Ruta Comercial', `${gameState?.longestRoadLength ?? 0} tramos`);
    announce(armyOwnerId, prev.army, 'el Mayor Ejército', `${gameState?.largestArmySize ?? 0} vigías`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeOwnerId, armyOwnerId]);

  // Ship bell when the turn passes to the viewer
  const activeTurnKey = gameState ? `${gameState.turnSequence}:${getActivePlayer(gameState).id}` : '';
  const viewerIsActive = Boolean(gameState && viewerId && getActivePlayer(gameState).id === viewerId);
  useEffect(() => {
    if (viewerIsActive && gameState?.phase === 'ROLL_DICE') {
      playTurnStart();
    }
    setPendingPlacement(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTurnKey]);

  // Server-side rejections surface as a soft error toast
  useEffect(() => {
    if (!mp.error || !mp.gameState) return;
    playError();
    pushToast({ icon: 'compass', tone: 'error', accent: '#f87171', title: 'Acción no válida', message: mp.error });
    mp.clearError();
  }, [mp, pushToast]);

  // Bots owing a discard after a 7 shed their cards automatically
  useEffect(() => {
    if (isOnline || !localGameState) return;
    const bot = getNextPendingBotDiscarder(localGameState);
    if (!bot) return;
    const timer = window.setTimeout(() => {
      setLocalGameState((prev) => {
        if (!prev) return prev;
        const next = getNextPendingBotDiscarder(prev);
        return next ? respondBotDiscard(prev, next.id) : prev;
      });
    }, 420);
    return () => window.clearTimeout(timer);
  }, [isOnline, localGameState]);

  // Haptic pulse when receiving a new trade offer
  const activeOfferId = gameState?.activeTradeOffer?.id ?? null;
  useEffect(() => {
    if (activeOfferId && activeOfferId !== lastSeenTradeIdRef.current) {
      lastSeenTradeIdRef.current = activeOfferId;
      triggerHaptic([16, 22, 16]);
    } else if (!activeOfferId) {
      lastSeenTradeIdRef.current = null;
    }
  }, [activeOfferId]);

  // Bot automated evaluation of active player trade offers in Local Vs-Bots mode
  const activeTradeOfferObj = localGameState?.activeTradeOffer ?? null;
  useEffect(() => {
    if (isOnline || !localGameState || !activeTradeOfferObj) {
      return;
    }
    const pendingBot = getNextPendingBotTradeResponder(localGameState);
    if (!pendingBot) {
      return;
    }
    const timer = window.setTimeout(() => {
      setLocalGameState((prev) => {
        if (!prev || !prev.activeTradeOffer) return prev;
        const bot = getNextPendingBotTradeResponder(prev);
        if (!bot) return prev;
        const next = respondBotToTradeOffer(prev, bot.id);
        if (next.activeTradeOffer === null && next.logs[0]?.message.includes('Aceptó')) {
          playTradeConfirm();
        } else {
          playCardFlip();
        }
        return next;
      });
    }, 480);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeTradeOfferObj, isOnline, localGameState]);

  // Automated AI Bot turn execution in Local Vs-Bots mode (pauses while trade offer open)
  useEffect(() => {
    if (
      isOnline ||
      !localGameState ||
      localGameState.phase === 'GAME_OVER' ||
      localGameState.activeTradeOffer !== null
    ) {
      return;
    }
    const active = getActivePlayer(localGameState);
    if (!active.isBot) {
      return;
    }
    const timer = window.setTimeout(() => {
      setLocalGameState((prev) => {
        if (!prev || prev.phase === 'GAME_OVER' || prev.activeTradeOffer !== null) {
          return prev;
        }
        if (!getActivePlayer(prev).isBot) return prev;
        return stepBot(prev);
      });
    }, 360);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOnline, localGameState]);

  const startLocalGame = (configs: readonly PlayerConfig[]) => {
    clearTimers();
    lastSeenRollIdRef.current = 0;
    lastSeenTradeIdRef.current = null;
    setIsRollingDice(false);
    setHighlightedHexIds([]);
    setBuildMode(null);
    setElevatedCard(null);
    setIsTradeOpen(false);
    setCounterPrefill(null);
    setIsLogOpen(false);
    setIsCardsOpen(false);
    setIsCaptainInfoOpen(false);
    setLocalGameState(createGameState(generateBoard(), configs));
  };

  const handleRegenerateMap = () => {
    if (!localGameState || isOnline) {
      return;
    }
    const configs: PlayerConfig[] = localGameState.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isBot: p.isBot,
      captainId: p.captainId,
    }));
    startLocalGame(configs);
  };

  const applyLocalAction = (
    prev: GameState,
    action: MultiplayerGameAction,
    actingId: string,
  ): GameState => {
    switch (action.type) {
      case 'place_setup_settlement':
        return placeSetupSettlement(prev, action.vertexId);
      case 'place_setup_road':
        return placeSetupRoad(prev, action.edgeId);
      case 'roll_dice':
        return rollDice(prev);
      case 'move_robber':
        return moveRobber(
          prev,
          action.hexId,
          action.victimId,
          undefined,
          action.chosenResource,
        );
      case 'steal_from_victim':
        return stealFromVictim(
          prev,
          action.victimId,
          undefined,
          action.chosenResource,
        );
      case 'build_road':
        return buildRoad(prev, action.edgeId, action.waivedResource);
      case 'build_settlement':
        return buildSettlement(prev, action.vertexId);
      case 'build_city':
        return buildCity(prev, action.vertexId);
      case 'buy_maneuver':
        return buyManeuverCard(prev);
      case 'play_maneuver':
        return playManeuverCard(prev, action.cardId, {
          resources: action.resources,
          resource: action.resource,
        });
      case 'trade_bank':
        return tradeWithBank(prev, action.giveResource, action.receiveResource);
      case 'redeem_tide':
        return redeemTideTokens(prev, action.receiveResource);
      case 'discard_resources':
        return discardResources(prev, actingId, action.discard);
      case TRADE_ACTION_TYPES.PROPOSE:
        return proposePlayerTrade(
          prev,
          actingId,
          action.offering,
          action.requesting,
          action.toPlayerId,
        );
      case TRADE_ACTION_TYPES.ACCEPT:
        return acceptPlayerTrade(prev, actingId);
      case TRADE_ACTION_TYPES.REJECT:
        return rejectPlayerTrade(prev, actingId);
      case TRADE_ACTION_TYPES.COUNTER:
        return counterPlayerTrade(
          prev,
          actingId,
          action.offering,
          action.requesting,
        );
      case 'end_turn':
        return endTurn(prev);
    }
  };

  const dispatchGameAction = (
    action: MultiplayerGameAction,
    actorPlayerId?: string,
  ) => {
    setPendingPlacement(null);

    if (isOnline) {
      playActionSound(action);
      mp.sendAction(action);
      return;
    }
    if (!localGameState) return;

    // Validate locally first so an illegal move never crashes the render loop.
    let next: GameState;
    try {
      next = applyLocalAction(
        localGameState,
        action,
        actorPlayerId ?? getActivePlayer(localGameState).id,
      );
    } catch (err) {
      playError();
      pushToast({
        icon: 'compass',
        tone: 'error',
        accent: '#f87171',
        title: 'Acción no válida',
        message: err instanceof Error ? err.message : undefined,
      });
      return;
    }
    playActionSound(action);
    setLocalGameState(next);
  };

  const handleRollDice = () => {
    if (!gameState || gameState.phase !== 'ROLL_DICE' || isRollingDice) {
      return;
    }
    if (isOnline && getActivePlayer(gameState).id !== mp.playerId) {
      return;
    }
    setIsRollingDice(true);
    setBuildMode(null);
    playDiceRoll();

    rollTimerRef.current = window.setTimeout(() => {
      rollTimerRef.current = null;
      setIsRollingDice(false);
      dispatchGameAction({ type: 'roll_dice' });
    }, 450);
  };

  const handleEndTurn = () => {
    if (!gameState || gameState.phase !== 'MAIN_ACTION') {
      return;
    }
    setBuildMode(null);
    setElevatedCard(null);
    setIsTradeOpen(false);
    setCounterPrefill(null);
    setHighlightedHexIds([]);
    dispatchGameAction({ type: 'end_turn' });
  };

  const activePlayer = gameState ? getActivePlayer(gameState) : null;
  const isMyTurn = Boolean(
    gameState &&
      activePlayer &&
      (!isOnline ? !activePlayer.isBot : activePlayer.id === mp.playerId),
  );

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
        ownerId: b.ownerId,
      };
    }

    if (!isMyTurn) {
      return {
        boardRoads: roadColors,
        boardSettlements: buildingVisuals,
        effectiveBuildMode: null as BuildMode,
        legalVertexIds: [] as string[],
        legalEdgeIds: [] as string[],
        legalHexIds: undefined as string[] | undefined,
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
      if (gameState.freeRoadsRemaining > 0) {
        mode = 'road';
        legalEdges = getLegalRoadEdges(gameState);
      } else {
        mode = buildMode;
        if (buildMode === 'road') {
          legalEdges = getLegalRoadEdges(gameState);
        } else if (buildMode === 'settlement') {
          legalVertices = getLegalSettlementVertices(gameState);
        } else if (buildMode === 'city') {
          legalVertices = getLegalCityVertices(gameState);
        }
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
  }, [buildMode, gameState, isMyTurn]);

  if (!gameState || !activePlayer) {
    return <StartScreen mp={mp} onStartLocal={startLocalGame} />;
  }

  const hudPlayer = viewer ?? activePlayer;
  const hudCaptain = getCaptainDef(hudPlayer.captainId);
  const effectiveCityCost = getEffectiveCityCost(hudPlayer);
  const cartographerOptions = getCartographerWaivedOptions(hudPlayer);

  const diceRollView: DiceRollResult | null = gameState.lastRoll
    ? {
        die1: gameState.lastRoll.die1,
        die2: gameState.lastRoll.die2,
        total: gameState.lastRoll.total,
        rollId: gameState.lastRoll.rollId,
      }
    : null;

  const legalRoadEdgesCount = isMyTurn ? getLegalRoadEdges(gameState).length : 0;
  const legalSettlementVerticesCount = isMyTurn
    ? getLegalSettlementVertices(gameState).length
    : 0;
  const legalCityVerticesCount = isMyTurn ? getLegalCityVertices(gameState).length : 0;
  const canOpenTradeModal =
    isMyTurn &&
    gameState.phase === 'MAIN_ACTION' &&
    gameState.activeTradeOffer === null;

  const isSetupPhase =
    gameState.phase === 'SETUP_ROUND_1' || gameState.phase === 'SETUP_ROUND_2';

  const commitPlacement = (placement: GhostPiece) => {
    if (placement.piece === 'road') {
      if (isSetupPhase) {
        dispatchGameAction({ type: 'place_setup_road', edgeId: placement.id });
      } else {
        const waived =
          gameState.freeRoadsRemaining === 0 && cartographerOptions.length > 0
            ? cartographerOptions.includes(cartographerWaive)
              ? cartographerWaive
              : cartographerOptions[0]
            : undefined;
        dispatchGameAction({ type: 'build_road', edgeId: placement.id, waivedResource: waived });
      }
    } else if (placement.piece === 'settlement') {
      dispatchGameAction(
        isSetupPhase
          ? { type: 'place_setup_settlement', vertexId: placement.id }
          : { type: 'build_settlement', vertexId: placement.id },
      );
    } else {
      dispatchGameAction({ type: 'build_city', vertexId: placement.id });
    }
    if (!isSetupPhase) {
      setBuildMode(null);
    }
  };

  /**
   * Touch screens always preview a ghost piece and wait for confirmation (a second
   * tap on the same spot also confirms). Mouse users place directly once a build
   * mode is armed; a direct click without a mode also asks for confirmation.
   */
  const requestPlacement = (placement: GhostPiece, forceConfirm = false) => {
    if (isCoarsePointer() || forceConfirm) {
      if (
        pendingPlacement &&
        pendingPlacement.kind === placement.kind &&
        pendingPlacement.id === placement.id
      ) {
        commitPlacement(placement);
        return;
      }
      playUiTap();
      setPendingPlacement(placement);
      return;
    }
    commitPlacement(placement);
  };

  const handleBoardSelect = (selection: BoardSelection | null) => {
    setElevatedCard(null);
    if (!isMyTurn) {
      return;
    }
    if (!selection) {
      setPendingPlacement(null);
      if (gameState.phase === 'MAIN_ACTION' && gameState.freeRoadsRemaining === 0) {
        setBuildMode(null);
      }
      return;
    }

    const ghostFor = (piece: Exclude<BuildMode, null>): GhostPiece => ({
      kind: selection.kind === 'edge' ? 'edge' : 'vertex',
      id: selection.id,
      piece,
      color: hudPlayer.color,
    });

    if (isSetupPhase) {
      if (
        gameState.setupStep === 'SETTLEMENT' &&
        selection.kind === 'vertex' &&
        legalVertexIds.includes(selection.id)
      ) {
        requestPlacement(ghostFor('settlement'));
      } else if (
        gameState.setupStep === 'ROAD' &&
        selection.kind === 'edge' &&
        legalEdgeIds.includes(selection.id)
      ) {
        requestPlacement(ghostFor('road'));
      }
      return;
    }

    if (
      gameState.phase === 'MOVE_ROBBER' &&
      gameState.pendingStealVictimIds.length === 0 &&
      selection.kind === 'hex' &&
      legalHexIds?.includes(selection.id)
    ) {
      dispatchGameAction({ type: 'move_robber', hexId: selection.id });
      return;
    }

    if (gameState.phase !== 'MAIN_ACTION') {
      return;
    }

    const modeNow = gameState.freeRoadsRemaining > 0 ? 'road' : buildMode;
    if (modeNow) {
      if (modeNow === 'road' && selection.kind === 'edge' && legalEdgeIds.includes(selection.id)) {
        requestPlacement(ghostFor('road'));
      } else if (
        modeNow !== 'road' &&
        selection.kind === 'vertex' &&
        legalVertexIds.includes(selection.id)
      ) {
        requestPlacement(ghostFor(modeNow));
      } else {
        setPendingPlacement(null);
      }
      return;
    }

    // No mode armed: infer the piece from what was tapped and ask to confirm.
    if (selection.kind === 'vertex') {
      if (getLegalCityVertices(gameState).includes(selection.id)) {
        setBuildMode('city');
        requestPlacement(ghostFor('city'), true);
      } else if (getLegalSettlementVertices(gameState).includes(selection.id)) {
        setBuildMode('settlement');
        requestPlacement(ghostFor('settlement'), true);
      }
    } else if (selection.kind === 'edge' && getLegalRoadEdges(gameState).includes(selection.id)) {
      setBuildMode('road');
      requestPlacement(ghostFor('road'), true);
    }
  };

  const phaseLabel =
    gameState.phase === 'SETUP_ROUND_1'
      ? 'Inicio 1/2'
      : gameState.phase === 'SETUP_ROUND_2'
        ? 'Inicio 2/2'
        : `Turno ${gameState.turnNumber}`;

  const pendingDiscards = getPendingDiscards(gameState);
  const discardNames = gameState.players
    .filter((p) => pendingDiscards[p.id] !== undefined)
    .map((p) => p.name.replace(' (IA)', ''));
  const viewerOwes = pendingDiscards[hudPlayer.id];
  const coarse = isCoarsePointer();

  const phaseInfo: PhaseInfo = (() => {
    if (gameState.phase === 'GAME_OVER') {
      return { step: 'Fin de la travesía', title: 'Partida finalizada', icon: 'trophy', tone: 'waiting' };
    }
    if (gameState.phase === 'MOVE_ROBBER' && discardNames.length > 0) {
      return viewerOwes !== undefined
        ? { step: 'Evento de 7', title: `Descarta ${viewerOwes} cartas`, hint: 'La mitad de tu mano, redondeando hacia abajo', icon: 'discard', tone: 'alert' }
        : { step: 'Evento de 7', title: 'Esperando descartes', hint: discardNames.join(', '), icon: 'hourglass', tone: 'waiting' };
    }
    if (!isMyTurn) {
      return {
        step: phaseLabel,
        title: `Turno de ${activePlayer.name.replace(' (IA)', '')}`,
        hint: activePlayer.isBot ? 'La IA está pensando…' : undefined,
        icon: 'hourglass',
        tone: 'waiting',
      };
    }
    if (isSetupPhase) {
      return gameState.setupStep === 'SETTLEMENT'
        ? { step: `Despliegue inicial · ${phaseLabel}`, title: 'Funda un puerto', hint: 'Toca un vértice iluminado', icon: 'port', tone: 'mine' }
        : { step: `Despliegue inicial · ${phaseLabel}`, title: 'Traza una ruta', hint: 'Junto al puerto que acabas de fundar', icon: 'road', tone: 'mine' };
    }
    if (gameState.phase === 'ROLL_DICE') {
      return {
        step: phaseLabel,
        title: 'Tira los dados',
        hint: getPlayableManeuverCards(gameState).some((c) => c.type === 'knight')
          ? 'Puedes jugar un Vigía antes de tirar'
          : undefined,
        icon: 'dice',
        tone: 'mine',
      };
    }
    if (gameState.phase === 'MOVE_ROBBER') {
      return gameState.pendingStealVictimIds.length > 0
        ? { step: 'Corsario', title: 'Elige a quién robar', icon: 'corsair', tone: 'alert' }
        : { step: 'Corsario', title: 'Mueve el ladrón', hint: 'Toca un hexágono marcado: bloquea su producción', icon: 'corsair', tone: 'alert' };
    }
    if (gameState.freeRoadsRemaining > 0) {
      return { step: 'Construcción de Rutas', title: `Coloca ${gameState.freeRoadsRemaining} ruta(s) gratis`, icon: 'road', tone: 'mine' };
    }
    if (buildMode) {
      return {
        step: 'Construcción',
        title: `${PIECE_LABELS[buildMode]}: elige ubicación`,
        hint: coarse ? 'Toca un punto iluminado y confirma' : 'Haz clic en un punto iluminado',
        icon: buildMode === 'road' ? 'road' : buildMode === 'city' ? 'citadel' : 'port',
        tone: 'mine',
      };
    }
    if (highlightedHexIds.length > 0 && gameState.lastRoll) {
      return {
        step: phaseLabel,
        title: `¡Salió ${gameState.lastRoll.total}!`,
        hint: `${highlightedHexIds.length} ${highlightedHexIds.length === 1 ? 'enclave produce' : 'enclaves producen'}`,
        icon: 'dice',
        tone: 'mine',
      };
    }
    return {
      step: phaseLabel,
      title: 'Tu turno: construye o comercia',
      hint: 'Toca un vértice o arista libre para construir',
      icon: 'anchor',
      tone: 'mine',
    };
  })();

  const discardingPlayer = isOnline
    ? viewerOwes !== undefined
      ? hudPlayer
      : null
    : (gameState.players.find((p) => !p.isBot && pendingDiscards[p.id] !== undefined) ?? null);

  const routeLengths = getLongestRoadLengths(gameState);
  const viewerPieces = getPlayerPieceCounts(gameState, hudPlayer.id);
  const remainingByAction: Readonly<Record<Exclude<BuildMode, null>, number>> = {
    road: viewerPieces.roadsLeft,
    settlement: viewerPieces.settlementsLeft,
    city: viewerPieces.citiesLeft,
  };
  const quickTrades =
    isMyTurn && gameState.phase === 'MAIN_ACTION' && gameState.activeTradeOffer === null
      ? getQuickTrades(gameState, hudPlayer, 2)
      : [];

  // Soft 3D tilt of the hovered/touched card in the fan (no React re-render).
  const handleFanPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const card = (event.target as HTMLElement).closest<HTMLElement>('.game-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    card.style.setProperty('--tilt-x', `${(-py * 14).toFixed(2)}deg`);
    card.style.setProperty('--tilt-y', `${(px * 16).toFixed(2)}deg`);
  };
  const resetFanTilt = (event: React.PointerEvent<HTMLDivElement>) => {
    for (const card of Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.game-card'))) {
      card.style.removeProperty('--tilt-x');
      card.style.removeProperty('--tilt-y');
    }
  };

  const isBuildDisabled = (id: Exclude<BuildMode, null>) => {
    if (!isMyTurn || gameState.phase !== 'MAIN_ACTION' || gameState.freeRoadsRemaining > 0) {
      return true;
    }
    if (id === 'road') return legalRoadEdgesCount === 0;
    if (id === 'settlement') return legalSettlementVerticesCount === 0;
    return legalCityVerticesCount === 0;
  };

  const tradeRatios = getPlayerTradeRatios(gameState, hudPlayer.id);
  const canTradeWithBankOrTide =
    getTradeableBankResources(hudPlayer.resources, tradeRatios).length > 0 ||
    hudPlayer.tideTokens >= TIDE_TRADE_COST;

  return (
    <div className="game-shell">
      {/* Compact Top Bar */}
      <header className="top-bar">
        <div className="top-player-group">
          <div
            className="player-pill"
            aria-label={`Navegante activo: ${activePlayer.name}`}
          >
            <span
              className="player-dot"
              style={{ backgroundColor: activePlayer.color }}
              aria-hidden="true"
            />
            <div className="player-meta">
              <span className="player-turn-tag">
                {phaseLabel}
                {isOnline && mp.room ? ` · ${mp.room.code}` : ''}
              </span>
              <strong className="player-name">{activePlayer.name}</strong>
            </div>
          </div>

          <button
            type="button"
            className="captain-hud-pill"
            style={{ borderColor: hudCaptain.accentColor }}
            onClick={() => setIsCaptainInfoOpen((prev) => !prev)}
            title={`${hudCaptain.name}: ${hudCaptain.description}`}
          >
            <strong style={{ color: hudCaptain.accentColor }}>
              {hudCaptain.name.replace(/^(La|El) /, '')}
            </strong>
            <span className="captain-hud-badge">{hudCaptain.shortBadge}</span>
          </button>
        </div>

        <div className="top-badges-group">
          <div
            className="vp-pill"
            aria-label={`${hudPlayer.victoryPoints} de ${gameState.victoryTarget} puntos de victoria`}
          >
            <span className="vp-value">{hudPlayer.victoryPoints}</span>
            <span className="vp-sep">/</span>
            <span className="vp-target">{gameState.victoryTarget} PV</span>
          </div>

          <div
            className={`tide-pill ${
              hudPlayer.tideTokens >= TIDE_TRADE_COST ? 'is-ready' : ''
            }`}
            title={`Fichas de Marea: ${hudPlayer.tideTokens} (canje 3:1)`}
          >
            <span>Marea</span>
            <strong>{hudPlayer.tideTokens}</strong>
          </div>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={`top-btn ${isMuted ? '' : 'is-active'}`}
            onClick={() => setIsMuted(toggleSoundMuted())}
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
            title={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {isMuted ? (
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
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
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
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>

          <button
            type="button"
            className={`top-btn ${isCardsOpen ? 'is-active' : ''}`}
            onClick={() => {
              setIsLogOpen(false);
              setIsCardsOpen((prev) => !prev);
            }}
            aria-expanded={isCardsOpen}
            aria-label="Cartas de costes y maniobras"
            title="Cartas y Maniobras"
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
              <rect x="6" y="4" width="12" height="16" rx="2" />
              <path d="M9 8h6" />
              <path d="M9 12h6" />
            </svg>
            <span className="top-btn-label">Cartas</span>
          </button>

          <button
            type="button"
            className={`top-btn ${isLogOpen ? 'is-active' : ''}`}
            onClick={() => {
              setIsCardsOpen(false);
              setIsLogOpen((prev) => !prev);
            }}
            aria-expanded={isLogOpen}
            aria-label="Historial de turnos"
            title="Bitácora de turnos"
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
            <span className="top-btn-label">Bitácora</span>
          </button>

          <button
            type="button"
            className="top-btn top-btn-map"
            onClick={() => {
              if (isOnline) {
                mp.leaveRoom();
              } else {
                handleRegenerateMap();
              }
            }}
            aria-label={isOnline ? 'Salir de la sala' : 'Regenerar mapa'}
            title={isOnline ? 'Salir' : 'Nuevo mapa'}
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
            <span className="top-btn-label">{isOnline ? 'Salir' : 'Mapa'}</span>
          </button>
        </div>
      </header>

      <ScoreBoard state={gameState} viewerId={hudPlayer.id} routeLengths={routeLengths} />

      {/* Central ~70% Board Stage */}
      <main className="board-stage" aria-label="Tablero del archipiélago">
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
          viewerPlayerId={hudPlayer.id}
          ghost={pendingPlacement}
          ghostColor={isMyTurn ? hudPlayer.color : undefined}
          onSelectElement={handleBoardSelect}
        />

        <div className="board-overlay-top">
          <DiceRoller
            roll={diceRollView}
            isRolling={isRollingDice}
            canRoll={isMyTurn && gameState.phase === 'ROLL_DICE' && !isRollingDice}
            onRoll={handleRollDice}
          />

          <div className="overlay-pills-col">
            <PhaseBar info={phaseInfo}>
              {isMyTurn &&
                gameState.phase === 'MAIN_ACTION' &&
                buildMode === 'road' &&
                cartographerOptions.length === 2 &&
                gameState.freeRoadsRemaining === 0 && (
                  <span className="cartographer-choice">
                    <button
                      type="button"
                      className={`kind-pill ${cartographerWaive === 'wood' ? 'is-active' : ''}`}
                      onClick={() => setCartographerWaive('wood')}
                    >
                      Ahorrar Teca
                    </button>
                    <button
                      type="button"
                      className={`kind-pill ${cartographerWaive === 'brick' ? 'is-active' : ''}`}
                      onClick={() => setCartographerWaive('brick')}
                    >
                      Ahorrar Piedra
                    </button>
                  </span>
                )}
              {isMyTurn &&
                gameState.phase === 'MAIN_ACTION' &&
                buildMode &&
                gameState.freeRoadsRemaining === 0 && (
                  <button
                    type="button"
                    className="pill-cancel-btn"
                    onClick={() => {
                      setBuildMode(null);
                      setPendingPlacement(null);
                    }}
                  >
                    Cancelar
                  </button>
                )}
            </PhaseBar>
          </div>
        </div>

        {/* Ghost-piece confirmation (touch) */}
        {pendingPlacement && isMyTurn && (
          <div className="placement-confirm" role="group" aria-label="Confirmar construcción">
            <span className="placement-confirm-label">
              <GameIcon
                name={pendingPlacement.piece === 'road' ? 'road' : pendingPlacement.piece === 'city' ? 'citadel' : 'port'}
                size={16}
              />
              ¿{PIECE_LABELS[pendingPlacement.piece]} aquí?
            </span>
            <button
              type="button"
              className="placement-confirm-btn"
              onClick={() => commitPlacement(pendingPlacement)}
            >
              Confirmar
            </button>
            <button
              type="button"
              className="placement-cancel-btn"
              onClick={() => setPendingPlacement(null)}
              aria-label="Cancelar colocación"
            >
              ✕
            </button>
          </div>
        )}

        {!isLogOpen && (
          <LogTicker
            logs={gameState.logs}
            onOpen={() => {
              setIsCardsOpen(false);
              setIsLogOpen(true);
            }}
          />
        )}

        {/* Captain Passive Popover Card */}
        {isCaptainInfoOpen && (
          <div
            className="captain-popover"
            style={{ borderColor: hudCaptain.accentColor }}
            onClick={() => setIsCaptainInfoOpen(false)}
          >
            <div className="captain-popover-head">
              <strong style={{ color: hudCaptain.accentColor }}>
                {hudCaptain.name} · {hudCaptain.title}
              </strong>
              <span>{hudPlayer.name}</span>
            </div>
            <p>{hudCaptain.description}</p>
            {(hudPlayer.captainId === 'cartographer' &&
              hudPlayer.captainRoadDiscountUsed) ||
            (hudPlayer.captainId === 'forger' &&
              hudPlayer.captainCityDiscountUsed) ? (
              <small className="captain-used-tag">Habilidad ya utilizada en esta partida</small>
            ) : (
              <small className="captain-ready-tag">Habilidad pasiva disponible</small>
            )}
          </div>
        )}

        {/* Incoming Player-to-Player Trade Floating Card */}
        {gameState.activeTradeOffer && (
          <IncomingTradeCard
            state={gameState}
            offer={gameState.activeTradeOffer}
            isOnline={isOnline}
            onlineViewerId={mp.playerId}
            onAccept={(responderId) =>
              dispatchGameAction({ type: TRADE_ACTION_TYPES.ACCEPT }, responderId)
            }
            onReject={(responderId) =>
              dispatchGameAction({ type: TRADE_ACTION_TYPES.REJECT }, responderId)
            }
            onStartCounter={(offer: TradeOffer, responderId: string) => {
              setCounterPrefill({
                responderId,
                toPlayerId: offer.fromPlayerId,
                offering: offer.requesting,
                requesting: offer.offering,
              });
              setIsTradeOpen(true);
            }}
          />
        )}

        {/* Turn Log Drawer */}
        {isLogOpen && (
          <section className="turn-log-drawer" aria-label="Bitácora de travesía">
            <div className="turn-log-header">
              <h2>Bitácora de turnos</h2>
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
                <LogRow key={entry.id} entry={entry} />
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Bottom Player HUD with Fanned Physical Cards */}
      <footer className="player-hud" aria-label="Panel del navegante">
        <div className="hud-inner">
          <div
            className="card-fan"
            role="region"
            aria-label="Mano de cartas físicas"
            onPointerMove={handleFanPointerMove}
            onPointerLeave={resetFanTilt}
          >
            {RESOURCE_ORDER.map((res, idx) => {
              const fan = FAN_LAYOUT[idx];
              const isSelected = elevatedCard === res;
              return (
                <GameCard
                  key={res}
                  variant="resource"
                  resource={res}
                  count={hudPlayer.resources[res]}
                  size="fan"
                  isActive={isSelected}
                  className={`hud-card-${res}`}
                  style={
                    {
                      '--fan-rotate': `${fan.rotateDeg}deg`,
                      '--fan-y': `${fan.offsetY}px`,
                    } as React.CSSProperties
                  }
                  onClick={() => {
                    playCardFlip();
                    setElevatedCard((prev) => (prev === res ? null : res));
                  }}
                />
              );
            })}
          </div>

          <div className="quick-actions" role="group" aria-label="Acciones rápidas">
            {BUILD_ACTIONS.map((action) => {
              const disabled = isBuildDisabled(action.id);
              const isSelected = buildMode === action.id;
              const displayedCost =
                action.id === 'city' ? effectiveCityCost : action.cost;

              return (
                <button
                  key={action.id}
                  type="button"
                  className={`action-btn ${isSelected ? 'is-selected' : ''} ${
                    disabled ? 'is-disabled' : ''
                  }`}
                  disabled={disabled}
                  onClick={() => {
                    playUiTap();
                    setPendingPlacement(null);
                    setBuildMode((prev) => (prev === action.id ? null : action.id));
                  }}
                  title={action.label}
                >
                  <span className="action-title">
                    {action.shortLabel}
                    <span
                      className={`action-stock ${remainingByAction[action.id] === 0 ? 'is-empty' : ''}`}
                      title={`${remainingByAction[action.id]} en reserva`}
                    >
                      ×{remainingByAction[action.id]}
                    </span>
                  </span>
                  <span className="action-cost">
                    {(Object.keys(displayedCost) as ResourceType[]).map((res) => {
                      const amount = displayedCost[res] ?? 0;
                      const enough = hudPlayer.resources[res] >= amount;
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
              className={`action-btn ${!canOpenTradeModal ? 'is-disabled' : ''}`}
              disabled={!canOpenTradeModal}
              onClick={() => {
                setBuildMode(null);
                setCounterPrefill(null);
                setIsTradeOpen(true);
              }}
              title="Comercio entre jugadores, puertos y Fichas de Marea"
            >
              <span className="action-title">Comercio</span>
              <span className="action-cost">
                <span
                  className={`cost-chip ${
                    canOpenTradeModal &&
                    (getTotalResourceCards(hudPlayer.resources) > 0 ||
                      canTradeWithBankOrTide)
                      ? 'is-met'
                      : 'is-missing'
                  }`}
                >
                  2 toques
                </span>
              </span>
            </button>
          </div>

          {quickTrades.length > 0 && (
            <div className="quick-trades" role="group" aria-label="Cambios rápidos con puertos y banca">
              {quickTrades.map((qt) => (
                <button
                  key={`${qt.give}>${qt.receive}`}
                  type="button"
                  className="quick-trade-btn"
                  onClick={() =>
                    dispatchGameAction({
                      type: 'trade_bank',
                      giveResource: qt.give,
                      receiveResource: qt.receive,
                    })
                  }
                  title={`Cambio ${qt.ratio}:1 para completar ${qt.goalLabel}`}
                >
                  <GameIcon name="trade" size={13} />
                  <span>{qt.ratio}</span>
                  <ResourceIcon resource={qt.give} size={13} />
                  <span className="quick-trade-arrow">→</span>
                  <span>1</span>
                  <ResourceIcon resource={qt.receive} size={13} />
                  <small>{qt.goalLabel}</small>
                </button>
              ))}
            </div>
          )}

          <div className="primary-cta-wrap">
            {!isMyTurn ? (
              <button
                type="button"
                className="primary-cta-btn cta-waiting"
                disabled
              >
                {activePlayer.isBot
                  ? `${activePlayer.name} pensando...`
                  : `Turno de ${activePlayer.name}`}
              </button>
            ) : gameState.phase === 'ROLL_DICE' || isRollingDice ? (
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
                  ? discardNames.length > 0
                    ? 'Esperando descartes'
                    : 'Mueve el Corsario'
                  : gameState.phase === 'GAME_OVER'
                    ? 'Partida finalizada'
                    : gameState.setupStep === 'SETTLEMENT'
                      ? 'Funda puerto inicial'
                      : 'Traza ruta inicial'}
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Modals */}
      {isCardsOpen && (
        <CardAndManeuverModal
          state={gameState}
          viewerPlayer={hudPlayer}
          isMyTurn={isMyTurn}
          onBuyManeuver={() => dispatchGameAction({ type: 'buy_maneuver' })}
          onPlayManeuver={(card, options) =>
            dispatchGameAction({
              type: 'play_maneuver',
              cardId: card.id,
              resources: options?.resources,
              resource: options?.resource,
            })
          }
          onClose={() => setIsCardsOpen(false)}
        />
      )}

      {isTradeOpen &&
        gameState.phase === 'MAIN_ACTION' &&
        (counterPrefill || isMyTurn) && (
          <TradeModal
            state={gameState}
            player={
              counterPrefill
                ? (gameState.players.find((p) => p.id === counterPrefill.responderId) ??
                  hudPlayer)
                : hudPlayer
            }
            counterPrefill={counterPrefill}
            onClose={() => {
              setIsTradeOpen(false);
              setCounterPrefill(null);
            }}
            onProposePlayerTrade={(toPlayerId, offering, requesting) => {
              dispatchGameAction({
                type: TRADE_ACTION_TYPES.PROPOSE,
                toPlayerId,
                offering,
                requesting,
              });
              setIsTradeOpen(false);
            }}
            onSubmitCounterTrade={(responderId, offering, requesting) => {
              dispatchGameAction(
                {
                  type: TRADE_ACTION_TYPES.COUNTER,
                  offering,
                  requesting,
                },
                responderId,
              );
              setIsTradeOpen(false);
              setCounterPrefill(null);
            }}
            onTradeBank={(give, receive) => {
              dispatchGameAction({
                type: 'trade_bank',
                giveResource: give,
                receiveResource: receive,
              });
              setIsTradeOpen(false);
            }}
            onRedeemTide={(receive) => {
              dispatchGameAction({
                type: 'redeem_tide',
                receiveResource: receive,
              });
              setIsTradeOpen(false);
            }}
          />
        )}

      {isMyTurn &&
        gameState.phase === 'MOVE_ROBBER' &&
        gameState.pendingStealVictimIds.length > 0 && (
          <RobberStealModal
            state={gameState}
            activePlayer={activePlayer}
            onSelectVictim={(victimId, chosenResource) =>
              dispatchGameAction({
                type: 'steal_from_victim',
                victimId,
                chosenResource,
              })
            }
          />
        )}

      {discardingPlayer && gameState.phase === 'MOVE_ROBBER' && (
        <DiscardModal
          key={`${discardingPlayer.id}:${gameState.lastRoll?.rollId ?? 0}`}
          state={gameState}
          player={discardingPlayer}
          owed={pendingDiscards[discardingPlayer.id]}
          onConfirm={(discard) =>
            dispatchGameAction(
              { type: 'discard_resources', discard },
              discardingPlayer.id,
            )
          }
        />
      )}

      {stealFx && (
        <StealFx
          stealId={stealFx.id}
          thiefId={stealFx.thiefId}
          victimId={stealFx.victimId}
          resource={stealFx.resource}
        />
      )}

      <EventToasts toasts={toasts} onDismiss={dismissToast} />

      {gameState.phase === 'GAME_OVER' && (
        <VictoryModal
          state={gameState}
          isOnline={isOnline}
          onPlayAgainSamePlayers={handleRegenerateMap}
          onChangePlayers={() => {
            clearTimers();
            if (isOnline) {
              mp.leaveRoom();
            } else {
              setLocalGameState(null);
            }
          }}
        />
      )}
    </div>
  );
}

export default App;
