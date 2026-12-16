import { CAPTAIN_ORDER } from '../core/captains.ts';
import type { CaptainId } from '../core/captains.ts';
import { FEAT_IDS, NO_FEATS } from './trophies.ts';
import type { FeatCounts } from './trophies.ts';

const STORAGE_KEY = 'catan-player-stats-v1';

export interface PlayerRecord {
  readonly played: number;
  readonly wins: number;
  readonly captainUses: Readonly<Partial<Record<CaptainId, number>>>;
  /** What the trophies count. */
  readonly feats: FeatCounts;
  /** Last online match counted: rejoining a finished room must not count it twice. */
  readonly lastMatchId: string | null;
}

export const EMPTY_RECORD: PlayerRecord = {
  played: 0,
  wins: 0,
  captainUses: {},
  feats: NO_FEATS,
  lastMatchId: null,
};

function toCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function readPlayerRecord(): PlayerRecord {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== 'object' || parsed === null) return EMPTY_RECORD;
    const data = parsed as Record<string, unknown>;
    const uses = (data.captainUses ?? {}) as Record<string, unknown>;
    // Absent in records kept before the trophies existed
    const feats = (data.feats ?? {}) as Record<string, unknown>;
    const played = toCount(data.played);
    return {
      played,
      wins: Math.min(played, toCount(data.wins)),
      captainUses: Object.fromEntries(CAPTAIN_ORDER.map((id) => [id, toCount(uses[id])])),
      feats: Object.fromEntries(FEAT_IDS.map((id) => [id, toCount(feats[id])])) as FeatCounts,
      lastMatchId: typeof data.lastMatchId === 'string' ? data.lastMatchId : null,
    };
  } catch {
    return EMPTY_RECORD;
  }
}

export function writePlayerRecord(record: PlayerRecord): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage restriction
  }
}

/** Counts one finished match. `matchId` is null for local games, which never resume. */
export function recordFinishedMatch(match: {
  readonly captainId: CaptainId;
  readonly won: boolean;
  readonly feats: FeatCounts;
  readonly matchId: string | null;
}): void {
  const prev = readPlayerRecord();
  if (match.matchId !== null && match.matchId === prev.lastMatchId) return;
  writePlayerRecord({
    played: prev.played + 1,
    wins: prev.wins + (match.won ? 1 : 0),
    captainUses: {
      ...prev.captainUses,
      [match.captainId]: (prev.captainUses[match.captainId] ?? 0) + 1,
    },
    feats: Object.fromEntries(
      FEAT_IDS.map((id) => [id, prev.feats[id] + match.feats[id]]),
    ) as FeatCounts,
    lastMatchId: match.matchId ?? prev.lastMatchId,
  });
}

export function getFavouriteCaptain(record: PlayerRecord): CaptainId | null {
  let best: CaptainId | null = null;
  let bestUses = 0;
  for (const id of CAPTAIN_ORDER) {
    const uses = record.captainUses[id] ?? 0;
    if (uses > bestUses) {
      best = id;
      bestUses = uses;
    }
  }
  return best;
}
