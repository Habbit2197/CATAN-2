import type { GameState } from '../../core/types.ts';
import type { GameIconName } from './GameIcons.tsx';
import { CAPTAINS, ENCLAVES, getTerrainLabel } from '../../i18n/game.ts';
import { getT } from '../../i18n/index.ts';
import { localizeMessage } from '../../i18n/messages.ts';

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
  const t = getT();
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
        text: localizeMessage(ability.message),
        accent: CAPTAINS[ability.captainId].accentColor,
      };
    }
    const find = next.lastDiscovery;
    if (find && find.playerId === player.id && find.id !== prev.lastDiscovery?.id) {
      const names = find.hexIds.map((id) => getTerrainLabel(next.board.hexesById[id].terrain));
      return { ...base, icon: 'compass', text: t.botActivity.discovers(names.join(t.app.and)) };
    }
    if (player.stats.citiesBuilt > before.stats.citiesBuilt) {
      const enclave = Object.entries(next.buildings).find(
        ([id, b]) => b.ownerId === player.id && b.enclave && prev.buildings[id]?.enclave !== b.enclave,
      )?.[1].enclave;
      return {
        ...base,
        icon: enclave ?? 'citadel',
        text: t.botActivity.raises(enclave ? ENCLAVES[enclave].withArticle : t.botActivity.aCitadel),
      };
    }
    if (player.stats.settlementsBuilt > before.stats.settlementsBuilt) {
      return { ...base, icon: 'port', text: t.botActivity.port };
    }
    if (player.stats.roadsBuilt > before.stats.roadsBuilt) {
      return { ...base, icon: 'road', text: t.botActivity.route };
    }
    if ((player.stats.shipsBuilt ?? 0) > (before.stats.shipsBuilt ?? 0)) {
      return { ...base, icon: 'ship', text: t.botActivity.ship };
    }
    if (next.board.pirateHexId !== prev.board.pirateHexId && prev.players[prev.activePlayerIndex].id === player.id) {
      return { ...base, icon: 'ship', text: t.botActivity.pirate };
    }
    if (player.tideTokens < before.tideTokens) {
      return { ...base, icon: 'trade', text: t.botActivity.tide };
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
        text: partner ? t.botActivity.tradePlayer(partner.name.replace(' (IA)', '')) : t.botActivity.tradeBank,
      };
    }
  }
  return null;
}
