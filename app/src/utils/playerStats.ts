import { CAPTAIN_ORDER } from '../core/captains.ts';
import type { CaptainId } from '../core/captains.ts';

const STORAGE_KEY = 'catan-player-stats-v1';

export interface PlayerRecord {
  readonly played: number;
  readonly wins: number;
  readonly captainUses: Readonly<Partial<Record<CaptainId, number>>>;
  /** Last online match counted: rejoining a finished room must not count it twice. */
  readonly lastMatchId: string | null;
}

const EMPTY_RECORD: PlayerRecord = { played: 0, wins: 0, captainUses: {}, lastMatchId: null };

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
    const played = toCount(data.played);
    return {
      played,
      wins: Math.min(played, toCount(data.wins)),
      captainUses: Object.fromEntries(CAPTAIN_ORDER.map((id) => [id, toCount(uses[id])])),
      lastMatchId: typeof data.lastMatchId === 'string' ? data.lastMatchId : null,
    };
  } catch {
    return EMPTY_RECORD;
  }
}

/** Counts one finished match. `matchId` is null for local games, which never resume. */
export function recordFinishedMatch(match: {
  readonly captainId: CaptainId;
  readonly won: boolean;
  readonly matchId: string | null;
}): void {
  const prev = readPlayerRecord();
  if (match.matchId !== null && match.matchId === prev.lastMatchId) return;
  const next: PlayerRecord = {
    played: prev.played + 1,
    wins: prev.wins + (match.won ? 1 : 0),
    captainUses: {
      ...prev.captainUses,
      [match.captainId]: (prev.captainUses[match.captainId] ?? 0) + 1,
    },
    lastMatchId: match.matchId ?? prev.lastMatchId,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restriction
  }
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
