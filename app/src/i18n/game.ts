import * as campaign from '../core/campaign.ts';
import type { CampaignChapter, CampaignChapterId } from '../core/campaign.ts';
import * as captains from '../core/captains.ts';
import type { CaptainDef, CaptainId } from '../core/captains.ts';
import * as obsidian from '../core/obsidianRules.ts';
import type { EnclaveDef } from '../core/obsidianRules.ts';
import * as reactions from '../core/reactions.ts';
import type { ReactionId } from '../core/reactions.ts';
import * as teams from '../core/teams.ts';
import type { EnclaveType, TeamId, TerrainType, TideId } from '../core/types.ts';
import { getT } from './index.ts';

/**
 * The tables of `core/` as the player reads them: same names and shapes, with every text in the
 * language of the moment. `core/` keeps its own, which the server writes in the log.
 */

/** `base` with the properties of `getTexts()` in place of its own, looked up on every read. */
function localized<T extends object, K extends keyof T>(base: T, keys: readonly K[], getTexts: () => Pick<T, K>): T {
  const copy = { ...base };
  for (const key of keys) {
    Object.defineProperty(copy, key, { enumerable: true, get: () => getTexts()[key] });
  }
  return copy;
}

function mapRecord<K extends string, A, B>(record: Readonly<Record<K, A>>, map: (id: K, value: A) => B): Readonly<Record<K, B>> {
  return Object.fromEntries(
    (Object.entries(record) as [K, A][]).map(([id, value]) => [id, map(id, value)]),
  ) as Record<K, B>;
}

export const CAPTAINS: Readonly<Record<CaptainId, CaptainDef>> = mapRecord(captains.CAPTAINS, (id, def) =>
  localized(def, ['name', 'title', 'shortBadge', 'description'], () => getT().captains[id]),
);

export function getCaptainDef(id: CaptainId): CaptainDef {
  return CAPTAINS[id];
}

export const ENCLAVES: Readonly<Record<EnclaveType, EnclaveDef>> = mapRecord(obsidian.ENCLAVES, (id, def) =>
  localized(def, ['name', 'shortName', 'withArticle', 'effect'], () => getT().enclaves[id]),
);

export const TIDES: typeof obsidian.TIDES = mapRecord(obsidian.TIDES, (id: TideId, def) =>
  localized(def, ['name', 'effect'], () => getT().tides[id]),
);

export const TEAMS: typeof teams.TEAMS = mapRecord(teams.TEAMS, (id: TeamId, def) =>
  localized(def, ['name'], () => ({ name: getT().teams[id] })),
);

export const CAMPAIGN_CHAPTERS: readonly CampaignChapter[] = campaign.CAMPAIGN_CHAPTERS.map((chapter) =>
  localized(chapter, ['title'], () => ({ title: getT().chapters[chapter.id].title })),
);

const findChapter = (id: CampaignChapterId | undefined) => CAMPAIGN_CHAPTERS.find((chapter) => chapter.id === id);

export function getCampaignChapter(id: CampaignChapterId): CampaignChapter {
  return findChapter(id)!;
}

/** null after the last one. */
export function getNextChapter(id: CampaignChapterId): CampaignChapter | null {
  return findChapter(campaign.getNextChapter(id)?.id) ?? null;
}

export function getTerrainLabel(terrain: TerrainType): string {
  return getT().terrains[terrain];
}

export function getReactionText(id: ReactionId): string {
  return getT().reactions[id];
}

export const REACTION_IDS: readonly ReactionId[] = reactions.REACTIONS.map(({ id }) => id);
