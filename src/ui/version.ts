// The version the page runs, derived and never typed (ADR 0013): package.json's version, the
// commit and the build time, injected by vite.config.ts as __BUILD__ (scripts/release/
// build-info.mjs). The app's sidebar and the landing's footer show it, linked to the release
// notes and to the commit.

import { REPO_URL } from '../landing/story';

export interface BuildInfo {
  version: string;
  sha: string;
  date: string;
}

declare const __BUILD__: BuildInfo | undefined;

/** This build. Read when asked: the landing renders in Node, where vite.config sets it first. */
export const build = (): BuildInfo => (typeof __BUILD__ === 'undefined'
  ? { version: '0.0.0', sha: '0'.repeat(40), date: new Date(0).toISOString() } : __BUILD__);

export const releaseUrl = (b: BuildInfo): string => `${REPO_URL}/releases/tag/v${b.version}`;
export const commitUrl = (b: BuildInfo): string => `${REPO_URL}/commit/${b.sha}`;

/** `7. 12. 2026`: the day of the build, in Czech and in UTC. */
export const buildDay = (b: BuildInfo): string => new Date(b.date)
  .toLocaleDateString('cs-CZ', { timeZone: 'UTC' });

/** Either surface: one wrapping row whose links take a thumb (48 px both ways). */
const ROW = 'flex flex-wrap items-center gap-x-1 text-sm';
const TARGET = 'inline-flex min-h-12 min-w-12 items-center justify-center underline';

/** The app's sidebar: Flowbite's muted text, links in the heading colour. */
export const APP_STYLE = { p: `${ROW} mt-3 px-2 text-gray-500 dark:text-gray-400`,
  a: `${TARGET} font-medium text-gray-900 hover:no-underline dark:text-white` };

/** The landing's footer: always on a dark ground. */
export const FOOTER_STYLE = { p: `${ROW} mt-8 text-gray-400`,
  a: `${TARGET} text-gray-300 hover:text-white` };

/**
 * One sentence: "Verze 1.1.0 · a22252e · sestaveno 7. 12. 2026", the version linked to its
 * release notes and the short sha to its commit, styled for its surface.
 */
export function versionHtml(b: BuildInfo = build(), style = APP_STYLE): string {
  const a = (href: string, text: string, id: string) => `<a href="${href}" rel="noopener" `
    + `data-testid="${id}" class="${style.a}">${text}</a>`;
  return `<p data-testid="build-version" class="${style.p}" data-version="${b.version}" `
    + `data-sha="${b.sha}" `
    + `data-date="${b.date}">Verze ${a(releaseUrl(b), b.version, 'version-release')} · `
    + `${a(commitUrl(b), b.sha.slice(0, 7), 'version-commit')} · `
    + `sestaveno <time datetime="${b.date}">${buildDay(b)}</time></p>`;
}
