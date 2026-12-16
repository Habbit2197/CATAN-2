import { memo, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ResourceType } from '../../core/types.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import { RESOURCE_META } from '../resourceMeta.ts';

export interface ResourceFloatItem {
  readonly id: string;
  readonly vertexId: string;
  readonly resource: ResourceType;
  readonly amount: number;
  readonly color: string;
  /** True when the gain belongs to the viewer: the chip flies into their hand. */
  readonly toHud: boolean;
  readonly delayMs: number;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function findHudTarget(resource: ResourceType): Element | null {
  return (
    document.querySelector(`.player-hud .hud-card-${resource}`) ??
    document.querySelector('.player-hud')
  );
}

const FloatChip = memo(function FloatChip({
  item,
  anchorRef,
  onDone,
}: {
  readonly item: ResourceFloatItem;
  readonly anchorRef: RefObject<Element | null>;
  readonly onDone: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const anchor = anchorRef.current?.querySelector(
      `[data-vertex-hit="${CSS.escape(item.vertexId)}"]`,
    );
    if (!el || !anchor) {
      onDone(item.id);
      return;
    }
    const from = anchor.getBoundingClientRect();
    const startX = from.left + from.width / 2;
    const startY = from.top + from.height / 2;
    el.style.left = `${startX}px`;
    el.style.top = `${startY}px`;

    const reduced = prefersReducedMotion();
    const target = item.toHud && !reduced ? findHudTarget(item.resource) : null;
    let keyframes: Keyframe[];
    if (target) {
      const to = target.getBoundingClientRect();
      const dx = to.left + to.width / 2 - startX;
      const dy = to.top + to.height * 0.35 - startY;
      keyframes = [
        { transform: 'translate(-50%, -50%) translate(0, 0) scale(0.4)', opacity: 0 },
        { transform: 'translate(-50%, -50%) translate(0, -30px) scale(1.12)', opacity: 1, offset: 0.2 },
        { transform: 'translate(-50%, -50%) translate(0, -38px) scale(1)', opacity: 1, offset: 0.42 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(0.55)`, opacity: 0.9, offset: 0.94 },
        { transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px) scale(0.4)`, opacity: 0 },
      ];
    } else {
      keyframes = [
        { transform: 'translate(-50%, -50%) translate(0, 0) scale(0.5)', opacity: 0 },
        { transform: 'translate(-50%, -50%) translate(0, -26px) scale(1)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-50%, -50%) translate(0, -48px) scale(0.95)', opacity: 0 },
      ];
    }

    const animation = el.animate(keyframes, {
      duration: target ? 1250 : 1100,
      delay: item.delayMs,
      easing: 'cubic-bezier(0.45, 0, 0.25, 1)',
      fill: 'both',
    });
    animation.onfinish = () => {
      if (target) {
        // Little "landed in hand" bump on the matching card.
        target.animate(
          [{ scale: '1' }, { scale: '1.13', filter: 'brightness(1.35)' }, { scale: '1' }],
          { duration: 320, easing: 'ease-out' },
        );
      }
      onDone(item.id);
    };
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [anchorRef, item, onDone]);

  const meta = RESOURCE_META[item.resource];
  return (
    <div
      ref={ref}
      className="resource-float"
      style={{ borderColor: item.color, opacity: 0 }}
      aria-hidden="true"
    >
      <ResourceIcon resource={item.resource} size={16} />
      <strong>+{item.amount}</strong>
      <span>{meta.label}</span>
    </div>
  );
});

/** Fixed-position overlay; chips animate on the compositor via WAAPI transforms. */
export function ResourceFloats({
  items,
  anchorRef,
  onDone,
}: {
  readonly items: readonly ResourceFloatItem[];
  readonly anchorRef: RefObject<Element | null>;
  readonly onDone: (id: string) => void;
}) {
  if (items.length === 0 || typeof document === 'undefined') {
    return null;
  }
  return createPortal(
    <div className="resource-float-layer">
      {items.map((item) => (
        <FloatChip key={item.id} item={item} anchorRef={anchorRef} onDone={onDone} />
      ))}
    </div>,
    document.body,
  );
}
