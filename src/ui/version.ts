// The version the page runs, derived and never typed (ADR 0013 as amended): the last tag raised
// by the commits since it, the commit and the commit's date, injected by vite.config.ts as __BUILD__ (scripts/release/
// build-info.mjs). The app's sidebar and the landing's footer show it, linked to the release
// notes and to the commit.

import { intlTag } from '../i18n/locale';
import { html, t } from '../i18n/t';
import { REPO_URL } from '../landing/story';

/** `sha` and `date` are empty in a build made without git. */
export interface BuildInfo {
  version: string;
  sha: string;
  date: string;
}

declare const __BUILD__: BuildInfo | undefined;

/** This build. Read when asked: the landing renders in Node, where vite.config sets it first. */
export const build = (): BuildInfo => (typeof __BUILD__ === 'undefined'
  ? { version: '0.0.0', sha: '', date: '' } : __BUILD__);

/**
 * The release notes, through GitHub's release search: a version is served before its release
 * exists, when the tag's own address would be a 404.
 */
export const releaseUrl = (b: BuildInfo): string =>
  `${REPO_URL}/releases?q=v${b.version}&expanded=true`;
export const commitUrl = (b: BuildInfo): string => `${REPO_URL}/commit/${b.sha}`;

/** `7. 12. 2026` (`07/12/2026` in English): the day of the commit, in UTC. */
export const buildDay = (b: BuildInfo): string => new Date(b.date)
  .toLocaleDateString(intlTag(), { timeZone: 'UTC' });

/** Either surface: one wrapping row whose links take a thumb (48 px both ways). */
const ROW = 'flex flex-wrap items-center gap-x-1 text-sm';
const TARGET = 'inline-flex min-h-12 min-w-12 items-center justify-center underline';

/** The app's sidebar: Flowbite's muted text; a link opens a tab, so a training is not left. */
export const APP_STYLE = { p: `${ROW} mt-3 px-2 text-gray-500 dark:text-gray-400`,
  a: `${TARGET} font-medium text-gray-900 hover:no-underline dark:text-white`,
  target: '_blank' };

/** The landing's footer: always on a dark ground. */
export const FOOTER_STYLE = { p: `${ROW} mt-8 text-gray-400`,
  a: `${TARGET} text-gray-300 hover:text-white`, target: '_self' };

/**
 * One sentence: "Verze 1.1.0 · a22252e · ze dne 7. 12. 2026", the version linked to its release
 * notes and the short sha to its commit, styled for its surface.
 */
export function versionHtml(b: BuildInfo = build(), style = APP_STYLE): string {
  const a = (href: string, text: string, id: string) => `<a href="${href.replace('&', '&amp;')}" `
    + `target="${style.target}" rel="noopener" data-testid="${id}" class="${style.a}">${text}</a>`;
  return `<p data-testid="build-version" class="${style.p}" data-version="${b.version}" `
    + `data-sha="${b.sha}">${html('shell.version', { version: a(releaseUrl(b), b.version,
      'version-release') })}`
    + (b.sha && ` · ${a(commitUrl(b), b.sha.slice(0, 7), 'version-commit')}`)
    + (b.date && ` · ${html('shell.versionDay', {
      day: `<time datetime="${b.date}">${buildDay(b)}</time>` })}`) + '</p>';
}

/**
 * The version as a badge beside the app's brand: `v1.3.0`, leading to what it brought (#/zmeny).
 * Its name starts with what it shows (WCAG 2.5.3); a thumb's target around a small badge. From
 * sm up, and only while fitBadge() finds the navbar one row; otherwise the sidebar's version line
 * says it.
 */
export function versionBadge(href: string, b: BuildInfo = build()): string {
  return `<a href="${href}" data-testid="version-badge" data-version="${b.version}" `
    + 'class="hidden min-h-11 min-w-11 items-center justify-center sm:inline-flex">'
    + '<span class="rounded-sm bg-primary-100 px-2 py-0.5 text-xs font-semibold '
    + 'text-primary-900 hover:bg-primary-200 dark:bg-primary-900 dark:text-primary-300 '
    + `dark:hover:bg-primary-800">v${b.version}</span><span class="sr-only">: `
    + `${t('changelog.badgeMore')}</span></a>`;
}

/**
 * Keeps the badge only while it costs the navbar nothing. The bar is fixed and one row by
 * construction (it never wraps: a second row would cover the top of the page, #119); what gives
 * way when the row is short is the brand's name, which truncates. So the badge shows only while
 * the name is whole and the badge ends before the actions begin. Measured, not assumed from a
 * breakpoint, because the brand's and the actions' widths follow the fonts each system has.
 * Returns the measure, run now, on every resize and whenever the actions change size.
 */
export function fitBadge(row: HTMLElement, win: Window = window): () => void {
  const fit = (): void => {
    const badge = row.querySelector<HTMLElement>('[data-testid="version-badge"]');
    if (!badge) return;
    badge.hidden = false;
    const name = row.querySelector<HTMLElement>('[data-testid="brand-name"]');
    const cut = !!name && name.scrollWidth > name.clientWidth;
    const actions = row.lastElementChild;
    const over = !!actions
      && badge.getBoundingClientRect().right > actions.getBoundingClientRect().left;
    badge.hidden = cut || over || badge.offsetWidth === 0;
  };
  fit();
  win.addEventListener('resize', fit);
  // The actions grow after load (install, camera, the search's shortcut): measure again. Their
  // width does not depend on the badge, so this cannot loop.
  const actions = row.lastElementChild;
  if (actions && typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(actions);
  return fit;
}

/**
 * The landing's announcement above its title, Flowbite's hero pill: "Novinky | v1.3.0 →", the
 * running version leading to what it brought. From sm up: on a phone it would push the hero's
 * athlete below the fold, so there the footer's version line says it.
 */
export function versionAnnouncement(href: string, b: BuildInfo = build()): string {
  return `<a href="${href}" data-testid="version-badge" data-version="${b.version}" `
    + 'class="mb-5 hidden min-h-12 items-center gap-3 rounded-full bg-gray-100 py-1 ps-1 '
    + 'pe-4 text-sm text-gray-700 sm:inline-flex hover:bg-gray-200 dark:bg-gray-800 '
    + 'dark:text-white dark:hover:bg-gray-700">'
    + '<span class="rounded-full bg-primary-700 px-3 py-1 text-xs '
    + `font-semibold text-white">${t('changelog.announce')}</span><span class="font-medium">`
    + `v${b.version}</span>${icon()}</a>`;
}

/** The pill's arrow. */
const icon = (): string => '<svg class="h-4 w-4" aria-hidden="true" fill="none" '
  + 'viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" '
  + 'stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>';
