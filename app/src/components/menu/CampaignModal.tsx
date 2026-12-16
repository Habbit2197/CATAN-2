import { useEffect, useState } from 'react';
import {
  CAMPAIGN_CHAPTERS,
  countCompletedChapters,
  getChapterNumber,
  getCurrentChapter,
  isChapterOpen,
} from '../../core/campaign.ts';
import type { CampaignChapter, CampaignChapterId } from '../../core/campaign.ts';
import { CAPTAIN_ORDER } from '../../core/captains.ts';
import type { CaptainId } from '../../core/captains.ts';
import { readCampaignProgress } from '../../utils/campaignProgress.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from '../hud/GameIcons.tsx';
import { CaptainPicker } from './CaptainPicker.tsx';

const BRIEFS: Readonly<Record<CampaignChapterId, { readonly setting: string; readonly story: string }>> = {
  landing: {
    setting: 'Aguas calmas, sin mareas',
    story:
      'Un solo rival y un mar en calma. Funda, amplía a ciudadela y prueba la Lonja, la Fortaleza y el Astillero antes de que el tiempo cambie.',
  },
  tides: {
    setting: 'La marea cambia cada 3 turnos',
    story:
      'El mar se acelera: alisios, fiebre y bloqueo se suceden el doble de rápido. Construye cuando sopla el viento y cambia con la banca antes del bloqueo.',
  },
  strait: {
    setting: 'Rutas y Corsarios, 4 islas',
    story:
      'Las islas exteriores solo se alcanzan por mar. Bota navíos, coloniza y vigila el Buque Corsario que ronda el estrecho.',
  },
  mist: {
    setting: 'Niebla de Alta Mar',
    story:
      'La costa norte no figura en ninguna carta. Cada loseta que descubras te paga un recurso, si llegas antes que los otros tres Capitanes.',
  },
  volcano: {
    setting: 'Isla de Obsidiana, doble volcán',
    story:
      'Dos volcanes ricos en un mismo cráter y tres rivales que también los quieren. Quien domine el centro tendrá las ciudadelas.',
  },
  throne: {
    setting: 'Gran Flota, 30 losetas',
    story:
      'Cinco Capitanes y una sola corona. Si se agotan las maniobras y no queda sitio donde construir, gana quien más PV tenga; en un empate, tú.',
  },
};

const describeRivals = ({ rivals }: CampaignChapter) =>
  rivals.length === 1 ? '1 rival' : `${rivals.length} rivales`;

/** «La Travesía de Obsidiana»: pick a chapter and a captain, and set sail. */
export function CampaignModal({
  initialCaptainId,
  onStart,
  onClose,
}: {
  readonly initialCaptainId: CaptainId | null;
  readonly onStart: (chapterId: CampaignChapterId, captainId: CaptainId) => void;
  readonly onClose: () => void;
}) {
  const [progress] = useState(readCampaignProgress);
  const [selectedId, setSelectedId] = useState<CampaignChapterId>(() => getCurrentChapter(progress).id);
  const [captainId, setCaptainId] = useState<CaptainId>(initialCaptainId ?? CAPTAIN_ORDER[0]);
  const completed = countCompletedChapters(progress);
  const isComplete = completed === CAMPAIGN_CHAPTERS.length;
  const selectedNumber = getChapterNumber(selectedId);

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
        className="brass-panel guide-modal campaign-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="campaign-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="panel-head">
          <h2 id="campaign-title">La Travesía de Obsidiana</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar campaña" autoFocus>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="guide-body">
          <p className={`campaign-reward ${isComplete ? 'is-won' : ''}`}>
            <GameIcon name={isComplete ? 'moon' : 'lock'} size={18} />
            <span>
              <strong>
                {completed} de {CAMPAIGN_CHAPTERS.length} capítulos
              </strong>{' '}
              {isComplete
                ? 'Has desbloqueado «Noche de Obsidiana»: enciéndela con el botón de ambiente del tablero.'
                : 'Complétalos todos para desbloquear el ambiente «Noche de Obsidiana».'}
            </span>
          </p>
          <ol className="chapter-list">
            {CAMPAIGN_CHAPTERS.map((chapter, index) => {
              const isWon = progress[chapter.id] !== undefined;
              const isOpen = isChapterOpen(progress, chapter.id);
              const isSelected = chapter.id === selectedId;
              return (
                <li key={chapter.id} className={`chapter ${isWon ? 'is-won' : ''} ${isSelected ? 'is-active' : ''}`}>
                  <button
                    type="button"
                    className="chapter-btn"
                    data-chapter={chapter.id}
                    disabled={!isOpen}
                    aria-pressed={isSelected}
                    onClick={() => {
                      playUiTap();
                      setSelectedId(chapter.id);
                    }}
                  >
                    <span className="chapter-number" aria-hidden="true">
                      {isWon ? <GameIcon name="check" size={17} /> : isOpen ? index + 1 : <GameIcon name="lock" size={15} />}
                    </span>
                    <span>
                      <strong>
                        <span className="sr-only">Capítulo {index + 1}: </span>
                        {chapter.title}
                        {isWon && <span className="sr-only"> (completado)</span>}
                      </strong>
                      <small>
                        {isOpen
                          ? `${chapter.victoryTarget} PV · ${describeRivals(chapter)} · ${BRIEFS[chapter.id].setting}`
                          : `Gana «${CAMPAIGN_CHAPTERS[index - 1].title}» para abrirlo`}
                      </small>
                    </span>
                  </button>
                  {isSelected && <p className="chapter-story">{BRIEFS[chapter.id].story}</p>}
                </li>
              );
            })}
          </ol>
          <CaptainPicker label="Tu Capitán" value={captainId} onChange={setCaptainId} />
        </div>
        <footer className="panel-foot">
          <button type="button" className="primary-cta-btn cta-roll" onClick={() => onStart(selectedId, captainId)}>
            {progress[selectedId] !== undefined ? 'Repetir' : 'Zarpar al'} capítulo {selectedNumber}
          </button>
        </footer>
      </div>
    </div>
  );
}
