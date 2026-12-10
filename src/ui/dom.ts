import { t } from '../i18n/t';

/** Escapes text for HTML. */
export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The first element matching a selector, or an error naming it. */
export function $<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
}

/** Runs handlers for clicks on [data-action] inside root; returns the unbinder. */
export function onAction(
  root: HTMLElement,
  handlers: Record<string, (el: HTMLElement, ev: Event) => void>,
): () => void {
  const fn = (ev: Event) => {
    const el = (ev.target as Element | null)?.closest<HTMLElement>('[data-action]');
    if (!el || !root.contains(el)) return;
    const h = handlers[el.dataset.action!];
    if (h) {
      ev.preventDefault();
      h(el, ev);
    }
  };
  root.addEventListener('click', fn);
  return () => root.removeEventListener('click', fn);
}

export const PATHS: Record<string, string> = {
  home: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 '
    + '1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  camera: 'M15 10l4.55-2.28A1 1 0 0121 8.62v6.76a1 1 0 01-1.45.9L15 14M5 18h8a2 2 0 002-2V8a2 2 '
    + '0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z',
  history: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  settings: 'M10.3 4.3c.4-1.7 2.9-1.7 3.4 0a1.7 1.7 0 002.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 '
    + '001 2.5c1.8.5 1.8 2.9 0 3.4a1.7 1.7 0 00-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 00-2.6 1c-.5 '
    + '1.8-2.9 1.8-3.4 0a1.7 1.7 0 00-2.5-1c-1.6.9-3.4-.9-2.5-2.4a1.7 1.7 0 00-1-2.6'
    + 'c-1.8-.5-1.8-2.9 '
    + '0-3.4a1.7 1.7 0 001-2.5c-.9-1.6.9-3.4 2.5-2.5 1 .6 2.3.1 2.5-1.1zM15 12a3 3 0 11-6 0 3 3 0 '
    + '016 0z',
  play: 'M8 5v14l11-7z',
  pause: 'M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z',
  stop: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9 10h6v4H9z',
  plus: 'M12 4v16m8-8H4',
  check: 'M5 13l4 4L19 7',
  expand: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4',
  chart: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 '
    + '2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 '
    + '2h-2a2 2 0 01-2-2z',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zm0-4a5 5 0 100-10 5 5 0 000 10zm0-4a1 1 0 100-2 1 1 '
    + '0 000 2z',
  aim: 'M12 2v5m0 10v5M2 12h5m10 0h5M17 12a5 5 0 11-10 0 5 5 0 0110 0z',
  trash: 'M19 7l-.87 12.14A2 2 0 0116.14 21H7.86a2 2 0 01-1.99-1.86L5 7m5 4v6m4-6v6m1-10V4a1 1 '
    + '0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16',
  sound: 'M15.54 8.46a5 5 0 010 7.07M17.66 6.34a8 8 0 010 11.32M5 9v6h4l5 4V5L9 9H5z',
  user: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z',
  chevron: 'M9 5l7 7-7 7',
  search: 'M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z',
  download: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4',
  upload: 'M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12',
  routine: 'M4 6h16M4 12h10M4 18h6m10-3l-3 3-3-3',
  close: 'M6 18L18 6M6 6l12 12',
  heart: 'M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10Z',
  book: 'M12 6.25v13M12 6.25C10.83 5.48 9.25 5 7.5 5S4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 '
    + '7.5 18s3.33.48 4.5 1.25m0-13C13.17 5.48 14.75 5 16.5 5c1.75 0 3.33.48 4.5 1.25v13C19.83 '
    + '18.48 18.25 18 16.5 18c-1.75 0-3.33.48-4.5 1.25',
  alert: 'M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 '
    + '2 0 00-3.42 0z',
  library: 'M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 '
    + '0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 '
    + '1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z',
  glossary: 'M3 5h12M9 3v2m1.05 9.5A18 18 0 016.41 9m6.09 9h7M11 21l5-10 5 10M12.75 5C11.78 '
    + '10.77 8.07 15.61 3 18.13',
  academy: 'M12 14l9-5-9-5-9 5 9 5zm0 0l6.16-3.42a12.08 12.08 0 01.67 6.48A11.95 11.95 0 0012 '
    + '20.06a11.95 11.95 0 00-6.83-2.99 12.08 12.08 0 01.66-6.48L12 14zm-4 6v-7.5l4-2.22',
  cube: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4',
  beaker: 'M19.43 15.43a2 2 0 00-1.02-.55l-2.39-.48a6 6 0 00-3.86.52l-.32.16a6 6 0 01-3.86.52L6.05 '
    + '15.21a2 2 0 00-1.81.55M8 4h8l-1 1v5.17a2 2 0 00.59 1.42l5 5c1.26 1.26.37 3.41-1.42 '
    + '3.41H4.83c-1.78 0-2.67-2.15-1.41-3.41l5-5A2 2 0 009 10.17V5L8 4z',
  tag: 'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0'
    + 'l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z',
  code: 'M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4',
};

/** An outline icon (24px grid), decorative unless a label is given. */
export function icon(name: keyof typeof PATHS | string, cls = 'h-5 w-5', label?: string): string {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="${cls}" ${a11y} fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="${PATHS[name]
    ?? ''}"/></svg>`;
}

/** Flowbite Pro button classes. */
export const BTN = {
  primary: 'glove inline-flex items-center justify-center rounded-lg bg-primary-400 px-5 py-3 '
    + 'text-base font-semibold text-gray-900 hover:bg-primary-300 focus:ring-4 '
    + 'focus:ring-primary-200 focus:outline-none dark:focus:ring-primary-800',
  secondary: 'glove inline-flex items-center justify-center rounded-lg border border-gray-300 '
    + 'bg-white px-5 py-3 text-base font-medium text-gray-900 hover:bg-gray-100 focus:ring-4 '
    + 'focus:ring-gray-200 focus:outline-none dark:border-gray-600 dark:bg-gray-800 '
    + 'dark:text-white dark:hover:bg-gray-700 dark:focus:ring-gray-700',
  danger: 'glove inline-flex items-center justify-center rounded-lg bg-red-700 px-5 py-3 text-base '
    + 'font-medium text-white hover:bg-red-800 focus:ring-4 focus:ring-red-300 focus:outline-none '
    + 'dark:bg-red-600 dark:hover:bg-red-700 dark:focus:ring-red-900',
  ghost: 'glove inline-flex items-center justify-center rounded-lg px-3 text-sm font-medium '
    + 'text-primary-800 hover:bg-gray-100 dark:text-primary-400 dark:hover:bg-gray-700',
};

/**
 * Flowbite Pro surfaces, under the card contract (docs/testing.md, tests/e2e/cards.spec.ts):
 * an elevated card (a shadow) is always one link or button that leads to the page of the thing
 * it shows; a surface that holds controls, a chart or a form is a flat section.
 */
export const PANEL = 'rounded-lg border border-gray-200 bg-white p-4 sm:p-6 '
  + 'dark:border-gray-700 dark:bg-gray-800';

/** The surface the views have always called a card: a section (flat), not a clickable card. */
export const CARD = PANEL;

/**
 * A clickable card: put it on the `<a href>` or `<button>` itself with `data-card`, nothing
 * interactive inside. Hover lifts it, pressing darkens it, keyboard focus rings it.
 */
export const CARD_LINK = `${PANEL} shadow-sm transition-shadow `
  + 'motion-reduce:transition-none hover:border-primary-400 hover:shadow-md focus-visible:ring-4 focus-visible:ring-primary-300 focus-visible:outline-none '
  + 'active:bg-gray-100 dark:hover:border-primary-400 dark:focus-visible:ring-primary-800 '
  + 'dark:active:bg-gray-700';

export const INPUT = 'block w-full rounded-lg border border-gray-300 bg-gray-50 p-2.5 text-sm '
  + 'text-gray-900 focus:border-primary-500 focus:ring-primary-500 dark:border-gray-600 '
  + 'dark:bg-gray-700 dark:text-white dark:placeholder-gray-400 dark:focus:border-primary-500 '
  + 'dark:focus:ring-primary-500';

export const LABEL = 'mb-2 block text-sm font-medium text-gray-900 dark:text-white';

/** Writes the Pro breadcrumb of the shell: Aplikace, then the given trail. On a phone a long
 *  trail keeps only the parent and the page (the crumbs between show from `sm` up), the trail
 *  wraps rather than scrolling sideways, and a long name breaks anywhere. */
export function setCrumbs(crumbs: Array<[string, string]>): void {
  const ol = document.getElementById('crumbs');
  if (!ol) return;
  const items = crumbs.map(([label, href], i) => {
    const last = i === crumbs.length - 1;
    const middle = i < crumbs.length - 2;
    const inner = last
      ? `<span class="ml-1 min-w-0 text-sm font-medium text-gray-500 [overflow-wrap:anywhere]
          md:ml-2 dark:text-gray-400" aria-current="page">${esc(label)}</span>`
      : `<a href="${esc(href)}" class="ml-1 inline-flex min-h-11 min-w-11 items-center text-sm
          font-medium text-gray-700 hover:text-gray-900 md:ml-2 dark:text-gray-300
          dark:hover:text-white">${esc(label)}</a>`;
    return `<li class="${middle ? 'hidden sm:block ' : ''}min-w-0"><div class="flex min-w-0
      items-center">${icon('chevron', 'h-4 w-4 shrink-0 text-gray-400')}${inner}</div></li>`;
  }).join('');
  ol.innerHTML = `<li class="inline-flex items-center"><a href="#/" class="inline-flex min-h-11
    items-center text-sm text-gray-700 hover:text-gray-900 dark:text-gray-300
    dark:hover:text-white">${icon('home', 'mr-2 h-4 w-4')}${esc(t('shell.crumbRoot'))}</a></li>`
    + items;
}

/** Page header: the page's title, and its trail in the shell's breadcrumb. */
export function pageHeader(title: string, crumbs: Array<[string, string]> = []): string {
  setCrumbs(crumbs);
  return `<div class="mb-4">
    <h1 class="text-xl font-semibold text-gray-900 sm:text-2xl dark:text-white">${esc(title)}</h1>
  </div>`;
}
