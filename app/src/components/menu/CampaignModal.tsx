import { useEffect, useState } from 'react';
import {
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
import { CAMPAIGN_CHAPTERS } from '../../i18n/game.ts';
import { getT, useT } from '../../i18n/index.ts';

const describeRivals = ({ rivals }: CampaignChapter) =>
  rivals.length === 1 ? getT().campaign.oneRival : getT().campaign.rivals(rivals.length);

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
  const t = useT();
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
          <h2 id="campaign-title">{t.campaign.title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t.campaign.close} autoFocus>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="guide-body">
          <p className={`campaign-reward ${isComplete ? 'is-won' : ''}`}>
            <GameIcon name={isComplete ? 'moon' : 'lock'} size={18} />
            <span>
              <strong>
                {t.campaign.progress(completed, CAMPAIGN_CHAPTERS.length)}
              </strong>{' '}
              {isComplete
                ? t.campaign.complete
                : t.campaign.reward}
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
                        <span className="sr-only">{t.campaign.chapter(index + 1)} </span>
                        {chapter.title}
                        {isWon && <span className="sr-only"> {t.campaign.done}</span>}
                      </strong>
                      <small>
                        {isOpen
                          ? t.campaign.summary(chapter.victoryTarget, describeRivals(chapter), t.chapters[chapter.id].setting)
                          : t.campaign.locked(CAMPAIGN_CHAPTERS[index - 1].title)}
                      </small>
                    </span>
                  </button>
                  {isSelected && <p className="chapter-story">{t.chapters[chapter.id].story}</p>}
                </li>
              );
            })}
          </ol>
          <CaptainPicker label={t.campaign.yourCaptain} value={captainId} onChange={setCaptainId} />
        </div>
        <footer className="panel-foot">
          <button type="button" className="primary-cta-btn cta-roll" onClick={() => onStart(selectedId, captainId)}>
            {progress[selectedId] !== undefined ? t.campaign.replay(selectedNumber) : t.campaign.start(selectedNumber)}
          </button>
        </footer>
      </div>
    </div>
  );
}
