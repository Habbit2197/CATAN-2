import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_CHAPTERS } from '../core/campaign.ts';

const store = new Map<string, string>();
const root = { dataset: {} as Record<string, string> };

/** Both modules read the storage when they load. */
async function load() {
  vi.resetModules();
  return { ...(await import('./campaignProgress.ts')), ...(await import('./ambience.ts')) };
}

beforeEach(() => {
  store.clear();
  root.dataset = {};
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    },
  });
  vi.stubGlobal('document', { documentElement: root });
});
afterEach(() => vi.unstubAllGlobals());

describe('stored campaign', () => {
  it('remembers the chapters won and survives corrupt storage', async () => {
    const { readCampaignProgress, recordChapterWin } = await load();
    recordChapterWin('landing');
    recordChapterWin('throne');
    expect(Object.keys(readCampaignProgress())).toEqual(['landing']);
    store.set('catan-campaign-v1', '{oops');
    expect(readCampaignProgress()).toEqual({});
  });

  it('lights «Noche de Obsidiana» only once the six chapters are won', async () => {
    const { isNightUnlocked, recordChapterWin, setAmbience } = await load();
    expect(root.dataset.ambience).toBe('day');
    for (const { id } of CAMPAIGN_CHAPTERS) {
      setAmbience('night');
      expect(root.dataset.ambience).toBe('day');
      expect(isNightUnlocked()).toBe(false);
      recordChapterWin(id);
    }
    setAmbience('night');
    expect(root.dataset.ambience).toBe('night');

    // It comes back on the next visit, unless the campaign is no longer there
    await load();
    expect(root.dataset.ambience).toBe('night');
    store.delete('catan-campaign-v1');
    await load();
    expect(root.dataset.ambience).toBe('day');
  });
});
