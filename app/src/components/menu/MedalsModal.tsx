import { useEffect, useState } from 'react';
import { getCaptainDef } from '../../core/captains.ts';
import { ACHIEVEMENTS, getCaptainUnlockedBy, readUnlockedAchievements } from '../../utils/achievements.ts';
import type { AchievementDef, AchievementId } from '../../utils/achievements.ts';
import { CaptainEmblem } from '../CaptainEmblem.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';
import type { GameIconName } from '../hud/GameIcons.tsx';

const MEDAL_ICONS: Readonly<Partial<Record<AchievementId, GameIconName>>> = {
  dominion: 'shield',
  swift: 'hourglass',
  no_ports: 'anchor',
  beat_strategist: 'helm',
};

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

/** Struck brass disc with a rope edge; dull pewter until it is won. */
function Medal({ medal }: { readonly medal: AchievementDef }) {
  return (
    <span className="medal-disc" aria-hidden="true">
      <svg viewBox="0 0 64 64" className="medal-rim">
        <circle cx="32" cy="32" r="29" className="medal-metal" />
        <circle cx="32" cy="32" r="29" className="medal-rope" />
        <circle cx="32" cy="32" r="23.5" className="medal-groove" />
      </svg>
      {medal.captainId ? (
        <CaptainEmblem captainId={medal.captainId} size={28} />
      ) : (
        <GameIcon name={MEDAL_ICONS[medal.id] ?? 'trophy'} size={25} />
      )}
    </span>
  );
}

export function MedalsModal({ onClose }: { readonly onClose: () => void }) {
  const [unlocked] = useState(readUnlockedAchievements);
  const count = Object.keys(unlocked).length;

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
        className="brass-panel guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="medals-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="panel-head">
          <h2 id="medals-title">
            Medallas náuticas · {count} de {ACHIEVEMENTS.length}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar medallas" autoFocus>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="guide-body">
          <ul className="medal-list">
            {ACHIEVEMENTS.map((medal) => {
              const wonAt = unlocked[medal.id];
              const captainId = getCaptainUnlockedBy(medal.id);
              return (
                <li key={medal.id} className={`medal ${wonAt !== undefined ? 'is-won' : ''}`}>
                  <Medal medal={medal} />
                  <span>
                    <strong>{medal.name}</strong>
                    <span className="medal-goal">
                      {medal.description}
                      {captainId && ` Abre el paso a ${getCaptainDef(captainId).name}.`}
                    </span>
                    <small>
                      {wonAt !== undefined ? `Conseguida el ${dateFormat.format(wonAt)}` : 'Por conseguir'}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="medal-note">
            Cuentan las partidas contra la IA y en Online. Se guardan en este dispositivo.
          </p>
        </div>
      </div>
    </div>
  );
}
