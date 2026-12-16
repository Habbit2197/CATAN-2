import { memo, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ResourceType } from '../../core/types.ts';
import { ResourceIcon } from '../ResourceIcon.tsx';
import { RESOURCE_META } from '../resourceMeta.ts';

/** Label rising over a port that has just produced. */
export interface ResourceFloatItem {
  readonly id: string;
  readonly vertexId: string;
  readonly resource: ResourceType;
  readonly amount: number;
  readonly color: string;
  readonly delayMs: number;
}

/** One resource flying from the hex that produced it to whoever collects it. */
export interface ResourceFlightItem {
  readonly id: string;
  readonly hexId: string;
  readonly resource: ResourceType;
  readonly color: string;
  readonly ownerId: string;
  /** The viewer's resources land on their cards; the rivals', on their score chip. */
  readonly toHand: boolean;
  readonly delayMs: number;
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function findFlightTarget(item: ResourceFlightItem): Element | null {
  const chip = document.querySelector(`[data-player-chip="${CSS.escape(item.ownerId)}"]`);
  return item.toHand
    ? (document.querySelector(`.player-hud .hud-card-${item.resource}`) ?? chip)
    : chip;
}

const FLIGHT_MS = 950;

const FlightToken = memo(function FlightToken({
  item,
  anchorRef,
  onDone,
}: {
  readonly item: ResourceFlightItem;
  readonly anchorRef: RefObject<Element | null>;
  readonly onDone: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const hex = anchorRef.current?.querySelector(
      `[data-hit-kind="hex"][data-hit-id="${CSS.escape(item.hexId)}"]`,
    );
    const target = findFlightTarget(item);
    if (!el || !hex || !target || prefersReducedMotion()) {
      onDone(item.id);
      return;
    }
    const from = hex.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const startX = from.left + from.width / 2;
    const startY = from.top + from.height / 2;
    el.style.left = `${startX}px`;
    el.style.top = `${startY}px`;
    const dx = to.left + to.width / 2 - startX;
    const dy = to.top + to.height * (item.toHand ? 0.35 : 0.5) - startY;
    // Each token leaves the hex in its own direction, then curves to the target
    const angle = (Number.parseInt(item.id.split(':').at(-1) ?? '0', 10) * 137.5 * Math.PI) / 180;
    const popX = Math.cos(angle) * 20;
    const popY = Math.sin(angle) * 12 - 24;
    const at = (x: number, y: number, rest: string) =>
      `translate(-50%, -50%) translate(${x}px, ${y}px) ${rest}`;

    const animation = el.animate(
      [
        { transform: at(0, 0, 'rotate(-40deg) scale(0.2)'), opacity: 0, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.3)' },
        { transform: at(popX, popY, 'rotate(0deg) scale(1.15)'), opacity: 1, offset: 0.3, easing: 'cubic-bezier(0.5, 0, 0.75, 0.6)' },
        { transform: at(popX + (dx - popX) * 0.45, popY + (dy - popY) * 0.35, 'rotate(120deg) scale(1)'), opacity: 1, offset: 0.65, easing: 'cubic-bezier(0.3, 0.4, 0.6, 1)' },
        { transform: at(dx, dy, 'rotate(360deg) scale(0.6)'), opacity: 1, offset: 0.96 },
        { transform: at(dx, dy, 'rotate(360deg) scale(0.4)'), opacity: 0 },
      ],
      { duration: FLIGHT_MS, delay: item.delayMs, fill: 'both' },
    );
    animation.onfinish = () => {
      target.animate(
        [{ scale: '1' }, { scale: '1.1', filter: 'brightness(1.35)' }, { scale: '1' }],
        { duration: 280, easing: 'ease-out' },
      );
      onDone(item.id);
    };
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [anchorRef, item, onDone]);

  return (
    <div ref={ref} className="resource-flight" style={{ borderColor: item.color, opacity: 0 }}>
      <ResourceIcon resource={item.resource} size={18} />
    </div>
  );
});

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

    const animation = el.animate(
      [
        { transform: 'translate(-50%, -50%) translate(0, 0) scale(0.5)', opacity: 0 },
        { transform: 'translate(-50%, -50%) translate(0, -26px) scale(1)', opacity: 1, offset: 0.25 },
        { transform: 'translate(-50%, -50%) translate(0, -48px) scale(0.95)', opacity: 0 },
      ],
      {
        duration: 1100,
        delay: item.delayMs,
        easing: 'cubic-bezier(0.45, 0, 0.25, 1)',
        fill: 'both',
      },
    );
    animation.onfinish = () => onDone(item.id);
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

/** Fixed-position overlay; everything animates on the compositor via WAAPI transforms. */
export function ResourceFloats({
  items,
  flights,
  anchorRef,
  onDone,
  onFlightDone,
}: {
  readonly items: readonly ResourceFloatItem[];
  readonly flights: readonly ResourceFlightItem[];
  readonly anchorRef: RefObject<Element | null>;
  readonly onDone: (id: string) => void;
  readonly onFlightDone: (id: string) => void;
}) {
  if ((items.length === 0 && flights.length === 0) || typeof document === 'undefined') {
    return null;
  }
  return createPortal(
    <div className="resource-float-layer" aria-hidden="true">
      {items.map((item) => (
        <FloatChip key={item.id} item={item} anchorRef={anchorRef} onDone={onDone} />
      ))}
      {flights.map((item) => (
        <FlightToken key={item.id} item={item} anchorRef={anchorRef} onDone={onFlightDone} />
      ))}
    </div>,
    document.body,
  );
}
