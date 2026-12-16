import { useState } from 'react';
import {
  getPlayerPieceCounts,
  getTotalResourceCards,
  getVictoryPointBreakdown,
  LARGEST_ARMY_MIN_KNIGHTS,
  LONGEST_ROAD_MIN_LENGTH,
  MAX_CITIES_PER_PLAYER,
  MAX_ROADS_PER_PLAYER,
  MAX_SETTLEMENTS_PER_PLAYER,
} from '../../core/gameEngine.ts';
import type { GameState, PlayerState } from '../../core/types.ts';
import { getCaptainDef } from '../../core/captains.ts';
import { GameIcon } from './GameIcons.tsx';

/**
 * Compact strip with every navigator: public VP, hand size, route length and
 * knights, plus who holds Gran Ruta Comercial / Mayor Ejército. Tapping a chip
 * opens a transparent VP breakdown.
 */
export function ScoreBoard({
  state,
  viewerId,
  routeLengths,
}: {
  readonly state: GameState;
  readonly viewerId: string;
  readonly routeLengths: Readonly<Record<string, number>>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const activeId = state.players[state.activePlayerIndex]?.id;
  const openPlayer = state.players.find((p) => p.id === openId) ?? null;

  return (
    <div className="scoreboard-wrap">
      <div className={`scoreboard ${state.players.length > 4 ? 'is-fleet' : ''}`} role="list" aria-label="Marcador de navegantes">
        {state.players.map((player) => {
          const isActive = player.id === activeId;
          const cards = player.publicResourceCount ?? getTotalResourceCards(player.resources);
          const hasRoute = state.longestRoadOwnerId === player.id;
          const hasArmy = state.largestArmyOwnerId === player.id;
          const discardOwed = state.pendingDiscards?.[player.id];
          return (
            <button
              key={player.id}
              type="button"
              role="listitem"
              data-player-chip={player.id}
              className={`score-chip ${isActive ? 'is-active' : ''} ${
                player.id === viewerId ? 'is-viewer' : ''
              } ${openId === player.id ? 'is-open' : ''}`}
              style={{ '--chip-color': player.color } as React.CSSProperties}
              onClick={() => setOpenId((prev) => (prev === player.id ? null : player.id))}
              aria-label={`${player.name}: ${player.victoryPoints} puntos de victoria. Toca para ver el desglose.`}
            >
              <span className="score-token" aria-hidden="true" />
              <span className="score-name">{player.name.replace(' (IA)', '')}</span>
              <span className="score-vp">{player.victoryPoints}</span>
              <span className="score-stats">
                <span title="Cartas en mano">
                  <GameIcon name="card" size={11} />
                  {cards}
                </span>
                <span
                  className={hasRoute ? 'is-title' : ''}
                  title={`Ruta continua más larga (${LONGEST_ROAD_MIN_LENGTH}+ para el título)`}
                >
                  <GameIcon name="road" size={11} />
                  {routeLengths[player.id] ?? 0}
                </span>
                <span
                  className={hasArmy ? 'is-title' : ''}
                  title={`Vigías jugados (${LARGEST_ARMY_MIN_KNIGHTS}+ para el título)`}
                >
                  <GameIcon name="shield" size={11} />
                  {player.knightsPlayed}
                </span>
              </span>
              {discardOwed !== undefined && (
                <span className="score-alert" title="Debe descartar">
                  −{discardOwed}
                </span>
              )}
            </button>
          );
        })}

      </div>

      {openPlayer && (
        <VpBreakdownPopover
          state={state}
          player={openPlayer}
          isViewer={openPlayer.id === viewerId}
          routeLength={routeLengths[openPlayer.id] ?? 0}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function VpBreakdownPopover({
  state,
  player,
  isViewer,
  routeLength,
  onClose,
}: {
  readonly state: GameState;
  readonly player: PlayerState;
  readonly isViewer: boolean;
  readonly routeLength: number;
  readonly onClose: () => void;
}) {
  const breakdown = getVictoryPointBreakdown(state, player.id);
  const pieces = getPlayerPieceCounts(state, player.id);
  const captain = getCaptainDef(player.captainId);
  const hiddenUnknown = !isViewer && (player.publicManeuverCount ?? 0) > 0;

  const rows: readonly { readonly label: string; readonly value: number; readonly detail: string }[] = [
    { label: 'Puertos', value: breakdown.settlements, detail: `${pieces.settlements} × 1 PV` },
    { label: 'Ciudadelas', value: breakdown.cities, detail: `${pieces.cities} × 2 PV` },
    {
      label: 'Gran Ruta Comercial',
      value: breakdown.longestRoad,
      detail: state.longestRoadOwnerId === player.id ? `${state.longestRoadLength} tramos` : `${routeLength} tramos`,
    },
    {
      label: 'Mayor Ejército (Gran Vigía)',
      value: breakdown.largestArmy,
      detail: `${player.knightsPlayed} vigías`,
    },
  ];

  return (
    <div className="vp-popover" role="dialog" aria-label={`Desglose de ${player.name}`} onClick={onClose}>
      <div className="vp-popover-head">
        <span className="score-token" style={{ '--chip-color': player.color } as React.CSSProperties} />
        <div>
          <strong>{player.name}</strong>
          <small style={{ color: captain.accentColor }}>{captain.name}</small>
        </div>
        <span className="vp-popover-total">
          {isViewer ? breakdown.total : player.victoryPoints}
          <small>/{state.victoryTarget}</small>
        </span>
      </div>
      <ul className="vp-popover-rows">
        {rows.map((row) => (
          <li key={row.label} className={row.value > 0 ? 'has-points' : ''}>
            <span>{row.label}</span>
            <small>{row.detail}</small>
            <strong>{row.value > 0 ? `+${row.value}` : '—'}</strong>
          </li>
        ))}
        <li className={breakdown.hiddenCards > 0 ? 'has-points' : ''}>
          <span>Gran Expedición (cartas)</span>
          <small>{isViewer ? 'ocultas a los rivales' : hiddenUnknown ? 'posibles cartas ocultas' : 'ninguna revelada'}</small>
          <strong>{isViewer && breakdown.hiddenCards > 0 ? `+${breakdown.hiddenCards}` : hiddenUnknown ? '?' : '—'}</strong>
        </li>
      </ul>
      <div className="vp-popover-pieces">
        <span>
          <GameIcon name="road" size={12} /> {pieces.roadsLeft}/{MAX_ROADS_PER_PLAYER}
        </span>
        <span>
          <GameIcon name="port" size={12} /> {pieces.settlementsLeft}/{MAX_SETTLEMENTS_PER_PLAYER}
        </span>
        <span>
          <GameIcon name="citadel" size={12} /> {pieces.citiesLeft}/{MAX_CITIES_PER_PLAYER}
        </span>
        <small>piezas en reserva</small>
      </div>
    </div>
  );
}
