import { useState } from 'react';
import { CAPTAIN_ORDER, getCaptainDef } from '../../core/captains.ts';
import type { CaptainId } from '../../core/captains.ts';
import { getMissingMedal, readUnlockedAchievements } from '../../utils/achievements.ts';
import { playCardFlip, playUiTap } from '../../utils/soundEffects.ts';
import { GameCard } from '../GameCard.tsx';
import { GameIcon } from '../hud/GameIcons.tsx';

/** Locked captains can be tapped to read their ability and the medal that opens them. */
export function CaptainPicker({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: CaptainId;
  readonly onChange: (captainId: CaptainId) => void;
}) {
  const [unlocked] = useState(readUnlockedAchievements);
  const [inspected, setInspected] = useState<CaptainId | null>(null);
  const shown = inspected ?? value;
  const captain = getCaptainDef(shown);
  const shownMedal = inspected && getMissingMedal(inspected, unlocked);

  return (
    <div className="captain-picker" role="group" aria-label={label}>
      <span className="trade-label">{label}</span>
      <div className="captain-picker-row">
        {CAPTAIN_ORDER.map((id) => {
          const medal = getMissingMedal(id, unlocked);
          return (
            <div key={id} className="captain-slot">
              <GameCard
                variant="captain"
                captainId={id}
                size="sm"
                isActive={id === value}
                lockedHint={medal ? `Bloqueado: consigue la medalla ${medal.name}.` : undefined}
                onClick={() => {
                  if (medal) {
                    playUiTap();
                    setInspected(id);
                    return;
                  }
                  playCardFlip();
                  setInspected(null);
                  onChange(id);
                }}
              />
              {medal && (
                <span className="captain-lock" aria-hidden="true">
                  <GameIcon name="lock" size={13} />
                  {medal.name}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="captain-picker-ability" aria-live="polite">
        <strong>{captain.shortBadge}</strong> {captain.description}
        {shownMedal && (
          <span className="captain-requirement">
            {captain.name} se une a ti con la medalla «{shownMedal.name}»: {shownMedal.description}
          </span>
        )}
      </p>
    </div>
  );
}
