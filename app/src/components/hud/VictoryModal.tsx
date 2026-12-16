import { getActivePlayer, getGameSummary, getTeamStandings, isMatchWinner } from '../../core/gameEngine.ts';
import type { PlayerGameSummary, VictoryPointBreakdown } from '../../core/gameEngine.ts';
import { TEAMS } from '../../core/teams.ts';
import type { GameState, PlayerState } from '../../core/types.ts';
import { setAmbience, useAmbience } from '../../utils/ambience.ts';
import { GameIcon } from './GameIcons.tsx';
import type { GameIconName } from './GameIcons.tsx';

type PointSource = Exclude<keyof VictoryPointBreakdown, 'total'>;

const POINT_SOURCES: readonly {
  readonly key: PointSource;
  readonly label: string;
  readonly icon: GameIconName;
}[] = [
  { key: 'settlements', label: 'Puertos', icon: 'port' },
  { key: 'cities', label: 'Ciudadelas', icon: 'citadel' },
  { key: 'longestRoad', label: 'Gran Ruta Comercial', icon: 'road' },
  { key: 'largestArmy', label: 'Mayor Ejército', icon: 'shield' },
  { key: 'hiddenCards', label: 'Gran Expedición', icon: 'card' },
];

/** Visual order of the steps: silver, gold, bronze. */
const PODIUM_ORDER = [1, 0, 2] as const;

const shortName = (name: string) => name.replace(' (IA)', '');

function PlayerLabel({ player }: { readonly player: PlayerState }) {
  return (
    <span className="victory-player">
      <span
        className="score-token"
        style={{ '--chip-color': player.color } as React.CSSProperties}
        aria-hidden="true"
      />
      <span className="victory-player-name">{shortName(player.name)}</span>
    </span>
  );
}

export interface ChapterOutcome {
  readonly number: number;
  readonly title: string;
  readonly isWon: boolean;
  /** Title of the chapter that follows; null after the last one. */
  readonly nextTitle: string | null;
  /** This win has completed the campaign. */
  readonly hasUnlockedNight: boolean;
}

function ChapterBanner({ chapter }: { readonly chapter: ChapterOutcome }) {
  const isNight = useAmbience() === 'night';
  return (
    <div className="victory-chapter" role="status">
      <strong>
        Capítulo {chapter.number} · {chapter.title}
      </strong>
      <span>
        {!chapter.isWon
          ? 'Esta vez se te ha escapado. El capítulo sigue abierto.'
          : chapter.hasUnlockedNight
            ? '¡Travesía completada! Has desbloqueado el ambiente «Noche de Obsidiana».'
            : '¡Capítulo completado!'}
      </span>
      {chapter.hasUnlockedNight && (
        <button type="button" className="victory-night-btn" disabled={isNight} onClick={() => setAmbience('night')}>
          <GameIcon name="moon" size={16} />
          {isNight ? 'Noche encendida' : 'Encender la noche'}
        </button>
      )}
    </div>
  );
}

/** Parchment end screen: podium, victory point sources and table statistics. */
export function VictoryModal({
  state,
  isOnline,
  chapter = null,
  onNextChapter,
  onPlayAgainSamePlayers,
  onChangePlayers,
}: {
  readonly state: GameState;
  readonly isOnline: boolean;
  /** Set in a campaign match. */
  readonly chapter?: ChapterOutcome | null;
  readonly onNextChapter?: () => void;
  readonly onPlayAgainSamePlayers: () => void;
  readonly onChangePlayers: () => void;
}) {
  const summary = getGameSummary(state);
  const winner =
    state.players.find((p) => p.id === state.winnerId) ?? getActivePlayer(state);
  const ranked = summary.ranking.flatMap((entry) => {
    const player = state.players.find((p) => p.id === entry.playerId);
    return player ? [{ entry, player }] : [];
  });

  const winningTeam = winner.teamId;
  const teams = getTeamStandings(state).sort(
    (a, b) => Number(b.teamId === winningTeam) - Number(a.teamId === winningTeam),
  );

  const totals: readonly {
    readonly label: string;
    readonly value: number;
    readonly icon: GameIconName;
  }[] = [
    { label: 'Turnos jugados', value: summary.turnsPlayed, icon: 'hourglass' },
    { label: 'Recursos obtenidos', value: summary.resourcesCollected, icon: 'hand' },
    { label: 'Robos realizados', value: summary.robberSteals, icon: 'corsair' },
    { label: 'Tratos cerrados', value: summary.tradesClosed, icon: 'trade' },
  ];

  const statCells = (entry: PlayerGameSummary) => [
    entry.turnsPlayed,
    entry.resourcesCollected,
    entry.robberSteals,
    entry.tradesClosed,
  ];

  return (
    <div className="modal-backdrop">
      <div
        className="modal-card victory-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="victory-title"
      >
        <div className="victory-scroll">
          <header className="victory-head">
            <span className="victory-eyebrow">
              {winningTeam ? '¡Señores del Archipiélago!' : '¡Señor del Archipiélago!'}
            </span>
            <h2 id="victory-title">
              {winningTeam ? `El ${TEAMS[winningTeam].name}` : shortName(winner.name)} gana la partida
            </h2>
            <small>
              Objetivo: {state.victoryTarget} PV{winningTeam && ' entre todo el equipo'}
            </small>
            {!winningTeam && winner.victoryPoints < state.victoryTarget && (
              <small>No quedaba sitio en la isla: gana quien más PV ha reunido.</small>
            )}
          </header>
          {chapter && <ChapterBanner chapter={chapter} />}

          {winningTeam ? (
            <ol className="podium is-teams" aria-label="Clasificación de los equipos">
              {teams.map(({ teamId, points, players }, index) => (
                <li
                  key={teamId}
                  className={`podium-slot place-${index + 1}`}
                  style={{ '--chip-color': TEAMS[teamId].color } as React.CSSProperties}
                  aria-label={`Puesto ${index + 1}: ${TEAMS[teamId].name}, ${points} puntos de victoria`}
                >
                  {index === 0 && <GameIcon name="trophy" size={24} className="podium-trophy" />}
                  <span className="podium-medal">{points}</span>
                  <strong className="podium-name">{TEAMS[teamId].name}</strong>
                  <small className="podium-crew">{players.map((p) => shortName(p.name)).join(', ')}</small>
                  <span className="podium-step">{index + 1}º</span>
                </li>
              ))}
            </ol>
          ) : (
            <ol className="podium" aria-label="Podio">
              {PODIUM_ORDER.map((index) => {
                const slot = ranked[index];
                if (!slot) return null;
                const { entry, player } = slot;
                return (
                  <li
                    key={player.id}
                    className={`podium-slot place-${entry.place}`}
                    style={{ '--chip-color': player.color } as React.CSSProperties}
                    aria-label={`Puesto ${entry.place}: ${player.name}, ${entry.points.total} puntos de victoria`}
                  >
                    {player.id === winner.id && (
                      <GameIcon name="trophy" size={24} className="podium-trophy" />
                    )}
                    <span className="podium-medal">{entry.points.total}</span>
                    <strong className="podium-name">{shortName(player.name)}</strong>
                    <span className="podium-step">{entry.place}º</span>
                  </li>
                );
              })}
            </ol>
          )}

          <section aria-labelledby="victory-points-title">
            <h3 id="victory-points-title">Puntos de Victoria</h3>
            <table className="victory-table">
              <thead>
                <tr>
                  <th scope="col">Navegante</th>
                  {POINT_SOURCES.map((source) => (
                    <th key={source.key} scope="col" title={source.label}>
                      <GameIcon name={source.icon} size={15} />
                      <span className="sr-only">{source.label}</span>
                    </th>
                  ))}
                  <th scope="col">PV</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map(({ entry, player }) => (
                  <tr key={player.id} className={isMatchWinner(state, player.id) ? 'is-winner' : ''}>
                    <th scope="row">
                      <PlayerLabel player={player} />
                    </th>
                    {POINT_SOURCES.map((source) => (
                      <td key={source.key} className={entry.points[source.key] === 0 ? 'is-empty' : ''}>
                        {entry.points[source.key] || '—'}
                      </td>
                    ))}
                    <td className="victory-total">{entry.points.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="victory-legend" aria-hidden="true">
              {POINT_SOURCES.map((source) => (
                <li key={source.key}>
                  <GameIcon name={source.icon} size={11} /> {source.label}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="victory-stats-title">
            <h3 id="victory-stats-title">Estadísticas de la partida</h3>
            <table className="victory-table victory-stats">
              <thead>
                <tr>
                  <th scope="col">Navegante</th>
                  {totals.map((total) => (
                    <th key={total.label} scope="col">
                      <GameIcon name={total.icon} size={15} />
                      <span>{total.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ranked.map(({ entry, player }) => (
                  <tr key={player.id} className={isMatchWinner(state, player.id) ? 'is-winner' : ''}>
                    <th scope="row">
                      <PlayerLabel player={player} />
                    </th>
                    {statCells(entry).map((value, idx) => (
                      <td key={totals[idx].label}>{value}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  {totals.map((total) => (
                    <td key={total.label}>{total.value}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
            <small className="victory-note">
              Un trato entre dos navegantes cuenta para ambos, pero una sola vez en el total.
            </small>
          </section>
        </div>

        <div className="victory-actions">
          {!isOnline && (
            <button
              type="button"
              className="primary-cta-btn cta-end-turn"
              onClick={chapter?.isWon && chapter.nextTitle ? onNextChapter : onPlayAgainSamePlayers}
            >
              {!chapter
                ? 'Nueva partida'
                : !chapter.isWon
                  ? 'Reintentar el capítulo'
                  : chapter.nextTitle
                    ? `Siguiente: ${chapter.nextTitle}`
                    : 'Repetir el capítulo'}
            </button>
          )}
          <button type="button" className="victory-secondary-btn" onClick={onChangePlayers}>
            {isOnline ? 'Volver al inicio' : chapter ? 'Volver a la campaña' : 'Cambiar jugadores'}
          </button>
        </div>
      </div>
    </div>
  );
}
