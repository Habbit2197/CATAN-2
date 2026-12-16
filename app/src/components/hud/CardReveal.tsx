import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GameCard } from '../GameCard.tsx';
import type { ManeuverKind } from '../GameCard.tsx';
import type { PlayedCard, RevealedCardType } from './playedCard.ts';

const REVEAL_MS = 1900;

const FACES: Readonly<Record<RevealedCardType, { readonly kind: ManeuverKind; readonly name: string }>> = {
  knight: { kind: 'corsair', name: 'Vigía' },
  monopoly: { kind: 'monopoly', name: 'Monopolio' },
  year_of_plenty: { kind: 'chart', name: 'Abundancia' },
};

/** A played card turns over in front of everyone. Render with `key={card.id}`. */
export function CardReveal({ card, onDone }: { readonly card: PlayedCard; readonly onDone: () => void }) {
  const [isFlipped, setIsFlipped] = useState(false);
  useEffect(() => {
    const flip = window.setTimeout(() => setIsFlipped(true), 220);
    const end = window.setTimeout(onDone, REVEAL_MS);
    return () => {
      window.clearTimeout(flip);
      window.clearTimeout(end);
    };
  }, [onDone]);

  const face = FACES[card.type];
  return createPortal(
    <div className="card-reveal" style={{ '--chip-color': card.playerColor } as React.CSSProperties}>
      <div className="card-reveal-card" inert>
        <GameCard variant="maneuver" maneuverKind={face.kind} flipped={isFlipped} size="lg" />
      </div>
      <div className="card-reveal-caption" role="status">
        <strong>
          {card.playerName} juega {face.name}
        </strong>
        {card.detail && <small>{card.detail}</small>}
      </div>
    </div>,
    document.body,
  );
}
