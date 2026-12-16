import { CAPTAIN_ORDER, getCaptainDef } from '../../core/captains.ts';
import type { CaptainId } from '../../core/captains.ts';
import { playCardFlip } from '../../utils/soundEffects.ts';
import { GameCard } from '../GameCard.tsx';

export function CaptainPicker({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: CaptainId;
  readonly onChange: (captainId: CaptainId) => void;
}) {
  const captain = getCaptainDef(value);
  return (
    <div className="captain-picker" role="group" aria-label={label}>
      <span className="trade-label">{label}</span>
      <div className="captain-picker-row">
        {CAPTAIN_ORDER.map((id) => (
          <GameCard
            key={id}
            variant="captain"
            captainId={id}
            size="sm"
            isActive={id === value}
            onClick={() => {
              playCardFlip();
              onChange(id);
            }}
          />
        ))}
      </div>
      <p className="captain-picker-ability" aria-live="polite">
        <strong>{captain.shortBadge}</strong> {captain.description}
      </p>
    </div>
  );
}
