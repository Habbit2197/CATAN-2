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
  [/^tiró/i, 'roll'],
  [/^(jugó|adquirió)/i, 'card'],
  [/gana la partida|^(reclama|pierde|obtiene)/i, 'honour'],
  [/^(fundó|trazó|erigió|amplió|descubrió)/i, 'build'],
  [/corsario|robó|robar|^descartó/i, 'corsair'],
  [/intercamb|canjeó|oferta|contraofertó/i, 'trade'],
];

/** null for entries that only mark time: the start of the match and the end of a turn. */
export function getLogCategory(message: string): LogCategory | null {
  return RULES.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}
