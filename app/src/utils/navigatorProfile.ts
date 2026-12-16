import { readUnlockedAchievements } from './achievements.ts';
import { readCampaignProgress } from './campaignProgress.ts';
import { readPlayerRecord } from './playerStats.ts';
import { summarizeNavigator, TROPHIES } from './trophies.ts';
import type { NavigatorData, NavigatorSummary, TrophyId } from './trophies.ts';

const STORAGE_KEY = 'kharos-navigator-v1';
/** Same as the name fields of the menu and the server. */
export const MAX_NAME_LENGTH = 16;

/** How the player presents themselves. Their progress is kept apart, by the match. */
export interface NavigatorProfile {
  /** Empty until they choose one. */
  readonly name: string;
  /** Trophy whose title is worn; null shows the rank alone. */
  readonly titleId: TrophyId | null;
}

export const EMPTY_PROFILE: NavigatorProfile = { name: '', titleId: null };

/** Drops what cannot be seen and cuts by characters, never in the middle of one. */
export function cleanName(name: string): string {
  return Array.from(name.replace(/\p{C}/gu, ''))
    .reduce((kept, char) => (kept.length + char.length > MAX_NAME_LENGTH ? kept : kept + char), '');
}

export function readNavigatorProfile(): NavigatorProfile {
  try {
    const data = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null') as Record<string, unknown> | null;
    return {
      name: typeof data?.name === 'string' ? cleanName(data.name).trim() : '',
      titleId: TROPHIES.find(({ id }) => id === data?.titleId)?.id ?? null,
    };
  } catch {
    return EMPTY_PROFILE;
  }
}

export function writeNavigatorProfile(profile: NavigatorProfile): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage restriction
  }
}

export function readNavigatorData(): NavigatorData {
  return {
    record: readPlayerRecord(),
    medals: readUnlockedAchievements(),
    campaign: readCampaignProgress(),
  };
}

export function readNavigatorSummary(): NavigatorSummary {
  return summarizeNavigator(readNavigatorData());
}

/** The title worn, or null without one or while it is still locked. */
export function getWornTitle(profile: NavigatorProfile, summary: NavigatorSummary): string | null {
  const standing = summary.trophies.find(({ trophy }) => trophy.id === profile.titleId);
  return standing?.hasTitle ? standing.trophy.title : null;
}
