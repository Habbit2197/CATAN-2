import { GRAND_FLEET_MIN_PLAYERS, MAP_MODES, SPECIAL_BUILD_SECONDS, TURN_LIMITS, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import type { GameOptions, TurnLimit, VictoryTarget } from '../../core/gameOptions.ts';
import type { BoardSize, MapMode } from '../../core/types.ts';
import { playUiTap } from '../../utils/soundEffects.ts';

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

const BOARD_SIZES: readonly { readonly id: BoardSize; readonly title: string; readonly hint: string }[] = [
  { id: 'standard', title: 'Clásico', hint: '19 losetas' },
  { id: 'large', title: 'Gran Flota', hint: '30 losetas' },
];

const TURN_LIMIT_LABELS: Readonly<Record<TurnLimit, { readonly title: string; readonly hint: string }>> = {
  0: { title: 'Sin límite', hint: 'Con calma' },
  60: { title: '60 s', hint: 'Ágil' },
  90: { title: '90 s', hint: 'Holgado' },
};

/** Victory target, map layout and, in online rooms, the turn clock. Without `onChange` it is a read-only summary (guests). */
export function GameOptionsPicker({
  value,
  onChange,
  withTurnLimit = false,
  isFleetRequired = false,
}: {
  readonly value: GameOptions;
  readonly onChange?: (next: GameOptions) => void;
  readonly withTurnLimit?: boolean;
  /** Crews of five or six: the big map is not optional. */
  readonly isFleetRequired?: boolean;
}) {
  const readOnly = onChange === undefined;
  const isLarge = isFleetRequired || value.grandFleet === true;
  const mapNote =
    isLarge && value.mapMode === 'obsidian_isle' ? LARGE_ISLE_NOTE : MAP_NOTES[value.mapMode];
  const pick = (next: GameOptions) => {
    playUiTap();
    onChange?.(next);
  };
  return (
    <div className={`game-options ${readOnly ? 'is-readonly' : ''}`}>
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
            disabled={readOnly}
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
        {BOARD_SIZES.map(({ id, title, hint }) => {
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
              <small>{hint}</small>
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
