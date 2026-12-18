/** Where `npm run dev` expects the server started with `cd server && npm run dev`. */
export const DEV_SERVER_URL = 'http://localhost:3001';

/**
 * - missing: a production build without VITE_SERVER_URL; never falls back to localhost
 * - invalid: VITE_SERVER_URL is not an http(s) or ws(s) address
 * - mixed: the page is https and the server http, which the browser blocks
 */
export type ServerUrlProblem = 'missing' | 'invalid' | 'mixed';

export interface ServerUrlConfig {
  /** null when nothing can be tried. */
  readonly url: string | null;
  readonly problem: ServerUrlProblem | null;
}

/**
 * VITE_SERVER_URL, cleaned up: no spaces nor slash at the end, and ws(s) read as http(s),
 * which is what socket.io and fetch expect.
 */
export function resolveServerUrl(
  raw: string | undefined,
  { isProduction, pageProtocol }: { readonly isProduction: boolean; readonly pageProtocol: string },
): ServerUrlConfig {
  const configured = raw?.trim() ?? '';
  if (configured === '') {
    return isProduction ? { url: null, problem: 'missing' } : { url: DEV_SERVER_URL, problem: null };
  }
  let parsed: URL;
  try {
    parsed = new URL(configured.replace(/^ws(s?):\/\//i, 'http$1://'));
  } catch {
    return { url: null, problem: 'invalid' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { url: null, problem: 'invalid' };
  }
  const url = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  const isMixed = pageProtocol === 'https:' && parsed.protocol === 'http:';
  return { url, problem: isMixed ? 'mixed' : null };
}

/** What this build was given. */
export function getServerUrlConfig(): ServerUrlConfig {
  return resolveServerUrl(import.meta.env.VITE_SERVER_URL as string | undefined, {
    isProduction: import.meta.env.PROD,
    pageProtocol: typeof window === 'undefined' ? 'http:' : window.location.protocol,
  });
}
