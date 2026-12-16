import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TurnLogEntry } from '../../core/types.ts';
import { GameIcon } from './GameIcons.tsx';
import { getLogCategory, LOG_CATEGORIES } from './logCategory.ts';
import type { LogCategory } from './logCategory.ts';
import { useT } from '../../i18n/index.ts';
import { localizeMessage } from '../../i18n/messages.ts';

/** Parchment with the latest moves of the match, newest first and grouped by turn. */
export function VoyageLog({
  logs,
  onClose,
}: {
  readonly logs: readonly TurnLogEntry[];
  readonly onClose: () => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState<LogCategory | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const entries = logs.flatMap((entry) => {
    const category = LOG_CATEGORIES.find((c) => c.id === getLogCategory(entry.message));
    return category && (filter === null || category.id === filter) ? [{ entry, category }] : [];
  });

  // Outside the board stage, which is too short on phones to read a list
  return createPortal(
    <section className="voyage-log" aria-label={t.log.label}>
      <header className="voyage-log-head">
        <h2>{t.log.title}</h2>
        <button type="button" className="voyage-log-close" onClick={onClose} aria-label={t.log.close}>
          <GameIcon name="close" size={18} />
        </button>
      </header>
      <div className="voyage-log-filters" role="group" aria-label={t.log.filter}>
        {LOG_CATEGORIES.map((category) => (
          <button
            key={category.id}
            type="button"
            className={filter === category.id ? 'is-active' : ''}
            aria-pressed={filter === category.id}
            onClick={() => setFilter((prev) => (prev === category.id ? null : category.id))}
          >
            <GameIcon name={category.icon} size={16} />
            {category.label}
          </button>
        ))}
      </div>
      {entries.length === 0 ? (
        <p className="voyage-log-empty">
          {filter === null ? t.log.empty : t.log.noneOfThese}
        </p>
      ) : (
        <ol className="voyage-log-list">
          {entries.map(({ entry, category }, idx) => (
            <li key={entry.id}>
              {entry.turn !== entries[idx - 1]?.entry.turn && (
                <span className="voyage-log-turn">{t.log.turn(entry.turn)}</span>
              )}
              <div className="voyage-log-entry">
                <GameIcon name={category.icon} size={17} />
                <p>
                  <span className="mini-dot" style={{ backgroundColor: entry.playerColor }} aria-hidden="true" />
                  <strong>{entry.playerName.replace(' (IA)', '')}</strong> {localizeMessage(entry.message)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>,
    document.body,
  );
}
