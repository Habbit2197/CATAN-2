import type { TideId } from '../../core/types.ts';
import type { GameIconName } from './GameIcons.tsx';

export const TIDE_ICONS: Readonly<Record<TideId, GameIconName>> = {
  calm: 'waves',
  trade_winds: 'wind',
  volcanic_fever: 'volcano',
  blockade: 'corsair',
};
