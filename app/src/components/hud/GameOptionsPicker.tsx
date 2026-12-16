import { MAP_MODES, VICTORY_TARGETS } from '../../core/gameOptions.ts';
import type { GameOptions, VictoryTarget } from '../../core/gameOptions.ts';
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
};

/** Victory target and map layout. Without `onChange` it is a read-only summary (guests). */
export function GameOptionsPicker({
  value,
  onChange,
}: {
  readonly value: GameOptions;
  readonly onChange?: (next: GameOptions) => void;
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
      <div className="option-row" role="group" aria-labelledby="opt-map-label">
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
      {readOnly && <small className="options-note">El anfitrión elige las opciones.</small>}
    </div>
  );
}
