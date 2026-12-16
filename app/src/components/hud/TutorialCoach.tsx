import type { TutorialHint } from '../../utils/tutorial.ts';
import { GameIcon } from './GameIcons.tsx';

const MILESTONES = ['Puerto y camino', 'Dados y construir', 'Corsario'] as const;

/** Strip between the scoreboard and the sea: it never covers the board it talks about. */
export function TutorialCoach({
  hint,
  onContinue,
  onExit,
}: {
  readonly hint: TutorialHint;
  readonly onContinue: () => void;
  readonly onExit: () => void;
}) {
  const isDone = hint.milestone === 4;
  return (
    <section className="tutorial-coach" aria-label="Partida guiada">
      <ol className="tutorial-steps">
        {MILESTONES.map((label, idx) => {
          const step = idx + 1;
          const isPast = step < hint.milestone;
          return (
            <li
              key={label}
              className={isPast ? 'is-done' : step === hint.milestone ? 'is-current' : ''}
              aria-current={step === hint.milestone ? 'step' : undefined}
            >
              <span>{isPast ? <GameIcon name="check" size={11} /> : step}</span>
              {label}
            </li>
          );
        })}
      </ol>
      <div className="tutorial-body">
        <p role="status">
          <strong>
            {!isDone && <span className="tutorial-short-step">{hint.milestone} de 3 · </span>}
            {hint.title}
          </strong>
          {hint.text}
          {isDone && ' Al ser de práctica, no cuenta para tus estadísticas ni medallas.'}
        </p>
        <div className="tutorial-actions">
          {isDone && (
            <button type="button" className="is-main" onClick={onContinue}>
              Seguir
            </button>
          )}
          <button type="button" onClick={onExit}>
            {isDone ? 'Menú' : 'Salir'}
          </button>
        </div>
      </div>
    </section>
  );
}
