import type { ResourceType } from '../core/types.ts';

export interface ResourceMeta {
  readonly type: ResourceType;
  readonly label: string;
  readonly shortLabel: string;
  readonly color: string;
  readonly bg: string;
  readonly border: string;
}

export const RESOURCE_META: Readonly<Record<ResourceType, ResourceMeta>> = {
  wood: {
    type: 'wood',
    label: 'Madera',
    shortLabel: 'Mad',
    color: '#4ade80',
    bg: 'rgba(22, 101, 52, 0.55)',
    border: 'rgba(74, 222, 128, 0.42)',
  },
  brick: {
    type: 'brick',
    label: 'Arcilla',
    shortLabel: 'Arc',
    color: '#fb923c',
    bg: 'rgba(154, 52, 18, 0.55)',
    border: 'rgba(251, 146, 60, 0.45)',
  },
  sheep: {
    type: 'sheep',
    label: 'Lana',
    shortLabel: 'Lan',
    color: '#bef264',
    bg: 'rgba(77, 124, 15, 0.55)',
    border: 'rgba(190, 242, 100, 0.42)',
  },
  wheat: {
    type: 'wheat',
    label: 'Trigo',
    shortLabel: 'Tri',
    color: '#facc15',
    bg: 'rgba(161, 98, 7, 0.55)',
    border: 'rgba(250, 204, 21, 0.45)',
  },
  ore: {
    type: 'ore',
    label: 'Mineral',
    shortLabel: 'Min',
    color: '#cbd5e1',
    bg: 'rgba(71, 85, 105, 0.6)',
    border: 'rgba(203, 213, 225, 0.42)',
  },
};

export const RESOURCE_ORDER: readonly ResourceType[] = [
  'wood',
  'brick',
  'sheep',
  'wheat',
  'ore',
];
