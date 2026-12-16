import { GRAND_FLEET_MIN_PLAYERS, isMapModeAvailable, MAP_MODES, RULESETS, SPECIAL_BUILD_SECONDS, TURN_LIMITS, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import type { GameOptions, TurnLimit, VictoryTarget } from '../../core/gameOptions.ts';
import { getAllianceTarget, isAllianceCrew } from '../../core/teams.ts';
import { TIDE_TURNS } from '../../core/obsidianRules.ts';
import type { BoardSize, MapMode, Ruleset } from '../../core/types.ts';
import { playUiTap } from '../../utils/soundEffects.ts';

const RULESET_LABELS: Readonly<
  Record<Ruleset, { readonly title: string; readonly hint: string; readonly note: string }>
> = {
  obsidian: {
    title: 'Islas de Obsidiana',
    hint: 'Enclaves y mareas',
    note: `Cada ciudadela se especializa en Lonja, Fortaleza o Astillero, y la marea cambia las reglas cada ${TIDE_TURNS} turnos.`,
  },
  classic: {
    title: 'Travesía Clásica',
    hint: 'Reglas de siempre',
    note: 'Ciudadelas sin especializar y aguas siempre en calma.',
  },
};

const TARGET_LABELS: Readonly<Record<VictoryTarget, string>> = {
  8: 'Rápida',
  10: 'Estándar',
  12: 'Épica',
};

const MAP_LABELS: Readonly<Record<MapMode, { readonly title: string; readonly hint: string }>> = {
  balanced: { title: 'Equilibrado', hint: 'Sin 6 y 8 juntos' },
  random: { title: 'Aleatorio', hint: 'Todo al azar' },
  fog: { title: 'Niebla de Alta Mar', hint: 'Explora la costa' },
  obsidian_isle: { title: 'Isla de Obsidiana', hint: 'Disputa el centro' },
};

const MAP_NOTES: Readonly<Partial<Record<MapMode, string>>> = {
  fog: 'La costa empieza oculta. Construye junto a una loseta para descubrirla y recibir 1 recurso de ella.',
  obsidian_isle: 'El volcán central, con un 6 o un 8, produce el doble. Lo rodean aguas y arrecifes que no producen.',
};

const LARGE_ISLE_NOTE =
  'Dos volcanes centrales producen el doble, uno de ellos con un 6 o un 8. Los rodean aguas y arrecifes que no producen.';

const BOARD_SIZES: readonly {
  readonly id: BoardSize;
  readonly title: string;
  readonly tiles: number;
  /** Land and water of «Rutas y Corsarios». */
  readonly archipelagoTiles: number;
}[] = [
  { id: 'standard', title: 'Clásico', tiles: 19, archipelagoTiles: 37 },
  { id: 'large', title: 'Gran Flota', tiles: 30, archipelagoTiles: 61 },
];

const EXPANSIONS: readonly { readonly isOn: boolean; readonly title: string; readonly hint: string }[] = [
  { isOn: false, title: 'Juego base', hint: 'Una sola isla' },
  { isOn: true, title: 'Rutas y Corsarios', hint: 'Islas y navíos' },
];

const EXPANSION_NOTE =
  'Cuatro islas separadas por canales. Bota navíos (1 Teca y 1 Cáñamo) hacia las exteriores, donde los Islotes de Obsidiana dan 1 recurso a tu elección, y vigila al Buque Corsario.';

const TEAM_SIZE_WORDS: Readonly<Record<number, string>> = { 4: 'los dos', 6: 'los tres' };

const TURN_LIMIT_LABELS: Readonly<Record<TurnLimit, { readonly title: string; readonly hint: string }>> = {
  0: { title: 'Sin límite', hint: 'Con calma' },
  60: { title: '60 s', hint: 'Ágil' },
  90: { title: '90 s', hint: 'Holgado' },
};

/** Ruleset, teams, victory target, map layout and, in online rooms, the turn clock. Without `onChange` it is a read-only summary (guests). */
export function GameOptionsPicker({
  value,
  onChange,
  withTurnLimit = false,
  crewSize,
}: {
  readonly value: GameOptions;
  readonly onChange?: (next: GameOptions) => void;
  readonly withTurnLimit?: boolean;
  /** Five or six cannot refuse the big map, and only four or six can split into teams. */
  readonly crewSize: number;
}) {
  const readOnly = onChange === undefined;
  const ruleset = value.ruleset ?? 'classic';
  const hasRoutes = value.corsairRoutes === true;
  const isFleetRequired = crewSize >= GRAND_FLEET_MIN_PLAYERS;
  const canAlly = isAllianceCrew(crewSize);
  const isAlliance = canAlly && value.alliances === true;
  const isLarge = isFleetRequired || value.grandFleet === true;
  const mapNote =
    isLarge && value.mapMode === 'obsidian_isle' ? LARGE_ISLE_NOTE : MAP_NOTES[value.mapMode];
  const pick = (next: GameOptions) => {
    playUiTap();
    onChange?.(next);
  };
  return (
    <div className={`game-options ${readOnly ? 'is-readonly' : ''}`}>
      <span className="trade-label" id="opt-ruleset-label">
        Estilo de partida
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-ruleset-label">
        {RULESETS.map((id) => (
          <button
            key={id}
            type="button"
            className={`option-btn ${ruleset === id ? 'is-active' : ''}`}
            aria-pressed={ruleset === id}
            disabled={readOnly}
            onClick={() => pick({ ...value, ruleset: id })}
          >
            <strong>{RULESET_LABELS[id].title}</strong>
            <small>{RULESET_LABELS[id].hint}</small>
          </button>
        ))}
      </div>
      <small className="options-note" aria-live="polite">
        {RULESET_LABELS[ruleset].note}
      </small>

      <span className="trade-label" id="opt-mode-label">
        Modo
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-mode-label">
        {[false, true].map((isOn) => (
          <button
            key={String(isOn)}
            type="button"
            className={`option-btn ${isAlliance === isOn ? 'is-active' : ''}`}
            aria-pressed={isAlliance === isOn}
            disabled={readOnly || (isOn && !canAlly)}
            onClick={() => pick({ ...value, alliances: isOn })}
          >
            <strong>{isOn ? 'Alianzas' : 'Individual'}</strong>
            <small>
              {!isOn
                ? 'Todos contra todos'
                : canAlly
                  ? `${crewSize / 2} contra ${crewSize / 2}`
                  : 'Con 4 o 6 navegantes'}
            </small>
          </button>
        ))}
      </div>
      {isAlliance && (
        <small className="options-note" aria-live="polite">
          Gana el primer equipo que sume {getAllianceTarget(crewSize)} PV entre {TEAM_SIZE_WORDS[crewSize]}.
          Los aliados pueden cederse cartas, no se roban y sus puertos no cortan las rutas del equipo.
        </small>
      )}

      {!isAlliance && (
        <>
          <span className="trade-label" id="opt-target-label">
            Puntos de Victoria
          </span>
          <div className="option-row" role="group" aria-labelledby="opt-target-label">
            {VICTORY_TARGETS.map((target) => (
              <button
                key={target}
                type="button"
                className={`option-btn ${value.victoryTarget === target ? 'is-active' : ''}`}
                aria-pressed={value.victoryTarget === target}
                disabled={readOnly}
                onClick={() => pick({ ...value, victoryTarget: target })}
              >
                <strong>{target} PV</strong>
                <small>{TARGET_LABELS[target]}</small>
              </button>
            ))}
          </div>
        </>
      )}

      <span className="trade-label" id="opt-expansion-label">
        Expansión
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-expansion-label">
        {EXPANSIONS.map(({ isOn, title, hint }) => (
          <button
            key={title}
            type="button"
            className={`option-btn ${hasRoutes === isOn ? 'is-active' : ''}`}
            aria-pressed={hasRoutes === isOn}
            disabled={readOnly}
            onClick={() =>
              pick({
                ...value,
                corsairRoutes: isOn,
                mapMode: isMapModeAvailable(value.mapMode, isOn) ? value.mapMode : 'balanced',
              })
            }
          >
            <strong>{title}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>
      {hasRoutes && (
        <small className="options-note" aria-live="polite">
          {EXPANSION_NOTE}
        </small>
      )}

      <span className="trade-label" id="opt-map-label">
        Mapa
      </span>
      <div className="option-row is-pairs" role="group" aria-labelledby="opt-map-label">
        {MAP_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            className={`option-btn ${value.mapMode === mode ? 'is-active' : ''}`}
            aria-pressed={value.mapMode === mode}
            disabled={readOnly || !isMapModeAvailable(mode, hasRoutes)}
            onClick={() => pick({ ...value, mapMode: mode })}
          >
            <strong>{MAP_LABELS[mode].title}</strong>
            <small>{MAP_LABELS[mode].hint}</small>
          </button>
        ))}
      </div>

      {mapNote && (
        <small className="options-note" aria-live="polite">
          {mapNote}
        </small>
      )}

      <span className="trade-label" id="opt-size-label">
        Tamaño
      </span>
      <div className="option-row" role="group" aria-labelledby="opt-size-label">
        {BOARD_SIZES.map(({ id, title, tiles, archipelagoTiles }) => {
          const isSelected = (id === 'large') === isLarge;
          return (
            <button
              key={id}
              type="button"
              className={`option-btn ${isSelected ? 'is-active' : ''}`}
              aria-pressed={isSelected}
              disabled={readOnly || isFleetRequired}
              onClick={() => pick({ ...value, grandFleet: id === 'large' })}
            >
              <strong>{title}</strong>
              <small>{hasRoutes ? archipelagoTiles : tiles} losetas</small>
            </button>
          );
        })}
      </div>
      {isLarge && (
        <small className="options-note" aria-live="polite">
          {isFleetRequired
            ? `Obligatoria en tripulaciones de ${GRAND_FLEET_MIN_PLAYERS} o 6. Con ${GRAND_FLEET_MIN_PLAYERS} o más en la mesa, tras cada turno los demás pueden construir o comprar cartas${
                withTurnLimit ? `, con ${SPECIAL_BUILD_SECONDS} s cada uno` : ''
              }.`
            : 'Un archipiélago mayor, con 11 muelles y más sitio para todos.'}
        </small>
      )}

      {withTurnLimit && (
        <>
          <span className="trade-label" id="opt-clock-label">
            Tiempo por turno
          </span>
          <div className="option-row" role="group" aria-labelledby="opt-clock-label">
            {TURN_LIMITS.map((limit) => {
              const isSelected = (value.turnLimitSeconds ?? 0) === limit;
              return (
                <button
                  key={limit}
                  type="button"
                  className={`option-btn ${isSelected ? 'is-active' : ''}`}
                  aria-pressed={isSelected}
                  disabled={readOnly}
                  onClick={() => pick({ ...value, turnLimitSeconds: limit })}
                >
                  <strong>{TURN_LIMIT_LABELS[limit].title}</strong>
                  <small>{TURN_LIMIT_LABELS[limit].hint}</small>
                </button>
              );
            })}
          </div>
        </>
      )}
      {readOnly && <small className="options-note">El anfitrión elige las opciones.</small>}
    </div>
  );
}
