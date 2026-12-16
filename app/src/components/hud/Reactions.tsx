import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { REACTION_COOLDOWN_MS } from '../../core/reactions.ts';
import type { ReactionId } from '../../core/reactions.ts';
import { playUiTap } from '../../utils/soundEffects.ts';
import { GameIcon } from './GameIcons.tsx';
import { REACTION_IDS, getReactionText } from '../../i18n/game.ts';
import { useT } from '../../i18n/index.ts';

/** Button with the six quick messages. */
export function ReactionPicker({
  disabled,
  onSend,
}: {
  readonly disabled: boolean;
  readonly onSend: (reactionId: ReactionId) => void;
}) {
  const t = useT();
  const [isOpen, setIsOpen] = useState(false);
  const [isResting, setIsResting] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isResting) return;
    const timer = window.setTimeout(() => setIsResting(false), REACTION_COOLDOWN_MS);
    return () => window.clearTimeout(timer);
  }, [isResting]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div className="reaction-picker" ref={rootRef}>
      <button
        type="button"
        className={`reaction-toggle ${isOpen ? 'is-active' : ''}`}
        aria-expanded={isOpen}
        aria-label={t.reactionMenu.label}
        title={t.reactionMenu.title}
        disabled={disabled || isResting}
        onClick={() => {
          playUiTap();
          setIsOpen((prev) => !prev);
        }}
      >
        <GameIcon name="speech" size={20} />
      </button>
      {isOpen && (
        <div className="reaction-menu" role="group" aria-label={t.reactionMenu.choose}>
          {REACTION_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                playUiTap();
                onSend(id);
                setIsOpen(false);
                setIsResting(true);
              }}
            >
              {getReactionText(id)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Speech bubble under the sender's chip. Outside the scoreboard, whose strip clips. */
export function ReactionBubble({
  playerId,
  playerName,
  reactionId,
  color,
}: {
  readonly playerId: string;
  readonly playerName: string;
  readonly reactionId: ReactionId;
  readonly color: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      const chip = document.querySelector(`[data-player-chip="${CSS.escape(playerId)}"]`);
      if (!el || !chip) return;
      const box = chip.getBoundingClientRect();
      // As wide as the chip, so that neighbours talking at once do not overlap
      el.style.left = `${Math.max(4, Math.min(box.left, window.innerWidth - box.width - 4))}px`;
      el.style.top = `${box.bottom + 5}px`;
      el.style.width = `${box.width}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [playerId]);

  return createPortal(
    <div
      ref={ref}
      className="reaction-bubble"
      role="status"
      style={{ '--chip-color': color } as React.CSSProperties}
    >
      <span className="sr-only">{playerName}: </span>
      {getReactionText(reactionId)}
    </div>,
    document.body,
  );
}
