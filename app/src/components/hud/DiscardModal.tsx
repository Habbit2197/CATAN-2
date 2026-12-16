import { useState } from 'react';
import { decideBotDiscard } from '../../core/botPlayer.ts';
import { createEmptyHand, getTotalResourceCards } from '../../core/gameEngine.ts';
import type { GameState, PlayerState, ResourceHand, ResourceType } from '../../core/types.ts';
import { GameCard } from '../GameCard.tsx';
import { RESOURCE_META, RESOURCE_ORDER } from '../resourceMeta.ts';
import { GameIcon } from './GameIcons.tsx';
import { useT } from '../../i18n/index.ts';

/**
 * Multi-card discard after a 7: tap a card to move one copy to the discard
 * pile, tap the pile chip to take it back. Confirm unlocks at exactly `owed`.
 */
export function DiscardModal({
  state,
  player,
  owed,
  onConfirm,
}: {
  readonly state: GameState;
  readonly player: PlayerState;
  readonly owed: number;
  readonly onConfirm: (discard: ResourceHand) => void;
}) {
  const t = useT();
  const [selection, setSelection] = useState<Record<ResourceType, number>>(() => ({
    ...createEmptyHand(),
  }));
  const picked = getTotalResourceCards(selection);
  const remaining = owed - picked;

  const add = (res: ResourceType) => {
    if (remaining <= 0 || selection[res] >= player.resources[res]) return;
    setSelection((prev) => ({ ...prev, [res]: prev[res] + 1 }));
  };
  const remove = (res: ResourceType) => {
    if (selection[res] <= 0) return;
    setSelection((prev) => ({ ...prev, [res]: prev[res] - 1 }));
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card discard-modal" role="dialog" aria-modal="true" aria-label={t.discard.label}>
        <div className="modal-header">
          <h2>
            <GameIcon name="discard" size={18} /> {t.discard.title}
          </h2>
          <span className={`discard-counter ${remaining === 0 ? 'is-done' : ''}`}>
            {picked}/{owed}
          </span>
        </div>
        <p className="modal-desc">
          {t.discard.have(player.name, getTotalResourceCards(player.resources))}{' '}
          <strong>{owed}</strong> {t.discard.half}
        </p>

        <div className="discard-hand">
          {RESOURCE_ORDER.map((res) => {
            const left = player.resources[res] - selection[res];
            return (
              <GameCard
                key={res}
                variant="resource"
                resource={res}
                count={left}
                size="sm"
                className={left === 0 || remaining === 0 ? 'is-muted' : ''}
                onClick={() => add(res)}
              />
            );
          })}
        </div>

        <div className="discard-pile" aria-live="polite">
          {picked === 0 ? (
            <span className="discard-empty">{t.discard.empty}</span>
          ) : (
            RESOURCE_ORDER.filter((res) => selection[res] > 0).map((res) => (
              <button
                key={res}
                type="button"
                className="discard-chip"
                style={{ borderColor: RESOURCE_META[res].border }}
                onClick={() => remove(res)}
                aria-label={t.discard.giveBack(RESOURCE_META[res].label)}
              >
                {RESOURCE_META[res].shortLabel} ×{selection[res]}
                <span aria-hidden="true">↺</span>
              </button>
            ))
          )}
        </div>

        <div className="victory-actions">
          <button
            type="button"
            className="primary-cta-btn cta-roll"
            disabled={remaining !== 0}
            onClick={() => onConfirm(selection)}
          >
            {remaining === 0 ? t.discard.confirm(owed) : t.discard.more(remaining)}
          </button>
          <button
            type="button"
            className="top-btn victory-secondary-btn"
            onClick={() => setSelection({ ...decideBotDiscard(state, player.id) })}
            title={t.discard.suggestTitle}
          >
            {t.discard.suggest}
          </button>
        </div>
      </div>
    </div>
  );
}
