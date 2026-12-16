import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMPAIGN_CHAPTERS, isCampaignComplete } from '../core/campaign.ts';
import { CAPTAIN_ORDER } from '../core/captains.ts';
import { ACHIEVEMENTS, readUnlockedAchievements } from './achievements.ts';
import { readCampaignProgress } from './campaignProgress.ts';
import {
  createNavigatorCode,
  decodeNavigatorCode,
  encodeNavigatorCode,
  importNavigator,
  mergeNavigators,
} from './navigatorCode.ts';
import type { NavigatorExport } from './navigatorCode.ts';
import {
  cleanName,
  EMPTY_PROFILE,
  getWornTitle,
  readNavigatorProfile,
  readNavigatorSummary,
} from './navigatorProfile.ts';
import { EMPTY_RECORD, readPlayerRecord } from './playerStats.ts';
import { FEAT_IDS, NO_FEATS, summarizeNavigator } from './trophies.ts';
import type { FeatCounts } from './trophies.ts';

const DAY_MS = 86_400_000;
const WON_AT = Date.UTC(2026, 11, 16, 20, 30);
const all = <K extends string>(ids: readonly K[], value: (i: number) => number) =>
  Object.fromEntries(ids.map((id, i) => [id, value(i)])) as Record<K, number>;

const veteran: NavigatorExport = {
  record: {
    played: 321,
    wins: 144,
    captainUses: all(CAPTAIN_ORDER, (i) => 10 + i * 50),
    feats: all(FEAT_IDS, (i) => 1 + i * 37) as FeatCounts,
    lastMatchId: null,
  },
  medals: all(ACHIEVEMENTS.map(({ id }) => id), (i) => WON_AT + i * DAY_MS),
  campaign: all(CAMPAIGN_CHAPTERS.map(({ id }) => id), (i) => WON_AT - i * DAY_MS),
  profile: { name: 'Íñigo Ñandú ⚓', titleId: 'campaign' },
};
const rookie: NavigatorExport = { record: EMPTY_RECORD, medals: {}, campaign: {}, profile: EMPTY_PROFILE };

function decoded(code: string): NavigatorExport {
  const result = decodeNavigatorCode(code);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}
const dayOf = (dates: object) => Object.entries(dates).map(([id, at]) => [id, Math.floor(at / DAY_MS)]);

describe('Código de Navegante', () => {
  it('brings back every count, name, title and date', () => {
    const copy = decoded(encodeNavigatorCode(veteran));
    expect(copy.record).toEqual(veteran.record);
    expect(copy.profile).toEqual(veteran.profile);
    expect(dayOf(copy.medals)).toEqual(dayOf(veteran.medals));
    expect(dayOf(copy.campaign)).toEqual(dayOf(veteran.campaign));
    // Same trophies, rank and XP on the other device
    expect(summarizeNavigator(copy)).toEqual(summarizeNavigator(veteran));
  });

  it('works for someone who has not played yet', () => {
    const copy = decoded(encodeNavigatorCode(rookie));
    expect(copy).toMatchObject({ record: { played: 0, wins: 0, feats: NO_FEATS }, medals: {}, campaign: {} });
    expect(copy.profile).toEqual(EMPTY_PROFILE);
  });

  it('is compact and safe to send in a message', () => {
    const code = encodeNavigatorCode(veteran);
    expect(code).toMatch(/^KHAROS1-[\w-]+$/);
    expect(code.length).toBeLessThan(160);
  });

  it('keeps the format: a code already handed out must load for ever', () => {
    const code = encodeNavigatorCode({
      record: { ...EMPTY_RECORD, played: 3, wins: 1, captainUses: { forger: 3 }, feats: { ...NO_FEATS, ships: 200 } },
      medals: { swift: 20_000 * DAY_MS },
      campaign: { landing: 20_001 * DAY_MS },
      profile: { name: 'Ana', titleId: 'ships' },
    });
    expect(code).toBe('KHAROS1-AwMBBAYAAAMAAAAJAAAAyAEAAAAAAAgAAAAAAKCcAQAABqGcAQAAAAAAA0FuYTCpNl0');
  });

  it('reads it back with line breaks, spaces or quotes around it', () => {
    const code = encodeNavigatorCode(veteran);
    const messy = ` «${code.slice(0, 30)}\n  ${code.slice(30)}» `;
    expect(decoded(messy).record).toEqual(veteran.record);
  });

  it('rejects any altered or cut code, with a reason', () => {
    const code = encodeNavigatorCode(veteran);
    for (let i = 'KHAROS1-'.length; i < code.length - 1; i++) {
      const other = code[i] === 'A' ? 'B' : 'A';
      expect(decodeNavigatorCode(code.slice(0, i) + other + code.slice(i + 1)).ok).toBe(false);
      expect(decodeNavigatorCode(code.slice(0, i)).ok).toBe(false);
    }
    expect(decodeNavigatorCode(code.slice(0, -5))).toMatchObject({ error: expect.stringMatching(/incompleto/) });
  });

  it('rejects other texts and other versions', () => {
    for (const text of ['', 'hola', 'KHAROS', 'KHAROS1-', '{"played":9}']) {
      expect(decodeNavigatorCode(text)).toMatchObject({ ok: false, error: expect.stringMatching(/KHAROS1/) });
    }
    expect(decodeNavigatorCode('KHAROS2-AAAA')).toMatchObject({ error: expect.stringMatching(/otra versión/) });
    expect(decodeNavigatorCode('KHAROS1-A').ok).toBe(false);
  });
});

describe('merging two devices', () => {
  const phone: NavigatorExport = {
    record: {
      ...EMPTY_RECORD,
      played: 10,
      wins: 2,
      captainUses: { ...all(CAPTAIN_ORDER, () => 0), merchant: 8, forger: 2 },
      feats: { ...NO_FEATS, ships: 30, night: 1 },
      lastMatchId: 'ABCD:1',
    },
    medals: { swift: WON_AT },
    campaign: { landing: WON_AT, tides: WON_AT },
    profile: { name: 'Ana', titleId: null },
  };
  const laptop: NavigatorExport = {
    record: {
      ...EMPTY_RECORD,
      played: 6,
      wins: 5,
      captainUses: { forger: 6 },
      feats: { ...NO_FEATS, ships: 12, fleet: 2 },
    },
    medals: { swift: WON_AT - 5 * DAY_MS, dominion: WON_AT },
    campaign: { landing: WON_AT },
    profile: { name: '', titleId: 'fleet' },
  };

  it('keeps the best of each and the first date of everything won', () => {
    const merged = mergeNavigators(phone, laptop);
    expect(merged.record).toMatchObject({ played: 10, wins: 5, captainUses: { merchant: 8, forger: 6 } });
    expect(merged.record.feats).toEqual({ ...NO_FEATS, ships: 30, night: 1, fleet: 2 });
    expect(merged.record.lastMatchId).toBe('ABCD:1');
    expect(merged.medals).toEqual({ swift: WON_AT - 5 * DAY_MS, dominion: WON_AT });
    expect(Object.keys(merged.campaign)).toEqual(['landing', 'tides']);
    expect(merged.profile).toEqual({ name: 'Ana', titleId: 'fleet' });
  });

  it('changes nothing the second time, nor with the own code', () => {
    const once = mergeNavigators(phone, laptop);
    expect(mergeNavigators(once, laptop)).toEqual(once);
    expect(mergeNavigators(phone, decoded(encodeNavigatorCode(phone)))).toEqual(phone);
  });
});

describe('on the device', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('moves the whole profile to an empty one', () => {
    importNavigator(veteran);
    const code = createNavigatorCode();
    store.clear();
    expect(readPlayerRecord().played).toBe(0);

    importNavigator(decoded(code));
    expect(readPlayerRecord()).toEqual(veteran.record);
    expect(Object.keys(readUnlockedAchievements())).toHaveLength(ACHIEVEMENTS.length);
    expect(isCampaignComplete(readCampaignProgress())).toBe(true);
    expect(readNavigatorProfile()).toEqual(veteran.profile);
    expect(createNavigatorCode()).toBe(code);
  });

  it('wears a title only once its trophy is of Plata', () => {
    importNavigator({ ...rookie, profile: { name: 'Ana', titleId: 'ships' } });
    expect(getWornTitle(readNavigatorProfile(), readNavigatorSummary())).toBeNull();
    importNavigator({ ...rookie, record: { ...EMPTY_RECORD, feats: { ...NO_FEATS, ships: 40 } } });
    expect(getWornTitle(readNavigatorProfile(), readNavigatorSummary())).toBe('Armador Mayor');
  });

  it('survives corrupt storage', () => {
    store.set('kharos-navigator-v1', '{oops');
    expect(readNavigatorProfile()).toEqual(EMPTY_PROFILE);
    store.set('kharos-navigator-v1', '{"name":7,"titleId":"rey"}');
    expect(readNavigatorProfile()).toEqual(EMPTY_PROFILE);
  });

  it('cuts names by whole characters and drops control ones', () => {
    expect(cleanName('a\u0000b‮c')).toBe('abc');
    expect(cleanName('123456789012345⚓⚓')).toBe('123456789012345⚓');
    expect(cleanName('123456789012345🌊')).toBe('123456789012345');
  });
});
