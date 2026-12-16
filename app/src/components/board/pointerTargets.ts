/** Pixels the pointer may wander during a click before it counts as dragging the board. */
export const DRAG_THRESHOLD_PX = 6;

export function isDragGesture(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > DRAG_THRESHOLD_PX;
}

export interface HitTarget {
  readonly kind: 'hex' | 'edge' | 'vertex';
  readonly id: string;
  /** Building there, or moving the corsair there, is allowed right now. */
  readonly isLegal: boolean;
}

/**
 * Which spot a click meant. Pressing on one spot and releasing a pixel away on its neighbour
 * makes the browser report the click on their common parent, so the spots under the press and
 * the release count too. A legal one always wins.
 */
export function resolveClickTarget(
  candidates: readonly (HitTarget | null)[],
): HitTarget | null {
  return (
    candidates.find((target) => target?.isLegal) ??
    candidates.find((target) => target !== null) ??
    null
  );
}
