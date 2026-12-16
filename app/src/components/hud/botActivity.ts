import { CAPTAINS } from '../../core/captains.ts';
import { TERRAIN_LABELS } from '../../core/gameEngine.ts';
import { ENCLAVES } from '../../core/obsidianRules.ts';
import type { GameState } from '../../core/types.ts';
import type { GameIconName } from './GameIcons.tsx';

export interface BotActivity {
  /** Log id of the move, unique within a match. */
  readonly id: number;
  readonly name: string;
  readonly color: string;
  readonly icon: GameIconName;
  readonly text: string;
  /** Set when the captain's ability fired. */
  readonly accent?: string;
}

/**
 * What a bot visibly did between two consecutive states: built, traded or used its
 * captain. Compares public counters instead of parsing log prose. Opening placements
 * are skipped because they come in a quick burst.
 */
export function describeBotActivity(prev: GameState, next: GameState): BotActivity | null {
  const isSameMatch = next.nextLogId > prev.nextLogId;
  if (!isSameMatch || prev.phase === 'SETUP_ROUND_1' || prev.phase === 'SETUP_ROUND_2') {
    return null;
  }

  for (const player of next.players) {
    const before = prev.players.find((p) => p.id === player.id);
    if (!player.isBot || !before) continue;
    const base = { id: next.nextLogId, name: player.name.replace(' (IA)', ''), color: player.color };

    const ability = next.lastCaptainAbility;
    if (ability && ability.playerId === player.id && ability.id !== prev.lastCaptainAbility?.id) {
      return {
        ...base,
        icon: 'spark',
        text: ability.message,
        accent: CAPTAINS[ability.captainId].accentColor,
      };
    }
    const find = next.lastDiscovery;
    if (find && find.playerId === player.id && find.id !== prev.lastDiscovery?.id) {
      const names = find.hexIds.map((id) => TERRAIN_LABELS[next.board.hexesById[id].terrain]);
      return { ...base, icon: 'compass', text: `Descubre ${names.join(' y ')}` };
    }
    if (player.stats.citiesBuilt > before.stats.citiesBuilt) {
      const enclave = Object.entries(next.buildings).find(
        ([id, b]) => b.ownerId === player.id && b.enclave && prev.buildings[id]?.enclave !== b.enclave,
      )?.[1].enclave;
      return {
        ...base,
        icon: enclave ?? 'citadel',
        text: `Erige ${enclave ? ENCLAVES[enclave].withArticle : 'una Ciudadela'}`,
      };
    }
    if (player.stats.settlementsBuilt > before.stats.settlementsBuilt) {
      return { ...base, icon: 'port', text: 'Funda un Puerto' };
    }
    if (player.stats.roadsBuilt > before.stats.roadsBuilt) {
      return { ...base, icon: 'road', text: 'Traza una Ruta' };
    }
    if ((player.stats.shipsBuilt ?? 0) > (before.stats.shipsBuilt ?? 0)) {
      return { ...base, icon: 'ship', text: 'Bota un Navío' };
    }
    if (next.board.pirateHexId !== prev.board.pirateHexId && prev.players[prev.activePlayerIndex].id === player.id) {
      return { ...base, icon: 'ship', text: 'Mueve el Buque Corsario' };
    }
    if (player.tideTokens < before.tideTokens) {
      return { ...base, icon: 'trade', text: 'Canjea Fichas de Marea' };
    }
    if (player.stats.tradesMade > before.stats.tradesMade) {
      const partner = next.players.find(
        (p) =>
          p.id !== player.id &&
          (p.stats.playerTradesMade ?? 0) >
            (prev.players.find((q) => q.id === p.id)?.stats.playerTradesMade ?? 0),
      );
      return {
        ...base,
        icon: 'trade',
        text: partner ? `Comercia con ${partner.name.replace(' (IA)', '')}` : 'Comercia con la banca',
      };
    }
  }
  return null;
}
