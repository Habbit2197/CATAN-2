import { useSyncExternalStore } from 'react';
import { isCampaignComplete } from '../core/campaign.ts';
import { readCampaignProgress } from './campaignProgress.ts';

/** Light over the archipelago. Purely visual: it changes nothing in the match. */
export type Ambience = 'day' | 'night';

const STORAGE_KEY = 'catan-ambience-v1';
const listeners = new Set<() => void>();

/** «Noche de Obsidiana» is the reward for completing the campaign. */
export function isNightUnlocked(): boolean {
  return isCampaignComplete(readCampaignProgress());
}

function readAmbience(): Ambience {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'night' && isNightUnlocked() ? 'night' : 'day';
  } catch {
    return 'day';
  }
}

let current: Ambience = typeof window === 'undefined' ? 'day' : readAmbience();

/** The stylesheet repaints sea, shores and windows from this attribute. */
function applyAmbience(): void {
  document.documentElement.dataset.ambience = current;
}
if (typeof document !== 'undefined') applyAmbience();

/** Night is ignored until it has been unlocked. */
export function setAmbience(next: Ambience): void {
  if (next === current || (next === 'night' && !isNightUnlocked())) return;
  current = next;
  applyAmbience();
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage restriction
  }
  for (const listener of listeners) listener();
}

export function getAmbience(): Ambience {
  return current;
}

export function useAmbience(): Ambience {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
