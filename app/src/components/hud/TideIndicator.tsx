import { useEffect } from 'react';
import { TIDE_CYCLE, TIDES } from '../../core/obsidianRules.ts';
import type { TideStatus } from '../../core/obsidianRules.ts';
import { GameIcon } from './GameIcons.tsx';
import { TIDE_ICONS } from './tideIcons.ts';

/** Active tide and the turns it has left. Opens the sheet below. */
export function TideIndicator({
  tide: { current, turnsLeft },
  onOpen,
}: {
  readonly tide: TideStatus;
  readonly onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="tide-indicator"
      data-tide={current}
      aria-haspopup="dialog"
      aria-label={`Marea: ${TIDES[current].name}. Cambia en ${turnsLeft === 1 ? '1 turno' : `${turnsLeft} turnos`}`}
      title={`${TIDES[current].name}: ${TIDES[current].effect}`}
      onClick={onOpen}
    >
      <GameIcon name={TIDE_ICONS[current]} size={16} />
      <span className="tide-indicator-name">{TIDES[current].name}</span>
      <strong>{turnsLeft}</strong>
    </button>
  );
}

/** The whole cycle, with what each tide does. */
export function TideSheet({
  tide: { current, next, turnsLeft },
  tideTurns,
  onClose,
}: {
  readonly tide: TideStatus;
  readonly tideTurns: number;
  readonly onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tide-sheet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="tide-sheet-title">Ciclo de mareas</h2>
          <button
            type="button"
            className="log-close-btn"
            autoFocus
            onClick={onClose}
            aria-label="Cerrar mareas"
          >
            <GameIcon name="close" size={16} />
          </button>
        </div>
        <p className="modal-desc">
          La marea cambia cada {tideTurns} turnos, contando los de todos.{' '}
          {turnsLeft === 1 ? 'Queda 1 turno' : `Quedan ${turnsLeft} turnos`} para {TIDES[next].name}.
        </p>
        <ol className="tide-cycle">
          {TIDE_CYCLE.map((id) => (
            <li key={id} data-tide={id} aria-current={id === current ? 'true' : undefined}>
              <GameIcon name={TIDE_ICONS[id]} size={20} />
              <span>
                <strong>{TIDES[id].name}</strong>
                <small>{TIDES[id].effect}</small>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
