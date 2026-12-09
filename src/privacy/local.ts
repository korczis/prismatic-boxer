/**
 * The promise that nothing leaves the device (roadmap R07), as code a test can hold: the
 * Content Security Policy every page carries, the count of requests that went anywhere but this
 * site, and the deletion of everything BoxER keeps.
 */
import { THEME_KEY } from '../theme/themes';

/**
 * Every page's policy. `connect-src 'self'` stops every request, socket and beacon a script
 * sends to another origin; the rest keeps images, fonts, styles, frames and forms on this site
 * too. `data:` and `blob:` are memory of this page, not places.
 *
 * It does not stop WebRTC, a navigation, a new window, or a worker loaded from a file of this site
 * (a policy in a meta element does not reach it). BoxER uses no WebRTC or new window, and
 * scripts/gates/local-only.mjs refuses them in src/; its one worker is the service worker, which
 * answers every request for another origin with an error itself (src/pwa/sw.ts). Nor does it stop injected script: the theme
 * script in each page's head needs `'unsafe-inline'` and Alpine's expressions `'unsafe-eval'`.
 */
export const CSP = [
  "default-src 'self'",
  "connect-src 'self' data: blob:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob: mediastream:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** The policy as the meta element each page's head carries (vite.config.ts writes it). */
export const cspMeta = (): string =>
  `<meta http-equiv="Content-Security-Policy" content="${CSP}">`;

/** Puts the policy right after the charset, before anything the policy should govern. */
export function withCsp(html: string): string {
  if (html.includes('http-equiv="Content-Security-Policy"')) return html;
  const charset = /<meta charset=[^>]*>/i.exec(html);
  if (!charset) throw new Error('a page without <meta charset> cannot carry the policy');
  const at = charset.index + charset[0].length;
  return `${html.slice(0, at)}\n    ${cspMeta()}${html.slice(at)}`;
}

/** What the page has loaded, and how much of it went to another origin. */
export interface Traffic {
  requests: number;
  offDevice: number;
}

/**
 * Counts the resources a page loaded and those whose origin is not the page's own. Fed from
 * `performance.getEntriesByType('resource')`: every fetch, script, image and model file.
 */
export function traffic(entries: ReadonlyArray<{ name: string }>, origin: string): Traffic {
  let offDevice = 0;
  for (const e of entries) {
    const u = new URL(e.name, origin);
    if (u.protocol !== 'data:' && u.protocol !== 'blob:' && u.origin !== origin) offDevice++;
  }
  return { requests: entries.length, offDevice };
}

/** The prefix of every key BoxER writes to the browser's storage. */
export const KEY_PREFIX = 'boxer.';

/** BoxER's keys without the prefix: the theme (its name is the convention Flowbite's switch
 *  reads). A remembered Růžová would hint that the Po porodu programme was opened, so it goes
 *  with the rest. */
export const UNPREFIXED_KEYS: readonly string[] = [THEME_KEY];

/** The keys BoxER holds in a storage, sorted. */
export function boxerKeys(storage: Pick<Storage, 'length' | 'key'>): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && (k.startsWith(KEY_PREFIX) || UNPREFIXED_KEYS.includes(k))) out.push(k);
  }
  return out.sort();
}

/** Deletes everything BoxER keeps in a storage, the theme included; returns the keys it
 *  removed. */
export function deleteAll(storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): string[] {
  const keys = boxerKeys(storage);
  for (const k of keys) storage.removeItem(k);
  return keys;
}
