import type { ResourceType } from '../core/types.ts';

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
    label: 'Teca',
    terrainLabel: 'Selva',
    shortLabel: 'Teca',
    color: '#34d399',
    accentDark: '#064e3b',
    bg: 'rgba(6, 78, 59, 0.72)',
    border: 'rgba(52, 211, 153, 0.45)',
  },
  brick: {
    type: 'brick',
    label: 'Piedra Volcánica',
    terrainLabel: 'Cantera',
    shortLabel: 'Piedra',
    color: '#fb923c',
    accentDark: '#7c2d12',
    bg: 'rgba(124, 45, 18, 0.72)',
    border: 'rgba(251, 146, 60, 0.48)',
  },
  sheep: {
    type: 'sheep',
    label: 'Cáñamo',
    terrainLabel: 'Pradera',
    shortLabel: 'Cáñamo',
    color: '#a3e635',
    accentDark: '#365314',
    bg: 'rgba(63, 98, 18, 0.7)',
    border: 'rgba(163, 230, 53, 0.45)',
  },
  wheat: {
    type: 'wheat',
    label: 'Especias',
    terrainLabel: 'Plantación',
    shortLabel: 'Especias',
    color: '#fbbf24',
    accentDark: '#78350f',
    bg: 'rgba(146, 64, 14, 0.72)',
    border: 'rgba(251, 191, 36, 0.48)',
  },
  ore: {
    type: 'ore',
    label: 'Obsidiana',
    terrainLabel: 'Volcán',
    shortLabel: 'Obsid.',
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
