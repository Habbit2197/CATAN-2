import { useEffect, useState } from 'react';
import { CAMPAIGN_CHAPTERS, countCompletedChapters, isCampaignComplete } from '../../core/campaign.ts';
import { setAmbience, useAmbience } from '../../utils/ambience.ts';
import type { Ambience } from '../../utils/ambience.ts';
import { readCampaignProgress } from '../../utils/campaignProgress.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from './GameIcons.tsx';
import type { GameIconName } from './GameIcons.tsx';
import { getT, useT } from '../../i18n/index.ts';

const OPTIONS: readonly {
  readonly id: Ambience;
  readonly icon: GameIconName;
  readonly name: string;
  readonly hint: string;
}[] = [
  { id: 'day', icon: 'sun', get name() { return getT().ambience.day; }, get hint() { return getT().ambience.dayHint; } },
  { id: 'night', icon: 'moon', get name() { return getT().ambience.night; }, get hint() { return getT().ambience.nightHint; } },
];

/** Light over the board, on this device only. Night has to be won in the campaign. */
export function AmbienceSheet({ onClose }: { readonly onClose: () => void }) {
  const t = useT();
  const current = useAmbience();
  const [progress] = useState(readCampaignProgress);
  const isNightOpen = isCampaignComplete(progress);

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
        aria-labelledby="ambience-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="ambience-title">{t.ambience.title}</h2>
          <button type="button" className="log-close-btn" autoFocus onClick={onClose} aria-label={t.ambience.close}>
            <GameIcon name="close" size={16} />
          </button>
        </div>
        <div className="ambience-options" role="group" aria-labelledby="ambience-title">
          {OPTIONS.map(({ id, icon, name, hint }) => {
            const isLocked = id === 'night' && !isNightOpen;
            return (
              <button
                key={id}
                type="button"
                className={`ambience-option ${id === current ? 'is-active' : ''}`}
                data-ambience-option={id}
                aria-pressed={id === current}
                disabled={isLocked}
                onClick={() => {
                  playUiTap();
                  setAmbience(id);
                }}
              >
                <GameIcon name={isLocked ? 'lock' : icon} size={24} />
                <span>
                  <strong>{name}</strong>
                  <small>
                    {isLocked
                      ? t.ambience.locked(countCompletedChapters(progress), CAMPAIGN_CHAPTERS.length)
                      : hint}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
