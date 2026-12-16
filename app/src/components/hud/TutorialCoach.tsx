import type { TutorialHint } from '../../utils/tutorial.ts';
import { GameIcon } from './GameIcons.tsx';
import { useT } from '../../i18n/index.ts';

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
  const t = useT();
  const isDone = hint.milestone === 4;
  return (
    <section className="tutorial-coach" aria-label={t.coach.label}>
      <ol className="tutorial-steps">
        {t.milestones.map((label, idx) => {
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
            {!isDone && <span className="tutorial-short-step">{t.coach.step(hint.milestone)} </span>}
            {hint.title}
          </strong>
          {hint.text}
          {isDone && t.coach.practice}
        </p>
        <div className="tutorial-actions">
          {isDone && (
            <button type="button" className="is-main" onClick={onContinue}>
              {t.coach.goOn}
            </button>
          )}
          <button type="button" onClick={onExit}>
            {isDone ? t.coach.menu : t.coach.leave}
          </button>
        </div>
      </div>
    </section>
  );
}
