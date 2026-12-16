import type { GameIconName } from './GameIcons.tsx';

export type LogCategory = 'roll' | 'build' | 'corsair' | 'trade' | 'card' | 'honour';

export const LOG_CATEGORIES: readonly {
  readonly id: LogCategory;
  readonly label: string;
  readonly icon: GameIconName;
}[] = [
  { id: 'roll', label: 'Tiradas', icon: 'dice' },
  { id: 'build', label: 'Obras', icon: 'port' },
  { id: 'corsair', label: 'Corsario', icon: 'corsair' },
  { id: 'trade', label: 'Comercio', icon: 'trade' },
  { id: 'card', label: 'Cartas', icon: 'card' },
  { id: 'honour', label: 'Títulos', icon: 'trophy' },
];

/** The verb that opens each engine message decides; the first match wins. */
const RULES: readonly (readonly [RegExp, LogCategory])[] = [
  [/^(tiró|eligió)/i, 'roll'],
  [/^(jugó|adquirió)/i, 'card'],
  [/gana la partida|^(reclama|pierde|obtiene)/i, 'honour'],
  [/^(fundó|trazó|botó|erigió|amplió|descubrió)/i, 'build'],
  [/corsario|robó|robar|^descartó/i, 'corsair'],
  [/^cedió|intercamb|canjeó|oferta|contraofertó/i, 'trade'],
];

/** null for entries that only mark time: the start of the match, changes of turn and tides. */
export function getLogCategory(message: string): LogCategory | null {
  // One of the tides is named after the corsairs
  if (/^cambia la marea/i.test(message)) return null;
  return RULES.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}
