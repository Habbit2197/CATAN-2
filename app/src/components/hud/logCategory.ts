import type { GameIconName } from './GameIcons.tsx';
import { getT } from '../../i18n/index.ts';

export type LogCategory = 'roll' | 'build' | 'corsair' | 'trade' | 'card' | 'honour';

export const LOG_CATEGORIES: readonly {
  readonly id: LogCategory;
  readonly label: string;
  readonly icon: GameIconName;
}[] = [
  { id: 'roll', get label() { return getT().logCategories.roll; }, icon: 'dice' },
  { id: 'build', get label() { return getT().logCategories.build; }, icon: 'port' },
  { id: 'corsair', get label() { return getT().logCategories.corsair; }, icon: 'corsair' },
  { id: 'trade', get label() { return getT().logCategories.trade; }, icon: 'trade' },
  { id: 'card', get label() { return getT().logCategories.card; }, icon: 'card' },
  { id: 'honour', get label() { return getT().logCategories.honour; }, icon: 'trophy' },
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
