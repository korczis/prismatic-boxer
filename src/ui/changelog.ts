// The changes page (#/zmeny): every release of CHANGELOG.md as a Flowbite timeline, filtered by
// kind, scope, version and words, the filter kept in the address so a view can be shared. The
// build's data as a static API and an MCP server has its own page (#/api, src/ui/api.ts); the
// address it had here (#/zmeny?api) leads there. A release links to its notes, a plan issue
// (I042) to its record and a pull request to GitHub.

import {
  filterReleases, KIND_ORDER, RELEASED, RELEASES, scopes, type Change, type Kind,
  type Release,
} from '../changelog/changelog';
import { intlTag } from '../i18n/locale';
import { t } from '../i18n/t';
import { REPO_URL } from '../landing/story';
import { esc, icon, INPUT, pageHeader } from './dom';
import { matches } from './format';
import { href, setParams, type Route } from './router';
import { build, releaseUrl } from './version';

const LINK = 'font-medium text-primary-800 underline hover:no-underline dark:text-primary-400';

/** Where a reference leads: a plan issue to its record, a pull request to GitHub. */
export const refUrl = (ref: string): string => (ref.startsWith('#')
  ? `${REPO_URL}/issues/${ref.slice(1)}`
  : `${REPO_URL}/blob/main/.ai/repo/project/issues/${ref}.yaml`);

/**
 * The change's words with each reference it names linked. The references are found in the raw
 * words and each piece is escaped once: matched after escaping, `#39` inside `&#39;` (an
 * apostrophe) was taken for pull request 39 and the entity broke into literal text.
 */
export function linkRefs(text: string): string {
  return text.split(/(\bI\d{3}\b|#\d+\b)/).map((piece, i) => (i % 2
    ? `<a href="${refUrl(piece)}" target="_blank" rel="noopener" data-testid="change-ref" `
      + `class="${LINK}">${piece}</a>`
    : esc(piece))).join('');
}

const KIND_TONE: Record<Kind, string> = {
  breaking: 'bg-orange-100 text-orange-900 dark:bg-orange-900 dark:text-orange-300',
  feat: 'bg-primary-100 text-primary-900 dark:bg-primary-900 dark:text-primary-300',
  fix: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
  perf: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
  docs: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
  test: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
  ci: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-300',
  build: 'bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-300',
  chore: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
};
const BADGE = 'inline-flex items-center rounded-sm px-2.5 py-0.5 text-xs font-medium';

const kindLabel = (k: Kind): string => t(`changelog.kind.${k}` as const);

const isKind = (k: string | null): k is Kind => KIND_ORDER.includes(k as Kind);

function changeHtml(c: Change): string {
  // The badge is small; its link takes a thumb (44 px) around it.
  const scope = c.scope ? `<a href="#/zmeny?scope=${encodeURIComponent(c.scope)}"
    data-testid="change-scope" class="group inline-flex min-h-11 min-w-11 items-center
    justify-center"><span
    class="${BADGE} border border-gray-300 text-gray-900 group-hover:bg-gray-100
    dark:border-gray-600 dark:text-white dark:group-hover:bg-gray-700">${
    esc(c.scope)}</span></a>` : '';
  return `<li class="flex flex-wrap items-center gap-x-2 py-1" data-testid="change"
    data-kind="${c.kind}" data-scope="${esc(c.scope)}">
    <span class="${BADGE} ${KIND_TONE[c.kind]}">${esc(kindLabel(c.kind))}</span>${scope}
    <span class="text-sm text-gray-700 dark:text-gray-300">${linkRefs(c.text)}</span></li>`;
}

function releaseHtml(r: Release, running: string): string {
  const current = r.version === running ? `<span class="${BADGE} ${KIND_TONE.feat}"
    data-testid="release-current">${esc(t('changelog.current'))}</span>` : '';
  // A release not tagged yet: the one this build is going to be, with no notes to lead to.
  const coming = !RELEASED.has(r.version);
  const comingBadge = coming ? `<span class="${BADGE} ${KIND_TONE.chore}"
    data-testid="release-coming">${esc(t('changelog.coming'))}</span>` : '';
  const day = new Date(`${r.date}T00:00:00Z`).toLocaleDateString(intlTag(), { timeZone: 'UTC' });
  return `<li class="mb-8 ms-6" id="v${esc(r.version)}" data-testid="release"
    data-version="${esc(r.version)}">
    <span class="absolute -start-3 flex h-6 w-6 items-center justify-center rounded-full
      bg-primary-100 ring-8 ring-white dark:bg-primary-900 dark:ring-gray-900">${
      icon('tag', 'h-3 w-3 text-primary-800 dark:text-primary-300')}</span>
    <h2 class="mb-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-gray-900
      dark:text-white"><a href="#/zmeny?v=${esc(r.version)}" data-testid="release-version"
      class="inline-flex min-h-11 min-w-11 items-center hover:underline">v${
      esc(r.version)}</a>${current}${comingBadge}</h2>
    <p class="mb-2 flex flex-wrap items-center gap-x-3 text-sm text-gray-500 dark:text-gray-400">
      <time datetime="${esc(r.date)}">${esc(day)}</time>
      ${coming ? '' : `<a href="${releaseUrl({ version: r.version, sha: '', date: '' })
        .replace('&', '&amp;')}" target="_blank" rel="noopener" data-testid="release-notes"
        class="${LINK} inline-flex min-h-11 items-center">${esc(t('changelog.notes'))}</a>`}</p>
    <ul class="divide-y divide-gray-100 dark:divide-gray-800">${
      r.changes.map(changeHtml).join('')}</ul></li>`;
}

/**
 * Where an address of this page that asked for the API leads now that it has its own page:
 * `#/zmeny?api`, or a resource tried here (`?try=`), to #/api with what it tried and in which
 * language; null for every other address.
 */
export function apiAddress(route: Route): string | null {
  const p = route.params;
  if (!p.has('api') && !p.has('try')) return null;
  return href('/api', { try: p.get('try') ?? undefined, lang: p.get('lang') ?? undefined });
}

export function renderChangelog(root: HTMLElement, route: Route): () => void {
  const moved = apiAddress(route);
  if (moved) {
    location.replace(moved);
    return () => {};
  }
  const p = route.params;
  const kindParam = p.get('kind');
  const kind = isKind(kindParam) ? kindParam : null;
  const version = RELEASES.some((r) => r.version === p.get('v')) ? p.get('v') : null;
  const all = scopes(RELEASES);
  const scope = all.some(([s]) => s === p.get('scope')) ? p.get('scope') : null;
  let q = p.get('q') ?? '';
  const running = build().version;
  const total = RELEASES.reduce((n, r) => n + r.changes.length, 0);

  const pill = (k: Kind | null) => {
    const on = k === kind;
    const n = RELEASES.reduce((s, r) => s + r.changes.filter((c) => !k || c.kind === k).length, 0);
    // A kind no release has yet (no breaking change so far) is no filter worth a pill.
    if (!n && !on) return '';
    const params = new URLSearchParams(p);
    if (k) params.set('kind', k); else params.delete('kind');
    const qs = params.toString();
    return `<a href="#/zmeny${qs ? `?${qs}` : ''}" data-testid="kind-${k ?? 'all'}"
      ${on ? 'aria-current="page"' : ''} class="inline-flex min-h-11 items-center rounded-full
      border px-4 text-sm font-medium ${on
        ? 'border-primary-400 bg-primary-400 text-gray-900'
        : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
          + 'dark:hover:bg-gray-700'}">${esc(k ? kindLabel(k) : t('changelog.all'))}
      <span class="ms-2 text-xs opacity-75">${n}</span></a>`;
  };
  const option = (value: string, label: string, on: boolean) =>
    `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  const released = RELEASED.has(running);

  root.innerHTML = `${pageHeader(t('changelog.title'), [[t('changelog.title'), '#/zmeny']])}
    <p class="mb-3 max-w-2xl text-sm text-gray-600 dark:text-gray-300">${
      esc(t('changelog.intro'))}</p>
    <p class="mb-4 flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
      data-testid="changelog-running"><span class="${BADGE} ${KIND_TONE.feat}">${
      esc(t('changelog.running', { version: `v${running}` }))}</span>${released ? ''
      : esc(t('changelog.unreleased', { version: running }))}</p>
    <form role="search" class="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
      data-testid="changelog-form">
      <div class="relative"><label for="changes-q" class="sr-only">${
        esc(t('changelog.search'))}</label>
        <div class="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3
          text-gray-500 dark:text-gray-400">${icon('search', 'h-4 w-4')}</div>
        <input id="changes-q" type="search" data-testid="changelog-search" value="${esc(q)}"
          placeholder="${esc(t('changelog.searchHint'))}" autocomplete="off"
          class="${INPUT} min-h-11 ps-10" /></div>
      <div><label for="changes-scope" class="sr-only">${esc(t('changelog.scope'))}</label>
        <select id="changes-scope" data-testid="changelog-scope" class="${INPUT} min-h-11">${
          option('', t('changelog.anyScope'), !scope)}${all.map(([s, n]) =>
          option(s, `${s} (${n})`, s === scope)).join('')}</select></div>
      <div><label for="changes-version" class="sr-only">${esc(t('changelog.version'))}</label>
        <select id="changes-version" data-testid="changelog-version" class="${INPUT} min-h-11">${
          option('', t('changelog.anyVersion'), !version)}${RELEASES.map((r) =>
          option(r.version, `v${r.version}`, r.version === version)).join('')}</select></div>
    </form>
    <nav aria-label="${esc(t('changelog.kinds'))}" class="mb-4 flex flex-wrap gap-2">${
      [null, ...KIND_ORDER].map(pill).join('')}</nav>
    <p class="mb-3 text-sm text-gray-500 dark:text-gray-400" data-testid="changelog-count"
      aria-live="polite"></p>
    <ol class="relative ms-3 border-s border-gray-200 dark:border-gray-700"
      data-testid="changelog-list"></ol>`;

  const list = root.querySelector<HTMLElement>('[data-testid="changelog-list"]')!;
  const count = root.querySelector<HTMLElement>('[data-testid="changelog-count"]')!;
  const paint = () => {
    const shown = filterReleases(RELEASES, { kind, scope, version,
      match: q ? (text) => matches(q, text) : null });
    const n = shown.reduce((s, r) => s + r.changes.length, 0);
    count.textContent = t('changelog.count', { shown: n, total, releases: shown.length });
    list.innerHTML = shown.length ? shown.map((r) => releaseHtml(r, running)).join('')
      : `<li class="ms-6 text-sm text-gray-500 dark:text-gray-400" data-testid="changelog-empty">${
        esc(t('changelog.empty'))}</li>`;
  };
  paint();

  const input = root.querySelector<HTMLInputElement>('[data-testid="changelog-search"]')!;
  input.addEventListener('input', () => {
    q = input.value;
    setParams({ q: q || null });
    paint();
  });
  // A select is a navigation: the page paints again from the new address.
  const go = (key: string, value: string) => {
    const params = new URLSearchParams(p);
    if (value) params.set(key, value); else params.delete(key);
    const qs = params.toString();
    location.hash = `#/zmeny${qs ? `?${qs}` : ''}`;
  };
  root.querySelector<HTMLSelectElement>('[data-testid="changelog-scope"]')!
    .addEventListener('change', (e) => go('scope', (e.target as HTMLSelectElement).value));
  root.querySelector<HTMLSelectElement>('[data-testid="changelog-version"]')!
    .addEventListener('change', (e) => go('v', (e.target as HTMLSelectElement).value));
  root.querySelector('form')!.addEventListener('submit', (ev) => ev.preventDefault());
  return () => {};
}
