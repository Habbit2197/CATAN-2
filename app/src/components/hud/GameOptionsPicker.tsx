import { MAP_MODES, TURN_LIMITS, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import type { GameOptions, TurnLimit, VictoryTarget } from '../../core/gameOptions.ts';
import type { MapMode } from '../../core/types.ts';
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
}: {
  readonly value: GameOptions;
  readonly onChange?: (next: GameOptions) => void;
  readonly withTurnLimit?: boolean;
}) {
  const readOnly = onChange === undefined;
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

      {MAP_NOTES[value.mapMode] && (
        <small className="options-note" aria-live="polite">
          {MAP_NOTES[value.mapMode]}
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
