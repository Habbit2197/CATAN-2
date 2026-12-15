/**
 * Asymmetric Captain definitions and passive abilities.
 * Pure TypeScript with zero UI or DOM dependencies.
 */

export type CaptainId = 'cartographer' | 'merchant' | 'forger' | 'lookout';

export interface CaptainDef {
  readonly id: CaptainId;
  readonly name: string;
  readonly title: string;
  readonly shortBadge: string;
  readonly description: string;
  readonly accentColor: string;
}

export const CAPTAIN_ORDER: readonly CaptainId[] = [
  'cartographer',
  'merchant',
  'forger',
  'lookout',
];

export const CAPTAINS: Readonly<Record<CaptainId, CaptainDef>> = {
  cartographer: {
    id: 'cartographer',
    name: 'La Cartógrafa',
    title: 'Maestra de Rutas',
    shortBadge: '1ª Ruta -1',
    description:
      'Tu primera Ruta Marítima en fase de acción cuesta 1 recurso menos (elige Teca o Piedra Volcánica).',
    accentColor: '#38bdf8',
  },
  merchant: {
    id: 'merchant',
    name: 'El Mercader',
    title: 'Señor de Flotas',
    shortBadge: 'Banca 3:1',
    description:
      'Tus intercambios genéricos con la banca son siempre 3:1 desde el inicio de la partida.',
    accentColor: '#fbbf24',
  },
  forger: {
    id: 'forger',
    name: 'El Forjador',
    title: 'Maestro de Obsidiana',
    shortBadge: 'Ciudadela -1 Obs.',
    description:
      'Una vez por partida, mejorar un Puerto a Ciudadela cuesta 1 de Obsidiana menos.',
    accentColor: '#c4b5fd',
  },
  lookout: {
    id: 'lookout',
    name: 'El Vigía',
    title: 'Ojo del Corsario',
    shortBadge: 'Robo dirigido',
    description:
      'Al mover el Corsario (por 7 o carta de Vigía), eliges qué recurso específico robar al rival.',
    accentColor: '#fb7185',
  },
};

export function getCaptainDef(id: CaptainId): CaptainDef {
  return CAPTAINS[id];
}
