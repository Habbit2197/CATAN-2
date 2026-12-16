import { useEffect, useState } from 'react';
import { CAMPAIGN_CHAPTERS, countCompletedChapters, isCampaignComplete } from '../../core/campaign.ts';
import { setAmbience, useAmbience } from '../../utils/ambience.ts';
import type { Ambience } from '../../utils/ambience.ts';
import { readCampaignProgress } from '../../utils/campaignProgress.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from './GameIcons.tsx';
import type { GameIconName } from './GameIcons.tsx';

const OPTIONS: readonly {
  readonly id: Ambience;
  readonly icon: GameIconName;
  readonly name: string;
  readonly hint: string;
}[] = [
  { id: 'day', icon: 'sun', name: 'Día en el Archipiélago', hint: 'Mar turquesa y luz de mediodía.' },
  { id: 'night', icon: 'moon', name: 'Noche de Obsidiana', hint: 'Mar profundo, antorchas en las losetas y ventanas encendidas.' },
];

/** Light over the board, on this device only. Night has to be won in the campaign. */
export function AmbienceSheet({ onClose }: { readonly onClose: () => void }) {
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
          <h2 id="ambience-title">Ambiente</h2>
          <button type="button" className="log-close-btn" autoFocus onClick={onClose} aria-label="Cerrar ambiente">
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
                      ? `Completa la Campaña para desbloquearla: llevas ${countCompletedChapters(progress)} de ${CAMPAIGN_CHAPTERS.length} capítulos.`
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
