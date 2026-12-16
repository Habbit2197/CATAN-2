import type { ResourceType } from '../core/types.ts';
import { getT } from '../i18n/index.ts';

export interface ResourceMeta {
  readonly type: ResourceType;
  readonly label: string;
  readonly terrainLabel: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly accentDark: string;
  readonly bg: string;
  readonly border: string;
}

export const RESOURCE_META: Readonly<Record<ResourceType, ResourceMeta>> = {
  wood: {
    type: 'wood',
    get label() { return getT().resources.wood; },
    get terrainLabel() { return getT().resources.jungle; },
    get shortLabel() { return getT().resources.wood; },
    color: '#34d399',
    accentDark: '#064e3b',
    bg: 'rgba(6, 78, 59, 0.72)',
    border: 'rgba(52, 211, 153, 0.45)',
  },
  brick: {
    type: 'brick',
    get label() { return getT().resources.brick; },
    get terrainLabel() { return getT().resources.quarry; },
    get shortLabel() { return getT().resources.brickShort; },
    color: '#fb923c',
    accentDark: '#7c2d12',
    bg: 'rgba(124, 45, 18, 0.72)',
    border: 'rgba(251, 146, 60, 0.48)',
  },
  sheep: {
    type: 'sheep',
    get label() { return getT().resources.sheep; },
    get terrainLabel() { return getT().resources.meadow; },
    get shortLabel() { return getT().resources.sheep; },
    color: '#a3e635',
    accentDark: '#365314',
    bg: 'rgba(63, 98, 18, 0.7)',
    border: 'rgba(163, 230, 53, 0.45)',
  },
  wheat: {
    type: 'wheat',
    get label() { return getT().resources.wheat; },
    get terrainLabel() { return getT().resources.plantation; },
    get shortLabel() { return getT().resources.wheat; },
    color: '#fbbf24',
    accentDark: '#78350f',
    bg: 'rgba(146, 64, 14, 0.72)',
    border: 'rgba(251, 191, 36, 0.48)',
  },
  ore: {
    type: 'ore',
    get label() { return getT().resources.ore; },
    get terrainLabel() { return getT().resources.volcano; },
    get shortLabel() { return getT().resources.oreShort; },
    color: '#c4b5fd',
    accentDark: '#2e1065',
    bg: 'rgba(59, 41, 94, 0.76)',
    border: 'rgba(196, 181, 253, 0.46)',
  },
};

export const RESOURCE_ORDER: readonly ResourceType[] = [
  'wood',
  'brick',
  'sheep',
  'wheat',
  'ore',
];
