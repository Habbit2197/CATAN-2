import { Capacitor } from '@capacitor/core';
import { getT } from '../i18n/index.ts';

const ROOM_PARAM = 'room';

/** Room code of an invitation link, or null when the query has none or it is malformed. */
export function readInviteCode(search: string): string | null {
  const code = new URLSearchParams(search).get(ROOM_PARAM)?.trim().toUpperCase() ?? '';
  return /^[A-Z]{4}$/.test(code) ? code : null;
}

export function buildInviteUrl(code: string, baseUrl: string): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set(ROOM_PARAM, code);
  return url.toString();
}

/** Forgets the invitation once it has been used, so that a reload does not repeat it. */
export function clearInviteFromUrl(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(ROOM_PARAM)) return;
  url.searchParams.delete(ROOM_PARAM);
  window.history.replaceState(null, '', url);
}

/**
 * Where guests open the game. Inside the native app the page lives at a private address,
 * so a link needs the public one in VITE_PUBLIC_URL.
 */
function getPublicBaseUrl(): string | null {
  const configured = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  if (configured) return configured;
  return Capacitor.isNativePlatform() ? null : window.location.origin;
}

/** The link guests open; null inside the native app without VITE_PUBLIC_URL. */
export function getInviteUrl(code: string): string | null {
  const base = getPublicBaseUrl();
  return base ? buildInviteUrl(code, base) : null;
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Share sheet on touch devices, clipboard on the rest. */
export async function shareInvite(code: string): Promise<ShareResult> {
  const t = getT();
  const url = getInviteUrl(code);
  const text = t.invite.text(code);
  const isTouch = window.matchMedia('(pointer: coarse)').matches;

  if (isTouch && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: t.invite.shareTitle, text, ...(url ? { url } : {}) });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
      // Not allowed here: the clipboard may still work
    }
  }
  try {
    await navigator.clipboard.writeText(url ?? text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
