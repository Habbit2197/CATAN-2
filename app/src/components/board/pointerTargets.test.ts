import { describe, expect, it } from 'vitest';
import { DRAG_THRESHOLD_PX, isDragGesture, resolveClickTarget } from './pointerTargets.ts';
import type { HitTarget } from './pointerTargets.ts';

const vertex: HitTarget = { kind: 'vertex', id: 'v1', isLegal: true };
const edge: HitTarget = { kind: 'edge', id: 'e1', isLegal: false };
const hex: HitTarget = { kind: 'hex', id: 'h1', isLegal: false };

describe('isDragGesture', () => {
  it('tolerates the tremor of a click up to the threshold', () => {
    expect(isDragGesture(0, 0)).toBe(false);
    expect(isDragGesture(3, -4)).toBe(false);
    expect(isDragGesture(DRAG_THRESHOLD_PX, 0)).toBe(false);
  });

  it('starts dragging beyond it, in any direction', () => {
    expect(isDragGesture(-7, 0)).toBe(true);
    expect(isDragGesture(5, 5)).toBe(true);
  });
});

describe('resolveClickTarget', () => {
  it('recovers the pressed spot when the browser reports the click on the parent', () => {
    expect(resolveClickTarget([null, vertex, edge])).toBe(vertex);
  });

  it('prefers the legal spot, wherever the pointer was released', () => {
    expect(resolveClickTarget([null, hex, vertex])).toBe(vertex);
    expect(resolveClickTarget([hex, hex, vertex])).toBe(vertex);
  });

  it('falls back to the first spot when none is legal, and to null on open sea', () => {
    expect(resolveClickTarget([null, edge, hex])).toBe(edge);
    expect(resolveClickTarget([null, null, null])).toBeNull();
  });
});
