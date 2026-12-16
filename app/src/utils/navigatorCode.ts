import type { CampaignChapterId, CampaignProgress } from '../core/campaign.ts';
import type { CaptainId } from '../core/captains.ts';
import { writeUnlockedAchievements } from './achievements.ts';
import type { AchievementId, UnlockedAchievements } from './achievements.ts';
import { writeCampaignProgress } from './campaignProgress.ts';
import {
  cleanName,
  readNavigatorData,
  readNavigatorProfile,
  writeNavigatorProfile,
} from './navigatorProfile.ts';
import type { NavigatorProfile } from './navigatorProfile.ts';
import { writePlayerRecord } from './playerStats.ts';
import type { FeatCounts, FeatId, NavigatorData, TrophyId } from './trophies.ts';

/**
 * «Código de Navegante»: the whole profile in a line of text, to carry it to another device.
 *
 * KHAROS1- and, in base64url: lists of whole numbers (each preceded by its length), the name
 * and a checksum. The checksum catches bad copies; it is not a signature, and nothing here is
 * secret. The lists below may only grow at the end: their order is the format.
 */

const PREFIX = 'KHAROS';
const VERSION = 1;

const CAPTAIN_CODES: readonly CaptainId[] = [
  'cartographer',
  'merchant',
  'forger',
  'lookout',
  'shipowner',
  'astronomer',
];
const FEAT_CODES: readonly FeatId[] = [
  'enclaves',
  'trio',
  'summit',
  'ships',
  'four_isles',
  'islets',
  'night',
  'alliance',
  'fleet',
];
const MEDAL_CODES: readonly AchievementId[] = [
  'win_cartographer',
  'win_merchant',
  'win_forger',
  'win_lookout',
  'dominion',
  'swift',
  'no_ports',
  'beat_strategist',
];
const CHAPTER_CODES: readonly CampaignChapterId[] = ['landing', 'tides', 'strait', 'mist', 'volcano', 'throne'];
const TITLE_CODES: readonly TrophyId[] = [...FEAT_CODES, 'campaign'];

export interface NavigatorExport extends NavigatorData {
  readonly profile: NavigatorProfile;
}

/* ----------------------------------- Bytes ----------------------------------- */

const MAX_NUMBER = 2 ** 31 - 1;
const DAY_MS = 86_400_000;

/** Seven bits per byte, the lowest first; the eighth says that more follow. */
function pushNumber(bytes: number[], value: number): void {
  let rest = Math.min(MAX_NUMBER, Math.max(0, Math.floor(value)));
  while (rest > 127) {
    bytes.push((rest % 128) + 128);
    rest = Math.floor(rest / 128);
  }
  bytes.push(rest);
}

function pushList(bytes: number[], values: readonly number[]): void {
  pushNumber(bytes, values.length);
  for (const value of values) pushNumber(bytes, value);
}

class Reader {
  private at = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  take(length: number): Uint8Array {
    if (this.at + length > this.bytes.length) throw new RangeError('Código incompleto');
    this.at += length;
    return this.bytes.slice(this.at - length, this.at);
  }

  number(): number {
    let value = 0;
    for (let scale = 1; ; scale *= 128) {
      const [byte] = this.take(1);
      value += (byte % 128) * scale;
      if (value > MAX_NUMBER) throw new RangeError('Número fuera de rango');
      if (byte < 128) return value;
    }
  }

  list(): number[] {
    const length = this.number();
    const values: number[] = [];
    while (values.length < length) values.push(this.number());
    return values;
  }
}

/** FNV-1a. */
function checksum(bytes: Uint8Array): number[] {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return [24, 16, 8, 0].map((shift) => (hash >>> shift) & 255);
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function fromBase64Url(text: string): Uint8Array {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
}

/* ------------------------------------ Dates ---------------------------------- */

const toDay = (ms: number) => Math.floor(ms / DAY_MS);

/** 0 for what has not been won; otherwise the day, which is all that the screens show. */
function datesToCodes<K extends string>(order: readonly K[], dates: Readonly<Partial<Record<K, number>>>): number[] {
  return order.map((id) => {
    const at = dates[id];
    return at === undefined ? 0 : Math.max(1, toDay(at));
  });
}

function codesToDates<K extends string>(order: readonly K[], codes: readonly number[]): Partial<Record<K, number>> {
  return Object.fromEntries(
    // At noon, so that it is the same date in almost every time zone
    order.flatMap((id, i) => (codes[i] ? [[id, (codes[i] + 0.5) * DAY_MS]] : [])),
  ) as Partial<Record<K, number>>;
}

/* ------------------------------ Writing and reading -------------------------- */

export function encodeNavigatorCode({ record, medals, campaign, profile }: NavigatorExport): string {
  const bytes: number[] = [];
  pushList(bytes, [
    record.played,
    record.wins,
    profile.titleId === null ? 0 : TITLE_CODES.indexOf(profile.titleId) + 1,
  ]);
  pushList(bytes, CAPTAIN_CODES.map((id) => record.captainUses[id] ?? 0));
  pushList(bytes, FEAT_CODES.map((id) => record.feats[id]));
  pushList(bytes, datesToCodes(MEDAL_CODES, medals));
  pushList(bytes, datesToCodes(CHAPTER_CODES, campaign));
  pushList(bytes, [...new TextEncoder().encode(profile.name)]);
  const body = Uint8Array.from(bytes);
  return `${PREFIX}${VERSION}-${toBase64Url(Uint8Array.from([...body, ...checksum(body)]))}`;
}

export type DecodedCode =
  | { readonly ok: true; readonly data: NavigatorExport }
  | { readonly ok: false; readonly error: string };

const BROKEN_CODE = 'El código está incompleto o mal copiado. Cópialo entero, desde «KHAROS» hasta el final.';

/** Never throws: whatever was pasted, it gives back a profile or the reason why not. */
export function decodeNavigatorCode(text: string): DecodedCode {
  // Messaging apps break long lines, and quotes come along with the copy
  const match = /KHAROS(\d+)-([\w-]+)/i.exec(text.replace(/\s+/g, ''));
  if (!match) {
    return { ok: false, error: 'Eso no es un Código de Navegante: empieza por «KHAROS1-».' };
  }
  if (Number(match[1]) !== VERSION) {
    return { ok: false, error: 'Este código es de otra versión del juego. Actualízalo en los dos dispositivos.' };
  }
  try {
    const bytes = fromBase64Url(match[2]);
    const body = bytes.slice(0, -4);
    if (checksum(body).some((byte, i) => byte !== bytes[body.length + i])) {
      return { ok: false, error: BROKEN_CODE };
    }
    const reader = new Reader(body);
    const [played = 0, wins = 0, title = 0] = reader.list();
    const captains = reader.list();
    const feats = reader.list();
    const medals = reader.list();
    const chapters = reader.list();
    const name = new TextDecoder().decode(Uint8Array.from(reader.list()));
    return {
      ok: true,
      data: {
        record: {
          played,
          wins: Math.min(played, wins),
          captainUses: Object.fromEntries(CAPTAIN_CODES.map((id, i) => [id, captains[i] ?? 0])),
          feats: Object.fromEntries(FEAT_CODES.map((id, i) => [id, feats[i] ?? 0])) as FeatCounts,
          lastMatchId: null,
        },
        medals: codesToDates(MEDAL_CODES, medals),
        campaign: codesToDates(CHAPTER_CODES, chapters),
        profile: { name: cleanName(name).trim(), titleId: TITLE_CODES[title - 1] ?? null },
      },
    };
  } catch {
    return { ok: false, error: BROKEN_CODE };
  }
}

/* ------------------------------------ Merging -------------------------------- */

function mergeCounts<K extends string>(
  a: Readonly<Partial<Record<K, number>>>,
  b: Readonly<Partial<Record<K, number>>>,
): Record<K, number> {
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])] as K[];
  return Object.fromEntries(ids.map((id) => [id, Math.max(a[id] ?? 0, b[id] ?? 0)])) as Record<K, number>;
}

/** The first date that each thing was won; on the same day, the one with its exact time. */
function mergeDates<T extends UnlockedAchievements | CampaignProgress>(own: T, other: T): T {
  const merged: Record<string, number> = { ...own };
  for (const [id, at] of Object.entries(other) as [string, number][]) {
    if (merged[id] === undefined || toDay(at) < toDay(merged[id])) merged[id] = at;
  }
  return merged as T;
}

/**
 * Keeps the best of both for each count, so that nothing is ever lost and loading the same
 * code twice changes nothing. Adding them up would count the shared past twice.
 */
export function mergeNavigators(own: NavigatorExport, other: NavigatorExport): NavigatorExport {
  return {
    record: {
      played: Math.max(own.record.played, other.record.played),
      wins: Math.max(own.record.wins, other.record.wins),
      captainUses: mergeCounts(own.record.captainUses, other.record.captainUses),
      feats: mergeCounts(own.record.feats, other.record.feats),
      lastMatchId: own.record.lastMatchId,
    },
    medals: mergeDates(own.medals, other.medals),
    campaign: mergeDates(own.campaign, other.campaign),
    profile: {
      name: other.profile.name || own.profile.name,
      titleId: other.profile.titleId ?? own.profile.titleId,
    },
  };
}

export function createNavigatorCode(): string {
  return encodeNavigatorCode({ ...readNavigatorData(), profile: readNavigatorProfile() });
}

/** Brings a decoded code into this device. */
export function importNavigator(other: NavigatorExport): void {
  const merged = mergeNavigators({ ...readNavigatorData(), profile: readNavigatorProfile() }, other);
  writePlayerRecord(merged.record);
  writeUnlockedAchievements(merged.medals);
  writeCampaignProgress(merged.campaign);
  writeNavigatorProfile(merged.profile);
}
