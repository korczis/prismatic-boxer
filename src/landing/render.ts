// The landing page's markup, rendered from the story at build time (src/landing/html.ts puts it
// into index.html), so the page is complete before any script runs. Alpine directives in the
// markup are bound by src/landing/main.ts. Class lists are adapted from the Flowbite Pro
// marketing blocks (header, hero, feature, FAQ, footer).
import PKG from '../../package.json' with { type: 'json' };
import { techniqueKindOf } from '../entities/kinds/refs';
import { entryById } from '../analysis/glossary';
import type { Ref } from '../entities/types';
import { entityHref } from '../entities/route';
import { DEMO_FPS } from '../replay/demo';
import { weeklyLoad, type Week } from '../store/analyses';
import { DEMO_WEEKS, demoJournal } from '../store/demo';
import { DEFAULT_GOAL } from '../store/journal';
import { addDays, dayOf } from '../ui/format';
import { maxButton } from '../ui/viz-frame';
import type { Exercise } from '../vision/types';
import { byRole, ROLE_NAME } from './ecosystem';
import { pipelines } from './pipeline';
import { plannedTotals } from './control';
import { circleVitals, elbowVitals } from './vitals';
import {
  build, FOOTER_STYLE, versionAnnouncement, versionHtml, type BuildInfo,
} from '../ui/version';
import { MOTIONS } from './motions';
import {
  ALGOGLYPH_LIVE, ALGOGLYPH_SOURCE, ALGOGLYPH_TAKEN, ALGOGLYPH_URL, FAMILY, PLATES, plateTitle,
  plateUrl, SHARED,
} from './family';
import { liveCards, type LiveCard } from './live-cards';
import { changesHref, news as newsEntries, newsAnchor, type NewsEntry } from './news';
import {
  PRESETS, REPLAY_NOISE_MAX, REPLAY_NOISE_STEP, SHIFT, VIEW_DEFAULTS, VIEW_MOTIONS, ZOOM,
} from './controls';
import {
  GLOSSARY_COUNT, glossarySamples, mayClaimAccuracy, partsOf, pendingHtml, PLAN_COUNT, REAL,
  STAGE_B, SYNTHETIC, type Real,
} from './evidence';
import { figure } from './figures';
import { GAUGE_STILL_MS, gaugeHtml, gaugeReplay, INSIGHT, loadHtml } from './insight';
import { LAB_CHARTS, NOISE_MAX, NOISE_STEP, SPEEDS } from './lab';
import {
  APP_ROUTES, REPO_URL, sourceUrl, STORY, type AppRoute, type Prose, type SourceLink,
} from './story';
import { tileGroups, tiles, type Tile } from './tiles';
import {
  featureGroups, repoFacts, rulePath, uploadCalls, type FeatureCard, type FeatureGroup,
  type RepoFacts, type Shown,
} from './showcase';
import { LANG, tr, type Lang } from './showcase-i18n';
import { countWord, EXERCISE_NAME, LEVEL_TEXT } from '../ui/labels';
import { LEVELS, PLANS, type Level, type Plan } from '../workout/plans';
import { localized } from '../i18n/t';
import { postpartumHref, PROGRAMME } from '../postpartum/programme';
import { DEFAULT_THEME, switchIcon, switchLabel, THEMES } from '../theme/themes';

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The app's address for a route, under the site's base path. */
export const appHref = (base: string, route: AppRoute): string => `${base}app/${APP_ROUTES[route]}`;

/** The app's glossary opened at one term. */
export const termHref = (base: string, id: string): string =>
  `${base}app/#/slovnik?term=${encodeURIComponent(id)}`;

const ICON = {
  camera: 'M3 7h3l2-3h8l2 3h3v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  play: 'M7 4v16l13-8z',
  list: 'M4 6h16M4 12h16M4 18h10',
  sun: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6'
    + 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  check: 'm5 12 4 4 10-10',
  install: 'M12 3v12m0 0-4-4m4 4 4-4M5 21h14',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  frame: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5',
  code: 'm8 7-5 5 5 5m8-10 5 5-5 5',
  github: 'M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-'
    + '1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.2-.3-'
    + '4.6-1.1-4.6-5a3.9 3.9 0 0 1 1-2.7 3.6 3.6 0 0 1 .1-2.7s.8-.3 2.7 1a9.4 9.4 0 0 1 5 0c1.9-'
    + '1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.7a3.9 3.9 0 0 1 1 2.7c0 3.9-2.3 4.7-4.6 5 .4.3.7.9.7 '
    + '1.8V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z',
} as const;

const icon = (name: keyof typeof ICON, cls = 'h-5 w-5'): string =>
  `<svg class="${cls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" `
  + 'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
  + `<path d="${ICON[name]}"/></svg>`;

const LINK_CHIP = 'inline-flex min-h-12 max-w-full items-center gap-1.5 rounded-lg px-2 font-mono '
  + 'text-xs [overflow-wrap:anywhere] '
  + 'text-primary-800 underline decoration-dotted underline-offset-4 hover:bg-gray-100 '
  + 'hover:decoration-solid dark:text-primary-400 dark:hover:bg-gray-800';

/** A link to a file or document of the repository, as a thumb-sized chip. */
export const sourceChip = (l: SourceLink): string =>
  `<a href="${esc(sourceUrl(l.path))}" class="${LINK_CHIP}" data-source="${esc(l.path)}">`
  + `${icon('code', 'h-3.5 w-3.5')}${esc(l.label)}</a>`;

/** A paragraph of prose whose links lead to repository paths. */
export const prose = (para: Prose): string => `<p>${para.map((run) => (typeof run === 'string'
  ? esc(run)
  : `<a href="${esc(sourceUrl(run.path))}" data-source="${esc(run.path)}">${esc(run.text)}</a>`))
  .join('')}</p>`;

/** The BoxER mark: two slanted bars, like a quick one-two. */
export const logo = (): string =>
  '<svg class="h-7 w-9" viewBox="0 0 36 28" aria-hidden="true">'
  + '<path d="M2 26 12 2h7L9 26z" fill="currentColor" class="text-primary-400"/>'
  + '<path d="M15 26 25 2h7L22 26z" fill="currentColor" class="text-primary-400" opacity=".6"/>'
  + '</svg>';

const brand = (): string =>
  `<span class="font-bold tracking-tight">${esc(STORY.brand.name)} `
  + `<span class="italic">${esc(STORY.brand.box)}<span class="text-primary-700 `
  + `dark:text-primary-400">${esc(STORY.brand.er)}</span></span></span>`;

const BTN_BASE = 'min-h-12 items-center justify-center gap-2 rounded-lg '
  + 'bg-primary-400 px-5 py-3 text-base font-semibold text-gray-950 hover:bg-primary-300 '
  + 'focus:ring-4 focus:ring-primary-300 dark:focus:ring-primary-800';
const BTN_PRIMARY = `inline-flex ${BTN_BASE}`;
const BTN_SECONDARY = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border '
  + 'border-gray-300 bg-white px-5 py-3 text-base font-medium text-gray-900 hover:bg-gray-100 '
  + 'focus:ring-4 focus:ring-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white '
  + 'dark:hover:bg-gray-800 dark:focus:ring-gray-800';
/** A quiet call to action: text weight, still thumb-sized. */
const BTN_GHOST = 'inline-flex min-h-12 items-center gap-2 rounded-lg px-3 text-sm font-medium '
  + 'text-gray-700 hover:bg-gray-100 hover:text-gray-900 focus:ring-4 focus:ring-gray-200 '
  + 'dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white dark:focus:ring-gray-700';
/** A link at the end of a sentence, still thumb-sized. */
const INLINE = 'inline-flex min-h-12 items-center rounded-lg px-1 font-medium text-primary-800 '
  + 'underline underline-offset-4 hover:no-underline focus:ring-4 focus:ring-primary-300 '
  + 'dark:text-primary-400';
const ICON_BTN = 'inline-flex h-12 w-12 items-center justify-center rounded-lg text-gray-600 '
  + 'hover:bg-gray-100 focus:ring-4 focus:ring-gray-200 dark:text-gray-300 '
  + 'dark:hover:bg-gray-800 dark:focus:ring-gray-700';

/**
 * The Pro marketing shell's opening and closing tags. index.html carries them literally around
 * its marks, so the source page shows the navbar and footer a reader (and the Flowbite Pro
 * verifier) expects; a unit test keeps index.html and these constants identical.
 */
export const NAV_OPEN = '<header class="fixed inset-x-0 top-0 z-50"><nav class="border-b '
  + 'border-gray-200 bg-white/90 px-4 py-2 backdrop-blur dark:border-gray-800 '
  + 'dark:bg-gray-950/90 lg:px-6" aria-label="Hlavní navigace">';
export const NAV_CLOSE = '</nav></header>';
export const FOOTER_OPEN = '<footer class="border-t border-gray-800 bg-gray-950">';
export const FOOTER_CLOSE = '</footer>';

/**
 * The two faces of a [data-ambient-toggle] button (mountAmbient() in src/ambient/index.ts shows
 * the one that applies): moving content needs a way to stop it on the page itself (WCAG 2.2.2).
 */
const ambientFaces = (label: string): string => ([['on', 'pause', tr('nav.ambientOff')],
  ['off', 'play', tr('nav.ambientOn')]] as const).map(([when, name, text]) =>
  `<span data-when="${when}" class="inline-flex items-center gap-2"${when === 'off' ? ' hidden'
    : ''}>${icon(name)}<span class="${label}">${esc(text)}</span></span>`).join('');

/**
 * The landing's theme switch, from the registry: it cycles the themes, its name says the theme
 * shown and the next one, and its picture is the next one's. The page's Alpine state holds
 * `theme`; before Alpine starts, the default theme's name and picture stand.
 */
export function themeToggle(lang: Lang = LANG): string {
  const names = Object.fromEntries(THEMES.map((t) => [t.id, switchLabel(t.id, false, lang)]));
  return `<button type="button" class="${ICON_BTN}" data-testid="theme-toggle" `
    + `@click="toggleTheme()" aria-label="${esc(names[DEFAULT_THEME])}" `
    + `:aria-label="(${esc(JSON.stringify(names))})[theme]">`
    + THEMES.map((t) => `<span x-show="theme === '${t.id}'" data-theme-icon="${t.id}"`
      + `${t.id === DEFAULT_THEME ? '' : ' x-cloak'}>${icon(switchIcon(t.id))}</span>`).join('')
    + '</button>';
}

/** The sections the navbar names in its row; every other section of the page is under "more". */
export const NAV_PRIMARY = ['funkce', 'zaber', 'metoda', 'cviky', 'technika', 'faq'] as const;

let sections: string[] | null = null;
/** The anchors of the landing's sections in page order, read from the page as it is rendered:
 *  a new section is in the navbar with no edit (its short name: `showcase.nav.<id>`). */
export const landingSections = (): string[] => (sections ??= [...renderMain('/')
  .matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]));

/** The navbar; `prefix` is put before the in-page anchors (the landing's address elsewhere). */
export function navbar(base: string, prefix = '', ids: readonly string[] = landingSections()):
  string {
  const label = (id: string) => esc(tr(`nav.${id}`));
  const primary = ids.filter((id) => (NAV_PRIMARY as readonly string[]).includes(id));
  const rest = ids.filter((id) => !primary.includes(id));
  // From lg to xl the links stand closer, so the bar with the background's switch keeps one row.
  const item = 'flex min-h-12 items-center rounded-lg px-3 text-gray-700 hover:bg-gray-100 lg:px-2 '
    + 'xl:px-3 lg:hover:bg-transparent lg:hover:text-primary-700 dark:text-gray-300 '
    + 'dark:hover:bg-gray-800 dark:lg:hover:bg-transparent dark:lg:hover:text-primary-400';
  const links = primary.map((id) => `<li><a href="${esc(`${prefix}#${id}`)}" `
    + `data-section="${esc(id)}" class="${item}">${label(id)}</a></li>`);
  // The rest behind one Flowbite dropdown, so the row stays one line and every section is reached.
  if (rest.length) {
    links.push('<li><button type="button" id="nav-more-button" data-dropdown-toggle="nav-more" '
      + `data-testid="nav-more" aria-haspopup="true" class="${item} w-full justify-between gap-1 `
      + `lg:w-auto">${esc(tr('nav.more'))}${icon('right', 'h-4 w-4 rotate-90')}</button>`
      + '<div id="nav-more" class="z-50 hidden w-60 rounded-lg border border-gray-200 bg-white '
      + 'shadow-lg dark:border-gray-700 dark:bg-gray-900"><ul class="py-2" '
      + 'aria-labelledby="nav-more-button">' + rest.map((id) => `<li><a href="${esc(
        `${prefix}#${id}`)}" data-section="${esc(id)}" class="flex min-h-12 items-center px-4 `
        + 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">'
        + `${label(id)}</a></li>`).join('') + '</ul></div></li>');
  }
  return NAV_OPEN + '<div class="mx-auto flex max-w-screen-xl flex-wrap '
    + 'items-center justify-between">'
    + `<a href="${esc(base)}" class="flex min-h-12 items-center gap-2 text-lg text-gray-900 `
    + `dark:text-white">${logo()}${brand()}</a>`
    + '<div class="flex items-center gap-1 lg:order-2">'
    // Under 375 px the bar has no room for it: the menu holds it there.
    + `<span class="hidden min-[375px]:block"><button type="button" class="${ICON_BTN}" `
    + `data-ambient-toggle data-testid="ambient-toggle">${ambientFaces('sr-only')}</button></span>`
    + themeToggle()
    + `<a href="${esc(appHref(base, 'overview'))}" data-testid="nav-open" `
    + `class="${BTN_BASE} hidden sm:inline-flex">${esc(tr('nav.open'))}</a>`
    + `<button type="button" data-collapse-toggle="nav-menu" aria-controls="nav-menu" `
    + `aria-expanded="false" class="${ICON_BTN} lg:hidden" data-testid="nav-menu-toggle">`
    + `<span class="sr-only">${esc(tr('nav.menu'))}</span>${icon('menu', 'h-6 w-6')}</button></div>`
    + '<div id="nav-menu" class="hidden w-full items-center justify-between lg:order-1 '
    + 'lg:flex lg:w-auto"><ul class="mt-2 flex flex-col font-medium lg:mt-0 lg:flex-row '
    // The language switcher (ADR 0014), rendered per page by src/i18n/html.ts.
    // From lg to xl the gaps go to the switcher, so the row keeps one line (tests/e2e/i18n.spec).
    + 'lg:space-x-0 xl:space-x-2">'
    + `${links.join('')}<!--i18n:switch:item--><li class="min-[375px]:hidden">`
    + '<button type="button" '
    + 'class="flex min-h-12 w-full items-center rounded-lg px-3 text-gray-700 hover:bg-gray-100 '
    + 'dark:text-gray-300 dark:hover:bg-gray-800" data-ambient-toggle '
    + `data-testid="ambient-toggle-menu">${ambientFaces('')}</button></li></ul></div></div>`
    + NAV_CLOSE;
}

function simulator(base: string): string {
  const s = STORY.simulator;
  const picker = MOTIONS.map((m) => `<button type="button" data-testid="motion-${m.id}" `
    + `@click="setMotion('${m.id}')" :aria-pressed="(motion === '${m.id}').toString()" `
    + `:class="motion === '${m.id}' ? 'bg-primary-400 text-gray-950' `
    + `: 'bg-gray-800 text-gray-200 hover:bg-gray-700'" class="min-h-12 min-w-12 flex-1 `
    + `rounded-lg px-3 text-sm font-semibold focus:ring-4 focus:ring-primary-800">`
    + `${esc(m.label)}</button>`);
  return `<div id="simulator" data-testid="simulator" :class="maximised && 'sim-max'" `
    + 'class="dark flex flex-col gap-3 rounded-2xl border border-gray-800 bg-gray-950 p-3 shadow-xl '
    + 'sm:p-4">'
    + '<div class="sim-stage relative overflow-hidden rounded-xl bg-black">'
    + `<img src="${esc(base)}img/portrait.jpg" alt="" width="352" height="292" `
    + 'fetchpriority="high" '
    + 'class="absolute inset-0 h-full w-full object-cover object-right opacity-50">'
    + '<div class="absolute inset-0 bg-gradient-to-r from-black via-black/60 to-transparent">'
    + '</div>'
    // p5, not the 3D skeleton: it is on screen at first paint, where three.js must not load.
    + '<div id="hero-canvas" data-testid="hero-canvas" '
    + 'class="absolute inset-0" role="img" '
    + `aria-label="${esc(s.canvasLabel)}"></div>`
    + '<div class="pointer-events-none absolute left-3 top-3 flex flex-col gap-2">'
    + '<span class="inline-flex w-fit items-center gap-2 rounded-md bg-black/70 px-2.5 py-1 '
    + `font-mono text-xs uppercase tracking-widest text-primary-400">${esc(s.detected)}: `
    + `<span data-testid="sim-detected" x-text="detectedLabel">${esc(s.nothing)}</span></span>`
    + '<span class="w-fit rounded-md bg-black/70 px-2.5 py-1 text-white">'
    + `<span class="block font-mono text-xs uppercase tracking-widest text-gray-400">`
    + `${esc(s.count)}</span><span data-testid="hero-count" x-text="count" `
    + ':data-count="count" data-count="0" '
    + 'class="text-4xl font-black tabular-nums leading-none">0</span></span></div></div>'
    + `<div role="group" aria-label="${esc(STORY.lab.motion)}" class="flex flex-wrap gap-2">`
    + `${picker.join('')}</div>`
    + '<p class="flex flex-wrap items-center gap-x-2 text-xs text-gray-400">'
    + `${esc(s.note)}${sourceChip(s.source)}</p>`
    + '<div class="flex items-start justify-between gap-3">'
    + '<div class="min-h-12 flex-1" aria-live="polite">'
    + `<p class="font-mono text-xs uppercase tracking-widest text-gray-400">${esc(s.faults)}</p>`
    + '<ul data-testid="sim-faults" class="mt-1 space-y-1">'
    + '<template x-for="f in faults" :key="f"><li class="flex items-center gap-2 rounded-md '
    + 'bg-red-950/60 px-2 py-1 text-sm text-red-200" x-text="f"></li></template>'
    + '<li x-show="faults.length === 0" class="flex items-center gap-2 text-sm text-primary-400">'
    + `${icon('check', 'h-4 w-4')}${esc(s.healthy)}</li></ul></div>`
    + '<div class="flex gap-2">'
    + `<button type="button" data-testid="sim-pause" @click="togglePause()" class="${ICON_BTN} `
    + 'bg-gray-800 text-white hover:bg-gray-700" '
    + `:aria-label="paused ? '${esc(s.play)}' : '${esc(s.pause)}'">`
    + `<span x-show="!paused">${icon('pause')}</span>`
    + `<span x-show="paused" x-cloak>${icon('play')}</span></button>`
    + `<button type="button" data-testid="sim-fullscreen" @click="toggleMax()" class="${ICON_BTN} `
    + 'bg-gray-800 text-white hover:bg-gray-700" '
    + `:aria-label="maximised ? '${esc(s.exitFullscreen)}' : '${esc(s.fullscreen)}'">`
    + `${icon('expand')}</button></div></div></div>`;
}

export function hero(base: string): string {
  const h = STORY.hero;
  return '<section class="bg-white pt-24 dark:bg-gray-950">'
    + '<div class="mx-auto grid grid-cols-1 max-w-screen-xl '
    + 'items-center gap-8 px-4 pb-12 lg:grid-cols-12 lg:gap-12 lg:pb-20">'
    + '<div class="lg:col-span-6">'
    + versionAnnouncement(esc(`${base}app/#/zmeny`))
    + '<p class="mb-4 flex items-center gap-3 font-mono text-sm font-semibold uppercase '
    + 'tracking-[0.2em] text-primary-800 dark:text-primary-400"><span class="h-px w-8 '
    + `bg-current"></span>${esc(h.kicker)}</p>`
    + '<h1 class="mb-6 text-4xl font-black uppercase leading-[0.9] tracking-tight text-gray-900 '
    + `dark:text-white min-[360px]:text-5xl sm:text-6xl xl:text-7xl">${esc(h.titleTop)}<br><span class="italic">`
    + `${esc(h.titleBottom.slice(0, -1))}<span class="text-primary-700 dark:text-primary-400">`
    + `${esc(h.titleBottom.slice(-1))}</span></span></h1>`
    + '<p class="mb-8 max-w-xl text-lg text-gray-600 dark:text-gray-300 lg:text-xl">'
    + `${esc(h.lead)}</p>`
    + '<div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">'
    + `<a href="${esc(appHref(base, 'camera'))}" data-testid="landing-start-camera" `
    + 'data-cta="hero" '
    + `class="${BTN_PRIMARY} px-6 text-lg">`
    + `${icon('camera')}${esc(h.camera)}</a>`
    + `<a href="${esc(appHref(base, 'framing'))}" data-testid="landing-framing-check" `
    + `class="${BTN_SECONDARY} px-6 text-lg">${icon('frame')}${esc(h.framing)}</a></div>`
    + '<div class="mt-2 flex flex-wrap gap-x-1">'
    + `<a href="${esc(appHref(base, 'demo'))}" data-testid="landing-start-demo" `
    + `class="${BTN_GHOST}">${icon('play', 'h-4 w-4')}${esc(h.demo)}</a>`
    + `<a href="${esc(appHref(base, 'routine'))}" data-testid="landing-start-routine" `
    + `class="${BTN_GHOST}">${icon('list', 'h-4 w-4')}${esc(h.routine)}</a></div>`
    + '<p class="mt-4 text-sm font-semibold text-gray-900 dark:text-white" '
    + `data-testid="hero-promise">${esc(h.promise)}</p>`
    + '<p class="mt-2 max-w-xl text-sm text-gray-600 dark:text-gray-400" data-testid="hero-method">'
    + `${esc(h.method(SYNTHETIC.events, REAL.reps, !mayClaimAccuracy()))}</p>`
    // On its own line: inside the paragraph its thumb-sized box would spread the last line.
    + `<a href="#metoda" data-testid="hero-method-link" class="${INLINE} -ml-1 text-sm">`
    + `${esc(h.methodLink)}</a></div>`
    + `<div class="lg:col-span-6">${simulator(base)}</div></div></section>`;
}

export function why(base = '/'): string {
  const w = STORY.why;
  const b = STORY.brand;
  return '<section class="border-y border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900"><div class="mx-auto grid grid-cols-1 max-w-screen-xl items-center gap-8 px-4 py-12 '
    + 'md:grid-cols-12 lg:py-20">'
    + '<p class="text-7xl font-black uppercase italic leading-none tracking-tight text-gray-900 '
    + 'dark:text-white md:col-span-5 lg:text-9xl" aria-hidden="true">'
    + `${esc(b.box)}<span class="text-gray-400">+</span><span class="text-primary-700 `
    + `dark:text-primary-400">${esc(b.er)}</span></p>`
    + '<div class="md:col-span-7"><h2 class="mb-4 text-3xl font-extrabold tracking-tight '
    + `text-gray-900 dark:text-white md:text-4xl">${esc(w.title)}</h2>`
    + `<p class="text-lg text-gray-600 dark:text-gray-300 lg:text-xl">${esc(w.body)}</p>`
    + `${sectionCta(appHref(base, 'demo'), tr('next.why'), 'why', false, 'play')}</div>`
    + '</div></section>';
}

export function chart(base = '/'): string {
  const totals = plannedTotals();
  const items = STORY.chart.map((c, i) => `<li id="${esc(c.id)}" `
    + `data-testid="station-${esc(c.id)}" `
    + 'class="relative flex flex-col rounded-xl border border-gray-200 bg-white p-6 '
    + 'dark:border-gray-800 dark:bg-gray-900"><p class="mb-3 flex items-center gap-3 font-mono '
    + 'text-xs font-semibold uppercase tracking-[0.2em] text-primary-800 dark:text-primary-400">'
    + `<span class="tabular-nums">${String(i + 1).padStart(2, '0')}</span>`
    + `<span class="h-px w-6 bg-current"></span>${esc(c.station)}</p>`
    + `<h3 class="mb-3 text-xl font-bold text-gray-900 dark:text-white">${esc(c.title)}</h3>`
    + `<p class="mb-3 text-gray-600 dark:text-gray-300">${esc(typeof c.body === 'function'
      ? c.body(totals) : c.body)}</p>`
    + '<p class="mb-4 border-l-2 border-primary-400 pl-3 text-sm text-gray-700 '
    + `dark:text-gray-300">${esc(c.mechanism)}</p>`
    + '<ul class="mb-4 space-y-2 text-sm text-gray-600 dark:text-gray-400">'
    + c.points.map((p) => '<li class="flex gap-2"><span class="mt-0.5 shrink-0 text-primary-700 '
      + `dark:text-primary-400">${icon('check', 'h-4 w-4')}</span>${esc(p)}</li>`).join('')
    + `</ul><a href="${esc(`${base}app/${c.app}`)}" data-testid="station-open-${esc(c.id)}" `
    + `class="${INLINE} mb-2 mt-auto w-fit">${esc(tr('chart.open'))}</a>`
    + '<div class="flex flex-wrap gap-1 border-t border-gray-200 pt-2 '
    + `dark:border-gray-800">${c.links.map(sourceChip).join('')}</div></li>`);
  return '<section class="bg-white dark:bg-gray-950" aria-labelledby="chorobopis">'
    + '<div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + '<h2 id="chorobopis" class="mb-8 text-3xl font-extrabold tracking-tight text-gray-900 '
    + `dark:text-white md:text-4xl">${esc(STORY.chartTitle)}</h2>`
    + `<ol class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">${items.join('')}</ol>`
    + `${sectionCta(appHref(base, 'routine'), tr('next.chart'), 'chart', false, 'list')}`
    + '</div></section>';
}

export function vitals(base = '/'): string {
  const v = STORY.vitals;
  // The charts draw these same runs in the page (src/landing/charts.ts): their counts name them.
  const elbow = elbowVitals();
  const circles = circleVitals().circles;
  const turns = (d: 'forward' | 'backward') => circles.filter((x) => x.direction === d).length;
  const card = (id: string, c: typeof v.elbow | typeof v.circles, label: string) =>
    `<figure data-frame="${id}" `
    + 'class="flex flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 '
    + 'dark:bg-gray-900 sm:p-6"><figcaption class="mb-3 flex items-start justify-between gap-2">'
    + `<span><span class="block text-lg font-bold text-gray-900 dark:text-white">${esc(c.title)}`
    + `</span><span class="mt-1 block text-sm text-gray-600 dark:text-gray-400">${esc(c.explain)}`
    + `</span></span>${maxButton(id, c.title)}</figcaption>`
    + `<div id="chart-${id}" data-testid="chart-${id}" data-chart="${id}" `
    + `class="chart-box w-full" role="img" aria-label="${esc(label)}"></div>`
    + '<p class="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-gray-500 '
    + `dark:text-gray-400">${esc(v.sourceLabel)}:${sourceChip(c.source)}</p></figure>`;
  return '<section id="vitalni-funkce" class="border-t border-gray-200 bg-gray-50 '
    + 'dark:border-gray-800 dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 '
    + 'lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="mb-4 text-3xl font-extrabold '
    + `tracking-tight text-gray-900 dark:text-white md:text-4xl">${esc(v.title)}</h2>`
    + `<p class="text-lg text-gray-600 dark:text-gray-300">${esc(v.lead)}</p></div>`
    + '<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">'
    + card('elbow', v.elbow, v.elbow.label(countWord('pushups', elbow.reps.length)))
    + card('circles', v.circles, v.circles.label(`${turns('forward')} ${v.turns}`,
      turns('backward')))
    + `</div>${sectionCta(appHref(base, 'analyser'), tr('next.vitals'), 'vitals')}`
    + '</div></section>';
}

export function pipeline(base: string): string {
  const p = STORY.pipeline;
  const svg = pipelines(base);
  return '<section id="technika" class="bg-white dark:bg-gray-950"><div class="mx-auto '
    + 'max-w-screen-xl px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="mb-4 '
    + 'text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white md:text-4xl">'
    + `${esc(p.title)}</h2><p class="text-lg text-gray-600 dark:text-gray-300" `
    + `data-testid="pipeline-lead">${esc(p.lead(p.steps.length))}</p></div>`
    + `<div class="hidden xl:block" data-testid="pipeline-h">${svg.horizontal}</div>`
    + `<div class="mx-auto max-w-sm xl:hidden" data-testid="pipeline-v">${svg.vertical}</div>`
    + '<p class="mt-4 flex flex-wrap items-center gap-x-1 text-sm text-gray-600 '
    + `dark:text-gray-400" data-testid="pipeline-sources">${esc(tr('pipeline.code'))}:`
    + `${p.steps.map((x) => sourceChip({ label: x.path, path: x.path })).join('')}</p>`
    + `<h3 class="mb-2 mt-12 text-2xl font-bold text-gray-900 dark:text-white">`
    + `${esc(STORY.journey.title)}</h3><p class="mb-6 ${LEAD}">${esc(STORY.journey.lead)}</p>`
    + figureImg(base, STORY.journey.figure, STORY.journey.alt)
    + '<div class="format mt-10 dark:format-invert lg:format-lg" data-testid="explainer">'
    + `${p.prose.map(prose).join('')}</div>`
    + tech() + sectionCta('#jak-je-postaveny', tr('next.pipeline'), 'pipeline', false, 'code')
    + '</div></section>';
}

/** The app's page, guide and (for a technique) laboratory of a live card. */
export function tileLinks(base: string, t: Pick<Tile, 'id' | 'group'>): { page: string;
  guide: string; lab: string | null } {
  // A combination, a defence and a stance have an entity kind of their own.
  const kind = t.group === 'exercise' ? 'exercise' : techniqueKindOf({ group: t.group });
  const technique = kind !== 'exercise';
  return {
    page: `${base}app/${entityHref({ kind, id: t.id })}`,
    guide: `${base}app/#/navody?${technique ? 't' : 'ex'}=${encodeURIComponent(t.id)}`,
    lab: technique ? `${base}app/#/laborator?technique=${encodeURIComponent(t.id)}&speed=0.5` : null,
  };
}

/** A Sunday, so the demo journal fills whole weeks and every build draws the same bars. */
const DEMO_DAY = new Date(2026, 11, 6);

/** The weeks of the demo athlete's journal the analyses card shows. */
export function demoWeeks(): Week[] {
  const last = dayOf(DEMO_DAY);
  return weeklyLoad(demoJournal(DEMO_DAY), DEFAULT_GOAL.daysPerWeek,
    dayOf(addDays(DEMO_DAY, 1 - 7 * DEMO_WEEKS)), last, last);
}

const CARD_LINK = 'group flex min-h-12 flex-1 flex-col overflow-hidden rounded-xl border '
  + 'border-gray-200 bg-white hover:border-primary-400 hover:bg-gray-50 focus:outline-none '
  + 'focus:ring-4 focus:ring-primary-700 dark:border-gray-800 dark:bg-gray-900 '
  + 'dark:hover:bg-gray-800 dark:focus:ring-primary-400';
const CARD_TITLE = 'flex items-center gap-2 text-xl font-bold text-gray-900 dark:text-white';

/**
 * The live cards: every exercise and technique of the app, from src/landing/tiles.ts. A card is
 * one link to its page in the app; its settings stand beside it, under a link that is the card's
 * own address (?card=). src/landing/cards.ts plays them; without it each shows its still.
 */
export function techniques(base: string): string {
  const t = STORY.techniques;
  const all = tiles();
  const groups = tileGroups(all);
  const pills = groups.map((g, i) => `<a href="?cg=${g.id}#cviky" data-group-link="${g.id}" `
    + `data-testid="cards-group-${g.id}"${i === 0 ? ' aria-current="true"' : ''} class="inline-flex `
    + 'min-h-12 items-center rounded-full border border-gray-300 px-4 text-sm font-medium '
    + 'text-gray-900 hover:bg-gray-100 focus:ring-4 focus:ring-primary-300 dark:border-gray-700 '
    + 'dark:text-white dark:hover:bg-gray-800 aria-[current]:border-primary-400 '
    + 'aria-[current]:bg-primary-400 aria-[current]:text-gray-950 '
    + 'dark:aria-[current]:bg-primary-400">'
    + `${esc(g.title)}<span class="ml-2 tabular-nums">${g.count}</span></a>`).join('');
  const cards = all.map((x) => {
    const to = tileLinks(base, x);
    const id = esc(x.id);
    const extra = (href: string, text: string, testid: string) => `<a href="${esc(href)}" `
      + `data-testid="${testid}" class="${INLINE}">${esc(text)}</a>`;
    return `<li id="karta-${id}" data-tile="${id}" data-testid="tile-${id}" data-kind="${x.kind}" `
      + `data-group="${x.group}" data-motion="${x.motion}" data-view="${x.view.join(',')}" `
      + `data-speed="${x.speed}" data-stance="${x.stance ?? ''}" data-state="still" `
      + `${x.group === groups[0].id ? '' : 'hidden '}class="tile flex flex-col">`
      + `<a href="${esc(to.page)}" data-card data-testid="card-${id}" `
      + `class="${CARD_LINK}"><span data-stage data-skeleton-slot="${x.kind}:${id}" `
      + 'aria-hidden="true" class="relative block aspect-[4/3] w-full overflow-hidden '
      + `bg-gray-950">${x.still}</span><span class="block p-4">`
      + `<span class="block text-sm text-gray-600 dark:text-gray-400">${esc(x.kicker)}</span>`
      + `<span class="${CARD_TITLE}">${esc(x.name)}${icon('right', 'h-5 w-5 shrink-0')}</span>`
      + `<span class="mt-1 block text-gray-600 dark:text-gray-300">${esc(x.text)}</span></span></a>`
      + `<a href="?card=${id}#cviky" data-toggle data-testid="card-set-${id}" `
      + `aria-expanded="false" aria-controls="panel-${id}" aria-label="${esc(`${t.set}: ${x.name}`)}" `
      + `class="${BTN_GHOST} self-start">${esc(t.set)}</a>`
      + `<div id="panel-${id}" data-panel hidden class="px-1 pb-3"></div>`
      + `<template>${extra(to.guide, t.guide, 'card-guide')}`
      + `${to.lab ? extra(to.lab, t.lab, 'card-lab') : ''}</template></li>`;
  }).join('');
  return '<section id="cviky" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40" aria-labelledby="techniques-title"><div class="mx-auto max-w-screen-xl '
    + 'px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl"><h2 id="techniques-title" '
    + `class="${H2}">${esc(t.title)}</h2><p class="${LEAD}">${esc(t.lead)}</p></div>`
    + `<nav aria-label="${esc(t.groups)}" class="mb-4 flex flex-wrap gap-2">${pills}</nav>`
    + `<button type="button" data-testid="cards-motion" class="${BTN_SECONDARY} mb-4">`
    + `${esc(t.motion)}</button>`
    + '<p hidden role="status" data-testid="cards-note" class="mb-4 text-sm text-gray-700 '
    + `dark:text-gray-300">${esc(t.failed)}</p>`
    + `<ul class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">${cards}</ul>`
    + `${insights(base, all)}${more(t.helpTitle, bullets(t.help), 'cards-help')}`
    + `${sectionCta(appHref(base, 'guides'), tr('next.cards'), 'cards', false, 'book')}`
    + '</div></section>';
}

/** The analyses card and the threshold gauge, both filled at build time by the app's own code. */
function insights(base: string, all: readonly Tile[]): string {
  const t = STORY.techniques;
  const exercises = all.filter((x) => x.kind === 'exercise');
  const href = (id: string) => `${base}app/#/analyzator?ex=${encodeURIComponent(id)}`;
  const [first] = exercises;
  const weeks = demoWeeks();
  const picks = exercises.map((x, i) => `<button type="button" data-gauge-pick="${esc(x.id)}" `
    + `data-motion="${x.motion}" data-href="${esc(href(x.id))}" data-testid="gauge-${esc(x.id)}" `
    + `aria-pressed="${i === 0}" class="${BTN_SECONDARY} px-3 text-sm aria-pressed:bg-primary-400 `
    + 'aria-pressed:text-gray-950 dark:aria-pressed:bg-primary-400 '
    + `dark:aria-pressed:text-gray-950">${esc(x.name)}</button>`).join('');
  return '<div class="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2"><div class="flex flex-col">'
    + `<a href="${esc(appHref(base, 'analyses'))}" data-card data-testid="landing-analyses" `
    + `data-weeks="${weeks.length}" data-source="demo" class="${CARD_LINK} p-4 sm:p-6">`
    + `<span class="${CARD_TITLE} mb-1">${esc(t.analyses)}${icon('right')}</span>`
    + `<span data-load class="block">${loadHtml(weeks, DEFAULT_GOAL.daysPerWeek, false)}</span></a>`
    + '</div><div class="flex flex-col gap-2">'
    + `<a href="${esc(href(first.id))}" data-card data-testid="landing-gauge" `
    + `class="${CARD_LINK} p-4 sm:p-6"><span class="${CARD_TITLE} mb-1"><span>${esc(t.gauge)}: `
    + `<span data-gauge-name>${esc(first.name)}</span></span>${icon('right')}</span>`
    + '<span class="mb-3 block text-sm font-semibold text-gray-700 dark:text-gray-300">'
    + `${esc(INSIGHT.replay)}</span><span data-gauge class="block">`
    + `${gaugeHtml(gaugeReplay(first.id as Exercise, first.motion)(GAUGE_STILL_MS))}</span>`
    + `<span class="mt-3 block text-gray-600 dark:text-gray-300">${esc(t.gaugeLead)}</span></a>`
    + `<div role="group" aria-label="${esc(t.gaugePick)}" class="flex flex-wrap gap-2">${picks}`
    + '</div></div></div>';
}

function tech(): string {
  const t = STORY.tech;
  const versions: Record<string, string> = PKG.devDependencies;
  // The version each line stands on, as package.json pins it.
  const version = (pkg: string | null) => (pkg ? `<p class="mb-1 font-mono text-xs text-gray-500 `
    + `dark:text-gray-400" data-pkg="${esc(pkg)}">${esc(`${pkg} ${versions[pkg]}`)}</p>` : '');
  return '<h3 class="mb-6 mt-16 text-2xl font-bold text-gray-900 dark:text-white">'
    + `${esc(t.title)}</h3>`
    + '<div class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="tech">'
    + t.items.map((x) => `<div data-tech="${esc(x.path)}"><div class="mb-3 flex h-12 w-12 `
      + 'items-center justify-center rounded-lg bg-primary-100 text-primary-800 dark:bg-primary-950 dark:text-primary-400">'
      + `${icon('code', 'h-6 w-6')}</div><h4 class="mb-1 text-lg font-bold text-gray-900 `
      + `dark:text-white">${esc(x.name)}</h4>${version(x.pkg)}`
      + '<p class="text-gray-600 dark:text-gray-400">'
      + `${esc(x.detail)}</p>${sourceChip({ label: x.path, path: x.path })}</div>`).join('')
    + '</div>';
}


const EXT_CHIP = 'inline-flex min-h-12 max-w-full items-center gap-1.5 rounded-lg px-2 text-sm '
  + 'font-medium [overflow-wrap:anywhere] '
  + 'text-primary-800 underline decoration-dotted underline-offset-4 hover:bg-gray-100 '
  + 'hover:decoration-solid dark:text-primary-400 dark:hover:bg-gray-800';

/** A link to another site, as a thumb-sized chip. */
export const externalChip = (label: string, href: string, testid = ''): string =>
  `<a href="${esc(href)}" class="${EXT_CHIP}" rel="noopener"`
  + `${testid ? ` data-testid="${esc(testid)}"` : ''}>${icon('external', 'h-4 w-4')}`
  + `${esc(label)}</a>`;

const H2 = 'mb-4 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white md:text-4xl';
const LEAD = 'text-lg text-gray-600 dark:text-gray-300';

/**
 * A derived figure (static on purpose: it illustrates what the live simulator above cannot show,
 * or a capability not yet on main; rule project.viz-ergonomics). The link opens it at full size.
 */
export function figureImg(base: string, name: string, alt: string, cls = ''): string {
  const f = figure(name);
  return `<a href="${esc(base + f.src)}" class="block rounded-xl focus:ring-4 `
    + `focus:ring-primary-300 ${cls}" data-figure="${esc(name)}" `
    + `aria-label="${esc(`${alt}: ${STORY.figureOpen}`)}">`
    + `<img src="${esc(base + f.src)}" alt="${esc(alt)}" width="${f.width}" `
    + `height="${f.height}" loading="lazy" decoding="async" class="h-auto w-full rounded-xl `
    + 'border border-gray-200 dark:border-gray-800"></a>';
}

/**
 * A section's depth behind one tap: a native disclosure (keyboard and screen reader work
 * without script), the summary thumb-sized, the body a list. Mobile stays short; nothing is lost.
 */
export function more(title: string, body: string, testid: string): string {
  return `<details class="group rounded-xl border border-gray-200 bg-white dark:border-gray-800 `
    + `dark:bg-gray-900" data-testid="${esc(testid)}"><summary class="flex min-h-12 `
    + 'cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 '
    + 'font-semibold text-gray-900 hover:bg-gray-100 focus:ring-4 focus:ring-primary-300 '
    + `dark:text-white dark:hover:bg-gray-800"><span>${esc(title)}</span>`
    + `<span class="transition-transform group-open:rotate-90 motion-reduce:transition-none">`
    + `${icon('right', 'h-5 w-5')}</span></summary>`
    + `<div class="px-4 pb-4 text-gray-600 dark:text-gray-300">${body}</div></details>`;
}

const bullets = (items: readonly string[]): string => '<ul class="space-y-2">'
  + items.map((x) => '<li class="flex gap-2"><span class="mt-0.5 shrink-0 text-primary-700 '
    + `dark:text-primary-400">${icon('check', 'h-4 w-4')}</span><span>${esc(x)}</span></li>`)
    .join('') + '</ul>';

/**
 * A whole card that is one link (the `[data-card]` contract): hover, pressed and a visible focus
 * ring on the card itself, the count it shows in `data-count`.
 */
export function cardLink(href: string, testid: string, count: number, mark: string,
  title: string, lead: string): string {
  return `<a href="${esc(href)}" data-card data-testid="${esc(testid)}" data-count="${count}" `
    + 'class="group flex min-h-12 flex-col rounded-xl border border-gray-200 bg-white p-6 '
    + 'hover:border-primary-400 hover:bg-gray-50 focus:outline-none focus:ring-4 '
    + 'focus:ring-primary-700 active:scale-[0.99] dark:border-gray-800 dark:bg-gray-900 '
    + 'dark:hover:bg-gray-800 dark:focus:ring-primary-400 motion-reduce:transform-none">'
    + '<span class="mb-2 inline-flex items-center gap-2 text-xl font-bold text-primary-800 '
    + `dark:text-primary-400">${mark}${esc(title)}<span class="transition-transform `
    + 'group-hover:translate-x-1 motion-reduce:transition-none">'
    + `${icon('right', 'h-5 w-5')}</span></span>`
    + `<span class="text-gray-600 dark:text-gray-400">${esc(lead)}</span></a>`;
}

/**
 * The framing check on a virtual camera (src/landing/viewfinder.ts): the visitor moves the camera
 * with two sliders or one of the situations, the app's own check judges every frame, and the call
 * to action runs the same check on the visitor's camera in the app. State is in the address
 * (?vf=&vz=&vx=, ?max=zaber).
 */
export function framingCheck(base: string): string {
  const f = STORY.framing;
  const picker = VIEW_MOTIONS.map((m) => `<button type="button" data-testid="vf-motion-${m.id}" `
    + `@click="viewSet({ motion: '${m.id}' })" `
    + `:aria-pressed="(view.motion === '${m.id}').toString()" `
    + `:class="view.motion === '${m.id}' ? 'bg-primary-400 text-gray-950' `
    + ': \'bg-gray-100 text-gray-900 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 '
    + 'dark:hover:bg-gray-700\'" class="min-h-12 min-w-12 flex-1 rounded-lg px-3 text-sm '
    + `font-semibold focus:ring-4 focus:ring-primary-300">${esc(m.label)}</button>`);
  const presets = PRESETS.map((x) => `<button type="button" data-testid="vf-preset-${x.id}" `
    + `x-show="[${x.motions.map((m) => `'${m}'`).join(',')}].includes(view.motion)" `
    + `${x.motions.includes(VIEW_DEFAULTS.motion) ? '' : 'x-cloak style="display: none" '}`
    + `@click="viewSet({ zoom: ${x.params.zoom}, shift: ${x.params.shift} })" `
    + `class="${BTN_SECONDARY} px-3 text-sm">${esc(x.label)}</button>`);
  const range = (id: string, label: string, r: { min: number; max: number; step: number },
    key: 'zoom' | 'shift', out: string) => `<div><label for="${id}" class="mb-1 flex `
    + 'justify-between text-sm font-medium text-gray-900 dark:text-white">'
    + `<span>${esc(label)}</span><span class="tabular-nums" x-text="${out}"></span></label>`
    + `<input id="${id}" data-testid="${id}" type="range" min="${r.min}" max="${r.max}" `
    + `step="${r.step}" :value="view.${key}" `
    + `@input="viewSet({ ${key}: Number($event.target.value) })" `
    + 'class="h-12 w-full cursor-pointer accent-primary-500"></div>';
  const label = 'mb-1 text-sm font-medium text-gray-900 dark:text-white';
  return '<section id="zaber" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40"><div class="mx-auto grid max-w-screen-xl grid-cols-1 gap-x-8 gap-y-6 '
    + 'px-4 py-12 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:py-20">'
    + `<div class="lg:col-span-5"><h2 class="${H2}">${esc(f.title)}</h2>`
    + `<p class="${LEAD}">${esc(f.lead)}</p></div>`
    // The picture and everything that drives it are one box, so full screen keeps the controls.
    + '<div class="lg:col-span-7 lg:row-span-2"><div data-testid="viewfinder-box" '
    + ':class="viewMax && \'sim-max\'" class="vf-box dark flex flex-col gap-4 rounded-2xl border '
    + 'border-gray-800 bg-gray-950 p-3 shadow-xl sm:p-4"><div class="flex flex-col gap-3">'
    // Drawn in the picture's own 2D coordinates, not by the 3D skeleton: the framing check judges
    // where the joints lie in the image, and its overlay must line up with them.
    + '<div id="viewfinder" data-testid="viewfinder" '
    + 'class="relative aspect-[4/3] w-full shrink-0 overflow-hidden '
    + 'rounded-xl bg-gradient-to-b from-gray-800 to-gray-900">'
    + '<svg class="absolute inset-0 h-full w-full" viewBox="0 0 100 75" role="img" '
    + `aria-label="${esc(f.label)}">`
    + '<g data-vf-bones fill="none" stroke="#d9f63f" stroke-width="1.2" '
    + 'stroke-linecap="round"></g></svg>'
    + '<div data-vf-overlay data-testid="framing" class="absolute inset-0"></div></div>'
    + '<div data-vf-details data-testid="vf-details" class="flex min-h-36 flex-col gap-2 '
    + 'sm:min-h-16"></div>'
    + '<div class="flex items-start justify-between gap-3">'
    + `<p class="flex flex-wrap items-center gap-x-2 text-xs text-gray-400">${esc(f.reads)}`
    + `${sourceChip(f.source)}</p><div class="flex shrink-0 gap-2">`
    + `<button type="button" data-testid="vf-pause" @click="toggleViewPause()" `
    + `class="${ICON_BTN} bg-gray-800 text-white hover:bg-gray-700" `
    + `:aria-label="viewPaused ? '${esc(f.play)}' : '${esc(f.pause)}'">`
    + `<span x-show="!viewPaused">${icon('pause')}</span>`
    + `<span x-show="viewPaused" x-cloak>${icon('play')}</span></button>`
    + `<button type="button" data-testid="vf-fullscreen" @click="toggleViewMax()" `
    + `class="${ICON_BTN} bg-gray-800 text-white hover:bg-gray-700" `
    + `:aria-label="viewMax ? '${esc(f.exitFullscreen)}' : '${esc(f.fullscreen)}'">`
    + `${icon('expand')}</button></div></div></div>`
    + `<div data-testid="vf-controls"><p class="${label}">${esc(f.presets)}</p>`
    + `<div class="mb-4 grid grid-cols-2 gap-2">${presets.join('')}</div>`
    + `<p class="${label}">${esc(f.motion)}</p>`
    + `<div role="group" aria-label="${esc(f.motion)}" class="mb-4 flex flex-wrap gap-2">`
    + `${picker.join('')}</div>`
    + range('vf-zoom', f.zoom, ZOOM, 'zoom', "view.zoom.toLocaleString('cs-CZ') + '×'")
    + range('vf-shift', f.shift, SHIFT, 'shift',
      "Math.round(view.shift * 100).toLocaleString('cs-CZ') + ' % šířky'")
    + `<p class="mt-2 text-sm text-gray-400">${esc(f.units)}</p></div></div></div>`
    + '<div class="lg:col-span-5"><div class="flex flex-col gap-2">'
    + more(f.howTitle, `<ol class="list-decimal space-y-2 pl-5">${f.how.map((x) =>
      `<li>${esc(x)}</li>`).join('')}</ol>`, 'framing-how')
    + more(f.adviceTitle, '<dl class="space-y-3">' + f.advice.map((a) => '<div>'
      + `<dt class="font-semibold text-gray-900 dark:text-white">${esc(a.text)}</dt>`
      + `<dd>${esc(a.why)}</dd><dd class="mt-1 text-sm font-medium text-primary-800 `
      + `dark:text-primary-400">${esc(a.fix)}</dd></div>`).join('') + '</dl>',
    'framing-advice-guide')
    + more(f.limitsTitle, bullets(f.limits), 'framing-limits') + '</div>'
    + `<a href="${esc(appHref(base, 'framing'))}" data-testid="framing-cta" data-cta="framing" `
    + `class="${BTN_PRIMARY} mt-6 w-full sm:w-auto">${icon('camera')}${esc(f.cta)}</a>`
    + `<p class="mt-2 text-sm text-gray-600 dark:text-gray-400">${esc(f.ctaNote)}</p></div>`
    + '</div></section>';
}

/**
 * Method and sample (plan issue I014): how BoxER measures, the labelled sample behind every
 * number, no accuracy figure before the pilot's stage B, the replay the visitor runs with their
 * own camera noise, and the plans and glossary the app holds (plan issue I025).
 */
export function method(base: string, real: Real = REAL): string {
  const m = STORY.method;
  const card = 'flex flex-col rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 '
    + 'dark:bg-gray-900';
  const h3 = 'mb-3 text-xl font-bold text-gray-900 dark:text-white';
  const dt = 'text-sm font-semibold text-gray-900 dark:text-white';
  const dd = 'mb-3 text-gray-600 dark:text-gray-400';
  const terms = glossarySamples().map((e) => `<a href="${esc(termHref(base, e.id))}" `
    + `data-testid="landing-term-${esc(e.id)}" class="${BTN_SECONDARY} px-3 text-sm">`
    + `${esc(e.name)}</a>`).join('');
  return '<section id="metoda" class="bg-white dark:bg-gray-950" aria-labelledby="metoda-title">'
    + '<div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl">'
    + `<h2 id="metoda-title" class="${H2}">${esc(m.title)}</h2><p class="${LEAD}">`
    + `${esc(m.lead)}</p></div><div class="grid grid-cols-1 gap-4 lg:grid-cols-3">`
    + `<article class="${card}" data-testid="method"><h3 class="${h3}">${esc(m.how)}</h3>`
    + '<ol class="mb-4 space-y-3 text-gray-600 dark:text-gray-300">'
    + m.steps.map((x, i) => '<li class="flex gap-3"><span class="mt-0.5 flex h-6 w-6 shrink-0 '
      + 'items-center justify-center rounded-full bg-primary-100 font-mono text-xs font-bold '
      + 'text-primary-900 dark:bg-primary-950 dark:text-primary-300">'
      + `${i + 1}</span><span>${esc(x)}</span></li>`).join('')
    + `</ol><div class="mt-auto">${sourceChip(m.rules)}</div></article>`
    + `<article class="${card}" data-testid="sample"><h3 class="${h3}">${esc(m.sample)}</h3>`
    + `<dl><dt class="${dt}">${esc(m.synthetic)}</dt><dd class="${dd}" `
    + 'data-testid="sample-synthetic" '
    + `data-events="${SYNTHETIC.events}">${esc(m.syntheticBody({ ...SYNTHETIC,
      parts: partsOf(SYNTHETIC) }))}</dd>`
    + `<dt class="${dt}">${esc(m.real)}</dt><dd class="${dd}" data-testid="sample-real" `
    + `data-reps="${real.reps}">${esc(m.realBody(real))}</dd>`
    + `<dt class="${dt}">${esc(m.accuracy)}</dt><dd class="${dd}" data-testid="sample-accuracy">`
    + `${esc(mayClaimAccuracy(real) ? m.accuracyBody(real) : m.accuracyHeld)}</dd></dl>`
    + '<p class="mb-4 border-l-2 border-primary-400 pl-3 text-sm text-gray-700 dark:text-gray-300" '
    + `data-testid="sample-stage-b">${esc(m.stageB(STAGE_B))}</p>`
    + `<div class="mt-auto">${sourceChip(m.roadmap)}</div></article>`
    + `<article class="${card}" data-testid="replay-card"><h3 class="${h3}">${esc(m.replay)}</h3>`
    + `<p class="mb-4 text-gray-600 dark:text-gray-300">${esc(m.replayLead(DEMO_FPS))}</p>`
    + '<div class="mb-2"><label for="replay-noise" class="mb-1 flex justify-between text-sm '
    + `font-medium text-gray-900 dark:text-white"><span>${esc(m.noise)}</span>`
    + `<span class="tabular-nums" x-text="rnoise.toLocaleString('cs-CZ') + ' ${m.noiseUnit}'">`
    + '</span></label><input id="replay-noise" data-testid="replay-noise" type="range" min="0" '
    + `max="${REPLAY_NOISE_MAX}" step="${REPLAY_NOISE_STEP}" :value="rnoise" `
    + '@change="replaySet(Number($event.target.value))" '
    + 'class="h-12 w-full cursor-pointer accent-primary-500"></div>'
    + '<div id="replay" data-testid="landing-replay" aria-live="polite">'
    + `${pendingHtml()}</div>`
    + `<p class="mt-3 text-sm text-gray-600 dark:text-gray-400">${esc(m.tableNote)}</p>`
    + `<div class="mt-auto pt-2">${sourceChip(m.replaySource)}</div></article></div>`
    + '<div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">'
    + more(m.useTitle, bullets(m.use), 'method-how')
    + more(m.limitsTitle, bullets(m.limits), 'method-limits') + '</div>'
    + `<h3 class="mb-4 mt-12 text-2xl font-bold text-gray-900 dark:text-white">${esc(m.app)}</h3>`
    + '<div class="grid grid-cols-1 gap-4 md:grid-cols-2">'
    + cardLink(appHref(base, 'plans'), 'landing-plans', PLAN_COUNT, icon('list'),
      m.plans(PLAN_COUNT), m.plansLead)
    + cardLink(appHref(base, 'glossary'), 'landing-glossary', GLOSSARY_COUNT, icon('book'),
      m.glossary(GLOSSARY_COUNT), m.glossaryLead)
    + '</div><div class="mt-4 flex flex-wrap items-center gap-2">'
    + `<span class="text-sm text-gray-600 dark:text-gray-400">${esc(m.termsLead)}</span>`
    + `${terms}</div>`
    + `${sectionCta(appHref(base, 'plans'), tr('next.method'), 'method', false, 'list')}`
    + '</div></section>';
}

/** The hook under the hero: what the page measures, in four numbers read from the code, each a
 *  link to the place in the app where that number is (the uploads counted by the build). */
export function teaser(base = '/', uploads = uploadCalls()): string {
  const t = STORY.teaser;
  return '<section class="bg-white dark:bg-gray-950" data-testid="teaser">'
    + '<div class="mx-auto max-w-screen-xl px-4 pb-12">'
    + '<div class="rounded-2xl border border-gray-200 bg-gray-50 p-6 dark:border-gray-800 '
    + 'dark:bg-gray-900 lg:p-8"><div class="mb-6 flex flex-col justify-between gap-4 md:flex-row '
    + 'md:items-end"><div><h2 class="mb-2 text-2xl font-extrabold tracking-tight text-gray-900 '
    + `dark:text-white">${esc(t.title)}</h2><p class="${LEAD}">${esc(t.lead)}</p></div>`
    + `<a href="#vitalni-funkce" data-cta="teaser" class="${BTN_SECONDARY} shrink-0">`
    + `${esc(t.more)}</a></div>`
    + '<ul class="grid grid-cols-2 gap-6 md:grid-cols-4">'
    + t.stats.map((x) => {
      const value = x.value ?? uploads;
      return `<li class="flex"><a href="${esc(`${base}app/${x.href}`)}" data-stat="${x.id}" `
        + `data-value="${value}" data-testid="teaser-${x.id}" class="flex min-h-12 flex-1 `
        + 'flex-col rounded-lg p-2 hover:bg-gray-100 focus:ring-4 focus:ring-primary-300 '
        + 'dark:hover:bg-gray-800"><span class="order-2 text-sm text-gray-600 dark:text-gray-400">'
        + `${esc(x.label)}</span><span class="order-1 text-4xl font-black tabular-nums `
        + `text-primary-700 dark:text-primary-400">${value}</span></a></li>`;
    }).join('')
    + '</ul></div></div></section>';
}

/**
 * The laboratory: the motion picker, the speed and the camera-noise sliders, a full-screen
 * toggle, and four charts the real analysers compute in the page (src/landing/lab.ts). State is
 * in the address (?lab=&speed=&noise=, ?max=lab).
 */
export function laboratory(base = '/'): string {
  const l = STORY.lab;
  const picker = MOTIONS.map((m) => `<button type="button" data-testid="lab-motion-${m.id}" `
    + `@click="labSet({ motion: '${m.id}' })" `
    + `:aria-pressed="(lab.motion === '${m.id}').toString()" `
    + `:class="lab.motion === '${m.id}' ? 'bg-primary-400 text-gray-950' `
    + ': \'bg-gray-100 text-gray-900 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 '
    + 'dark:hover:bg-gray-700\'" class="min-h-12 min-w-12 flex-1 rounded-lg px-3 text-sm '
    + `font-semibold focus:ring-4 focus:ring-primary-300">${esc(m.label)}</button>`);
  const range = (id: string, label: string, value: string, attrs: string, out: string) =>
    `<div><label for="${id}" class="mb-1 flex justify-between text-sm font-medium `
    + `text-gray-900 dark:text-white"><span>${esc(label)}</span><span class="tabular-nums" `
    + `x-text="${out}"></span></label><input id="${id}" data-testid="${id}" type="range" `
    + `${attrs} :value="${value}" class="h-12 w-full cursor-pointer accent-primary-500"></div>`;
  const charts = LAB_CHARTS.map((id) => {
    const c = l.charts[id];
    return `<figure data-frame="${id}" class="flex flex-col rounded-xl border border-gray-200 `
      + 'bg-white p-4 dark:border-gray-800 dark:bg-gray-900"><figcaption class="mb-2 flex '
      + 'items-start justify-between gap-2"><span><span class="block '
      + `text-lg font-bold text-gray-900 dark:text-white">${esc(c.title)}</span>`
      + '<span class="mt-1 block text-sm text-gray-600 dark:text-gray-400">'
      + `${esc(c.explain)}</span></span>${maxButton(id, c.title)}</figcaption>`
      + `<div data-testid="${id}" data-lab-chart="${id}" `
      + `class="chart-box w-full" role="img" aria-label="${esc(c.title)}"></div></figure>`;
  });
  return '<section id="laborator" class="border-t border-gray-200 bg-white dark:border-gray-800 '
    + 'dark:bg-gray-950"><div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + `<div class="mb-8 max-w-3xl"><h2 class="${H2}">${esc(l.title)}</h2>`
    + `<p class="${LEAD}">${esc(l.lead)}</p></div>`
    + '<div data-testid="lab" :class="labMax && \'sim-max\'" class="flex flex-col gap-4 '
    + 'rounded-2xl bg-gray-50 p-3 dark:bg-gray-950 sm:p-4">'
    + '<div class="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">'
    + `<div class="lg:col-span-5"><p class="mb-1 text-sm font-medium text-gray-900 `
    + `dark:text-white">${esc(l.motion)}</p><div role="group" aria-label="${esc(l.motion)}" `
    + `class="flex flex-wrap gap-2">${picker.join('')}</div></div>`
    + '<div class="lg:col-span-3">'
    + range('lab-speed', l.speed, 'SPEEDS.indexOf(lab.speed)',
      `min="0" max="${SPEEDS.length - 1}" step="1" `
      + '@input="labSet({ speed: SPEEDS[Number($event.target.value)] })"',
      "lab.speed.toLocaleString('cs-CZ') + '×'")
    + '</div><div class="lg:col-span-3">'
    + range('lab-noise', l.noise, 'lab.noise',
      `min="0" max="${NOISE_MAX}" step="${NOISE_STEP}" `
      + '@input="labSet({ noise: Number($event.target.value) })"',
      `lab.noise.toLocaleString('cs-CZ') + ' ${l.noiseUnit}'`)
    + '</div><div class="flex justify-end lg:col-span-1">'
    + `<button type="button" data-testid="lab-fullscreen" @click="toggleLabMax()" `
    + `class="${ICON_BTN} border border-gray-200 dark:border-gray-700" `
    + `:aria-label="labMax ? '${esc(l.exitFullscreen)}' : '${esc(l.fullscreen)}'">`
    + `${icon('expand')}</button></div></div>`
    + `<div class="grid grid-cols-1 gap-4 lg:grid-cols-2" data-testid="lab-charts">${charts.join('')}</div>`
    + `<p class="text-sm text-gray-600 dark:text-gray-400">${esc(l.live)}</p>`
    + '<div id="lab-live" data-testid="lab-live" class="min-h-96"></div>'
    + `</div>${sectionCta(appHref(base, 'lab3d'), tr('next.lab'), 'lab')}</div></section>`;
}

/** A catalogue message, filled in the page's language when the page is built (src/i18n/html.ts). */
const msg = (key: string): string => `{{t:${key}}}`;

/**
 * One live card: one link to where its feature is in the app, the 3D component mounted over
 * its still by src/landing/carousel.ts while the slide is shown, the title and what plays; under
 * it, a link to the feature's entry of the news and the release that made it news.
 */
export function liveSlide(x: LiveCard, i: number, n: number): string {
  return `<div x-show="slide === ${i}" `
    + 'x-transition:enter="transition-opacity duration-500 motion-reduce:transition-none" '
    + 'x-transition:enter-start="opacity-0" x-transition:enter-end="opacity-100" '
    + `${i === 0 ? '' : 'x-cloak style="display: none" '}`
    + `data-testid="slide-${i}" data-slide="${i}" data-news="${esc(x.id)}" data-state="still" `
    + `role="group" aria-roledescription="slide" `
    + `aria-label="${msg('news.carousel.slide')} ${i + 1} / ${n}">`
    + `<a href="${esc(x.href)}" data-card data-testid="slide-link-${i}" class="${CARD_LINK}">`
    + `<span data-stage data-clip="${esc(JSON.stringify(x.clip))}" aria-hidden="true" `
    + 'class="relative block aspect-[4/3] w-full overflow-hidden bg-gray-950 sm:aspect-[16/9]">'
    + `${x.still}</span><span class="block p-4">`
    + '<span class="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-400">'
    + '<span class="rounded-sm bg-primary-100 px-2 py-0.5 text-xs font-medium text-primary-800 '
    + `dark:bg-primary-950 dark:text-primary-300">${msg('news.carousel.plays')}</span>`
    + `<span data-plays>${x.plays.map(msg).join(' · ')}</span></span>`
    + `<span class="${CARD_TITLE} mt-1">${msg(x.title)}${icon('right', 'h-5 w-5 shrink-0')}</span>`
    + '</span></a>'
    + `<a href="${esc(x.news)}" class="${BTN_GHOST} mt-1" data-testid="slide-news-${i}">`
    + `${msg('news.carousel.entry')} v${esc(x.version)}</a></div>`;
}

/**
 * A Flowbite Pro carousel driven by Alpine (src/landing/main.ts): previous and next, one button
 * per slide, a pause control, arrow keys, no autoplay under reduced motion, a cross-fade only.
 * Its cards are the news's (src/landing/live-cards.ts); its words the catalogue's, so the
 * section speaks the page's language (`{{lang}}`).
 */
export function carousel(base: string, cards: readonly LiveCard[] = liveCards(base)): string {
  const n = cards.length;
  const items = cards.map((x, i) => liveSlide(x, i, n));
  const dots = cards.map((_, i) => `<button type="button" @click="go(${i})" `
    + `data-testid="slide-dot-${i}" :aria-current="(slide === ${i}).toString()" `
    + `aria-label="${msg('news.carousel.slide')} ${i + 1}" class="flex h-12 w-12 items-center `
    + 'justify-center rounded-full focus:ring-4 focus:ring-primary-300">'
    + `<span class="h-3 w-3 rounded-full" :class="slide === ${i} ? 'bg-primary-500' `
    + ': \'bg-gray-300 dark:bg-gray-600\'"></span></button>');
  const nav = (dir: 'prev' | 'next') => `<button type="button" @click="${dir}()" `
    + `data-testid="slide-${dir}" `
    + `aria-label="${msg(dir === 'prev' ? 'news.carousel.previous' : 'news.carousel.next')}" `
    + `class="${ICON_BTN} border border-gray-200 dark:border-gray-700">`
    + `${icon(dir === 'prev' ? 'left' : 'right', 'h-6 w-6')}</button>`;
  return '<section id="ukazky" lang="{{lang}}" class="border-t border-gray-200 bg-gray-50 '
    + 'dark:border-gray-800 dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 '
    + `lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="${H2}">${msg('news.carousel.title')}</h2>`
    + `<p class="${LEAD}">${msg('news.carousel.lead')}</p>`
    + `<p class="mt-2 text-sm text-gray-600 dark:text-gray-400">${msg('news.carousel.reduced')}`
    + '</p></div>'
    + `<div data-testid="carousel" class="relative" role="region" aria-roledescription="carousel" `
    + `aria-label="${msg('news.carousel.label')}" tabindex="0" `
    + '@keydown.arrow-left.prevent="prev()" @keydown.arrow-right.prevent="next()" '
    + '@mouseenter="hold(true)" @mouseleave="hold(false)" @focusin="hold(true)" '
    + '@focusout="hold(false)">'
    + `<div aria-live="polite" class="mx-auto max-w-3xl">${items.join('')}</div>`
    + '<p hidden role="status" data-testid="carousel-failed" class="mt-2 text-center text-sm '
    + `text-gray-700 dark:text-gray-300">${msg('news.carousel.failed')}</p>`
    + '<div class="mt-4 flex flex-wrap items-center justify-center gap-2">'
    + nav('prev')
    + `<div class="flex flex-wrap justify-center">${dots.join('')}</div>`
    + nav('next')
    + `<button type="button" @click="togglePlay()" data-testid="slide-play" class="${ICON_BTN} `
    + 'border border-gray-200 dark:border-gray-700" '
    + `data-pause="${msg('news.carousel.pause')}" data-play="${msg('news.carousel.play')}" `
    + ':aria-label="playing ? $el.dataset.pause : $el.dataset.play" '
    + ':aria-pressed="(!playing).toString()">'
    + `<span x-show="playing">${icon('pause')}</span>`
    + `<span x-show="!playing" x-cloak>${icon('play')}</span></button>`
    + `</div></div>${sectionCta('#novinky', msg('news.carousel.all'), 'carousel')}`
    + '</div></section>';
}

/** The releases of a news list, newest first, each with the entries it made news. */
const byRelease = (entries: readonly NewsEntry[]): Array<[NewsEntry, NewsEntry[]]> => {
  const out = new Map<string, NewsEntry[]>();
  for (const e of entries) out.set(e.version, [...(out.get(e.version) ?? []), e]);
  return [...out.values()].map((list) => [list[0], list]);
};

/**
 * What landed lately (src/landing/news.ts): a Flowbite timeline of the releases, each with the
 * features its feat changes name, every word the catalogue's in the page's language. An entry
 * leads to the feature's place, to the changes that made it news (#/zmeny filtered) and to its
 * document; a live card of the carousel leads to its entry here (`#novinka-<id>`).
 */
export function news(base: string, entries: readonly NewsEntry[] = newsEntries()): string {
  const feature = (id: string, field: string) => msg(`showcase.feature.${id}.${field}`);
  const entry = (e: NewsEntry) => `<li id="${newsAnchor(e.id)}" data-testid="news-${esc(e.id)}" `
    + `data-news="${esc(e.id)}" class="flex scroll-mt-24 flex-col rounded-xl border `
    + 'border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-6">'
    + `<h4 class="mb-2 text-lg font-bold text-gray-900 dark:text-white">${feature(e.id, 'title')}`
    + `</h4><p class="mb-4 text-gray-600 dark:text-gray-300">${feature(e.id, 'line')}</p>`
    + '<div class="mt-auto flex flex-wrap items-center gap-2">'
    + `<a href="${esc(base + e.opens)}" class="${BTN_SECONDARY}" `
    + `data-testid="news-open-${esc(e.id)}">${feature(e.id, 'action')}</a>`
    + `<a href="${esc(`${base}app/${changesHref(e)}`)}" class="${BTN_GHOST}" `
    + `data-testid="news-changes-${esc(e.id)}">${msg('news.list.changes')}</a>`
    + (e.doc ? sourceChip({ label: e.doc, path: e.doc }) : '')
    + '</div></li>';
  const release = ([r, list]: [NewsEntry, NewsEntry[]]) => '<li class="mb-10 ms-6" '
    + `data-testid="news-at-${esc(r.version)}">`
    + '<span class="absolute -start-3 flex h-6 w-6 items-center justify-center rounded-full '
    + 'bg-primary-100 ring-8 ring-white dark:bg-primary-900 dark:ring-gray-950">'
    + `${icon('check', 'h-3.5 w-3.5 text-primary-800 dark:text-primary-300')}</span>`
    + '<h3 class="mb-1 text-lg font-semibold text-gray-900 dark:text-white">'
    + `<a href="${esc(`${base}app/#/zmeny?v=${r.version}`)}" class="${INLINE}" `
    + `data-testid="news-version-${esc(r.version)}">v${esc(r.version)}</a></h3>`
    + '<time class="mb-4 block text-sm text-gray-500 dark:text-gray-400" '
    + `datetime="${esc(r.date)}">${esc(r.date)}</time>`
    + `<ul class="grid grid-cols-1 gap-4 lg:grid-cols-2">${list.map(entry).join('')}</ul></li>`;
  return '<section id="novinky" lang="{{lang}}" class="bg-white dark:bg-gray-950"><div '
    + 'class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + `<div class="mb-8 max-w-3xl"><h2 class="${H2}">${msg('news.list.title')}</h2>`
    + `<p class="${LEAD}">${msg('news.list.lead')}</p></div>`
    + '<ol class="relative ms-3 border-s border-gray-200 dark:border-gray-700" '
    + `data-testid="news-list">${byRelease(entries).map(release).join('')}</ol>`
    + `${sectionCta(`${base}app/#/zmeny?kind=feat`, msg('news.list.all'), 'news')}</div></section>`;
}

/** The Po porodu programme: its own entry, which opens the app in the pink theme on its page.
 *  Every word is the programme's data (content/postpartum/programme.json). */
export function postpartum(base: string): string {
  const l = PROGRAMME.landing;
  const styles = [...new Set(Object.values(PROGRAMME.moves).map((m) => m.style))];
  // Each style opens the programme's days that train it (src/ui/postpartum.ts ?style=).
  const styleHref = (s: string) => `${postpartumHref(`${base}app/`)}?style=${encodeURIComponent(s)}`;
  return '<section id="po-porodu" class="border-t border-pink-200 bg-pink-50 '
    + 'dark:border-gray-800 dark:bg-gray-900/40" data-testid="landing-postpartum">'
    + '<div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20"><div class="max-w-3xl">'
    + '<p class="mb-2 text-sm font-semibold tracking-wide text-pink-800 uppercase '
    + `dark:text-pink-300">${esc(localized(l.kicker))}</p>`
    + `<h2 class="${H2}">${esc(localized(l.title))}</h2>`
    + `<p class="${LEAD}">${esc(localized(l.body))}</p>`
    + '<ul class="mt-4 flex flex-wrap gap-2">' + styles.map((s) => `<li><a href="${esc(
      styleHref(s))}" data-style="${esc(s)}" data-testid="postpartum-style-${esc(s)}" `
      + 'class="inline-flex min-h-12 min-w-12 items-center justify-center rounded-md bg-white px-3 '
      + 'text-sm text-gray-800 hover:bg-pink-100 focus:ring-4 focus:ring-pink-300 dark:bg-gray-800 dark:text-gray-200 '
      + `dark:hover:bg-gray-700">${esc(localized(PROGRAMME.styles[s]))}</a></li>`).join('')
    + '</ul>'
    + sectionCta(postpartumHref(`${base}app/`), localized(l.open), 'postpartum', true, 'heart',
      'postpartum-open')
    + '</div></div></section>';
}

/** BoxER among the Prismatic family: who they are, and what BoxER shares with them. */
export function family(base: string): string {
  const f = STORY.family;
  const byId = Object.fromEntries(FAMILY.map((x) => [x.id, x]));
  return '<section id="prismatic" class="border-t border-gray-200 bg-gray-50 '
    + 'dark:border-gray-800 dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 '
    + `lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="${H2}">${esc(f.title)}</h2>`
    + `<p class="${LEAD}">${esc(f.lead)}</p></div>`
    + figureImg(base, f.figure, f.alt, 'mb-10')
    + '<div class="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">'
    + FAMILY.map((x) => `<article data-testid="family-${esc(x.id)}" class="flex flex-col `
      + 'rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">'
      + `<h3 class="mb-1 text-xl font-bold text-gray-900 dark:text-white">${esc(x.name)}</h3>`
      + '<p class="mb-3 text-sm font-semibold text-primary-800 dark:text-primary-400">'
      + `${esc(x.role.cs)}</p><p class="mb-4 text-gray-600 dark:text-gray-400">${esc(x.body.cs)}`
      + '</p><div class="mt-auto flex flex-wrap gap-1">'
      + externalChip(f.site, x.url, `family-site-${x.id}`)
      + externalChip(f.source, x.source) + '</div></article>').join('')
    + `</div><h3 class="mb-6 mt-12 text-2xl font-bold text-gray-900 dark:text-white">`
    + `${esc(f.shared)}</h3><ul class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">`
    + SHARED.map((x) => `<li data-testid="shared-${esc(x.id)}"><h4 class="mb-1 text-lg `
      + `font-bold text-gray-900 dark:text-white">${esc(x.title.cs)}</h4>`
      + '<p class="text-sm font-medium text-gray-500 dark:text-gray-400">'
      + `${esc(byId[x.from].name)}</p><p class="mt-1 text-gray-600 dark:text-gray-400">`
      + `${esc(x.body.cs)}</p>${sourceChip({ label: x.path, path: x.path })}</li>`).join('')
    + `</ul>${sectionCta('#jak-je-postaveny', tr('next.family'), 'family')}</div></section>`;
}

/** A row's name as the app shows it: an exercise's, else its glossary entry's, else its id (a
 *  constant is named by its identifier). Node-safe: the entity registry needs Vite's glob. */
export const refName = (r: Ref): string => (r.kind === 'exercise'
  ? EXERCISE_NAME[r.id as Exercise] : entryById(r.id)?.name ?? r.id);

/** algoglyph: what it is, and the plates that explain BoxER's mechanics. */
export function algoglyph(base: string): string {
  const a = STORY.algoglyph;
  // The rows of the app each plate explains (PLATES `about`), each its entity page; a plate that
  // explains no row leads to the place where its subject is used.
  const about = (p: (typeof PLATES)[number]) => [
    ...p.about.map((r) => `<a href="${esc(`${base}app/${entityHref(r)}`)}" `
      + `data-about="${esc(`${r.kind}/${r.id}`)}" class="${LINK_CHIP}">${esc(refName(r))}</a>`),
    ...p.app ? [`<a href="${esc(`${base}app/${p.app}`)}" data-about="app" class="${LINK_CHIP}">`
      + `${esc(tr('chart.open'))}</a>`] : [],
  ].join('');
  return '<section id="algoglyph" class="bg-white dark:bg-gray-950"><div class="mx-auto '
    + 'max-w-screen-xl px-4 py-12 lg:py-20"><div class="mb-8 flex flex-col justify-between '
    + `gap-4 lg:flex-row lg:items-end"><div class="max-w-3xl"><h2 class="${H2}">`
    + `${esc(a.title)}</h2><p class="${LEAD}">${esc(a.lead)}</p>`
    + '<p class="mt-3 text-sm text-gray-500 dark:text-gray-400" data-testid="algoglyph-live">'
    + `${esc(a.live(ALGOGLYPH_LIVE, ALGOGLYPH_TAKEN))}</p></div>`
    + `<a href="${esc(ALGOGLYPH_URL)}" data-testid="algoglyph-visit" data-cta="algoglyph" `
    + 'rel="noopener" '
    + `class="${BTN_PRIMARY} shrink-0">${icon('external')}${esc(a.visit)}</a></div>`
    + figureImg(base, a.figure, a.alt, 'mb-10')
    + '<div class="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">'
    + PLATES.map((p) => `<article data-testid="plate-${esc(p.id)}" class="flex flex-col `
      + 'rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">'
      + '<p class="mb-1 font-mono text-xs uppercase tracking-widest text-primary-800 '
      + `dark:text-primary-400">algoglyph</p><h3 class="mb-2 text-xl font-bold text-gray-900 `
      + `dark:text-white">${esc(plateTitle(p.id))}</h3><p class="mb-4 text-gray-600 `
      + `dark:text-gray-400">`
      + `${esc(p.body.cs)}</p><p class="text-sm font-semibold text-gray-900 dark:text-white">`
      + `${esc(a.about)}</p><div class="mb-3 flex flex-wrap gap-1" data-testid="plate-about-${
        esc(p.id)}">${about(p)}</div><div class="mt-auto flex flex-wrap gap-1">`
      + externalChip(a.open, plateUrl(p.id), `plate-link-${p.id}`)
      + sourceChip({ label: p.path, path: p.path }) + '</div></article>').join('')
    + `</div><p class="mt-6 text-sm text-gray-500 dark:text-gray-400">`
    + `${externalChip('github.com/korczis/algoglyph', ALGOGLYPH_SOURCE)}</p></div></section>`;
}

/** A FAQ answer; one that names the family links each name to its site. */
function answer(f: (typeof STORY.faq)[number]): string {
  const text = esc(f.a);
  if (!('family' in f && f.family)) return text;
  const byName = new Map(FAMILY.map((x) => [esc(x.name), x]));
  // The longest name first, so "Prismatic Pocket" is not taken for "Prismatic".
  const names = [...byName.keys()].sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(new RegExp(names.join('|'), 'g'), (n) => `<a href="${esc(byName.get(n)!.url)}" `
    + `data-testid="faq-family-${esc(byName.get(n)!.id)}" class="${INLINE}" rel="noopener">${n}</a>`);
}

export function faq(base = '/'): string {
  return '<section id="faq" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + '<h2 class="mb-8 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white '
    + `md:text-4xl">${esc(STORY.faqTitle)}</h2>`
    + '<div class="grid grid-cols-1 border-t border-gray-200 pt-8 dark:border-gray-700 md:grid-cols-2 '
    + 'md:gap-16">'
    + STORY.faq.map((f) => '<div class="mb-10"><h3 class="mb-3 text-lg font-semibold '
      + `text-gray-900 dark:text-white">${esc(f.q)}</h3><p class="text-gray-600 `
      + `dark:text-gray-400">${answer(f)}</p>`
      + `${'link' in f && f.link ? sourceChip(f.link) : ''}</div>`).join('')
    + `</div><p class="max-w-3xl text-gray-600 dark:text-gray-400">${esc(tr('next.installNote'))}`
    + `</p>${sectionCta(appHref(base, 'overview'), tr('next.faq'), 'faq')}</div></section>`;
}

export function cta(base: string): string {
  const h = STORY.hero;
  return '<section class="bg-gray-950"><div class="mx-auto max-w-screen-xl px-4 py-16 '
    + 'text-center lg:py-24"><p class="mb-4 font-mono text-sm uppercase tracking-[0.2em] '
    + `text-primary-400">${esc(h.kicker)}</p>`
    + '<h2 class="mb-8 text-4xl font-black uppercase italic tracking-tight text-white '
    + `md:text-6xl">${esc(STORY.chart[0].title)}</h2>`
    + '<div class="flex flex-col justify-center gap-3 sm:flex-row">'
    + `<a href="${esc(appHref(base, 'camera'))}" data-cta="final" class="${BTN_PRIMARY}">`
    + `${icon('camera')}`
    + `${esc(h.camera)}</a><a href="${esc(appHref(base, 'demo'))}" class="inline-flex min-h-12 `
    + 'items-center justify-center gap-2 rounded-lg border border-gray-700 px-5 py-3 '
    + 'font-medium text-white hover:bg-gray-800 focus:ring-4 focus:ring-gray-800">'
    + `${icon('play')}${esc(h.demo)}</a></div>`
    + `<nav aria-label="${esc(tr('next.more'))}" class="mt-6 flex flex-col justify-center gap-2 `
    + 'sm:flex-row sm:flex-wrap">'
    + ([['overview', 'install', 'next.install'], ['guides', 'book', 'next.guides'],
      ['lab3d', 'frame', 'next.lab3d'], ['gallery', 'frame', 'next.gallery']] as const).map(([route, mark, key]) =>
      `<a href="${esc(appHref(base, route))}" data-cta="more-${route}" `
      + `data-testid="cta-more-${route}" class="inline-flex min-h-12 items-center justify-center `
      + 'gap-2 rounded-lg px-4 text-sm font-medium text-gray-300 hover:bg-gray-800 '
      + `hover:text-white focus:ring-4 focus:ring-gray-700">${icon(mark, 'h-4 w-4')}`
      + `${esc(tr(key))}</a>`).join('')
    + '</nav></div></section>';
}

export function footer(base: string): string {
  const f = STORY.footer;
  const link = (href: string, label: string, testid = '') => `<li><a href="${esc(href)}" `
    + 'class="flex min-h-12 items-center rounded-lg text-gray-300 hover:text-white"'
    + `${testid ? ` data-testid="${esc(testid)}"` : ''}>${esc(label)}</a></li>`;
  const col = (title: string, items: string[]) => '<div><h2 class="mb-2 text-sm font-semibold '
    + `uppercase tracking-wider text-white">${esc(title)}</h2><ul>${items.join('')}</ul></div>`;
  // Always on a dark ground, so its contents take the dark variants in either theme.
  return FOOTER_OPEN + '<div class="dark mx-auto max-w-screen-xl px-4 py-10">'
    + '<div class="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">'
    + `<div><p class="mb-3 flex items-center gap-2 text-white">${logo()}${brand()}</p>`
    + `<p class="text-gray-400">${esc(f.note)}</p>`
    + `<a href="${esc(REPO_URL)}" data-testid="footer-github" class="mt-2 flex min-h-12 `
    + 'w-fit items-center gap-2 rounded-lg text-gray-300 hover:text-white" rel="noopener">'
    + `${icon('github')}${esc(f.source)}</a></div>`
    + col(f.columns.product, [
      link(appHref(base, 'overview'), f.app),
      link(appHref(base, 'demo'), STORY.hero.demo),
      link(appHref(base, 'routine'), STORY.hero.routine),
      ...(['plans', 'guides', 'glossary'] as const).map((r) => link(appHref(base, r),
        STORY.news.open[r])),
      link(`${base}projekt/`, f.project, 'footer-project'),
    ])
    + col(f.columns.docs, [
      ...f.docs.map((d) => link(sourceUrl(d.path), d.label)),
      link(`${REPO_URL}/actions/workflows/pages.yml`, f.status),
    ])
    + col(f.columns.family, FAMILY.map((x) => link(x.url, x.name, `footer-family-${x.id}`)))
    + `</div>${versionHtml(build(), FOOTER_STYLE)}</div>`
    + ecosystem() + FOOTER_CLOSE;
}

/** What BoxER is built on and stands beside, from src/landing/ecosystem.ts. */
export function ecosystem(): string {
  const label = esc(STORY.footer.ecosystem);
  return `<nav aria-label="${label}" data-testid="footer-ecosystem" class="mx-auto `
    + 'max-w-screen-xl border-t border-gray-800 px-4 py-6">'
    + '<p class="mb-3 text-center font-mono text-xs uppercase tracking-[0.2em] text-gray-400 '
    + `md:text-left">${label}</p>`
    + '<ul class="flex flex-wrap justify-center gap-2 md:justify-start">'
    + byRole().map((e) => `<li><a href="${esc(e.url)}" data-testid="eco-${esc(e.id)}" `
      + `data-role="${e.role}" title="${esc(e.cs)}" rel="noopener" class="flex min-h-12 `
      + 'items-center gap-2 rounded-lg border border-gray-800 px-3 text-sm text-gray-300 '
      + 'hover:border-gray-600 hover:text-white focus:ring-4 focus:ring-gray-800">'
      + `<span class="text-gray-400">${esc(ROLE_NAME[e.role].cs)}</span>`
      + `<span class="font-medium text-white">${esc(e.name)}</span></a></li>`).join('')
    + '</ul></nav>';
}

/**
 * The one call to action that ends a section: thumb-sized, the whole width on a phone, where the
 * thumb reaches it, and marked `data-cta` so the browser test follows every one.
 */
export function sectionCta(href: string, text: string, id: string, primary = false,
  mark: keyof typeof ICON = 'right', testid = `cta-${id}`): string {
  return '<div class="mt-8 flex flex-col sm:flex-row">'
    + `<a href="${esc(href)}" data-cta="${esc(id)}" data-testid="${esc(testid)}" `
    + `class="${primary ? BTN_PRIMARY : BTN_SECONDARY} w-full sm:w-auto">`
    + `${icon(mark)}${esc(text)}</a></div>`;
}

/** The Flowbite badge of a feature's recorded status. */
const STATUS_BADGE: Record<Shown, string> = {
  stable: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
  draft: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
};

/** One feature as one whole-card link to where it is used: status, name, one line, the action. */
export function featureCard(base: string, f: FeatureCard, lang: Lang = LANG): string {
  return `<li class="flex"><a href="${esc(base + f.opens)}" data-card data-feature="${esc(f.id)}" `
    + `data-status="${f.status}" data-testid="feature-card-${esc(f.id)}" `
    + `class="${CARD_LINK} p-5"><span class="mb-3 w-fit rounded-sm px-2.5 py-0.5 text-xs `
    + `font-medium ${STATUS_BADGE[f.status]}">${esc(tr(`features.status.${f.status}`, {}, lang))}`
    + `</span><span class="${CARD_TITLE}">${esc(f.title[lang])}</span>`
    + `<span class="mt-1 block text-gray-600 dark:text-gray-300">${esc(f.line[lang])}</span>`
    + '<span class="mt-auto inline-flex items-center gap-1 pt-4 font-semibold text-primary-800 '
    + `dark:text-primary-400">${esc(f.action[lang])}${icon('right', 'h-4 w-4 shrink-0')}</span>`
    + '</a></li>';
}

const featureGrid = (base: string, fs: readonly FeatureCard[]): string =>
  '<ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">'
  + `${fs.map((f) => featureCard(base, f)).join('')}</ul>`;

/** The domain whose features tell how BoxER is built: shown in that section, not the grid. */
export const BUILD_DOMAIN = 'project';

/** The plan families: the levels of the catalogue in their own order, each with its plans. */
export function programmeFamilies(plans: readonly Plan[] = PLANS): Array<{ id: Level;
  title: string; plans: Plan[] }> {
  return LEVELS.map((id) => ({ id, title: LEVEL_TEXT[id],
    plans: plans.filter((p) => p.level === id) })).filter((f) => f.plans.length > 0);
}

/**
 * "Co BoxER umí": every feature record of .ai/repo/features, grouped by its domain (what a
 * person does), each a card into the app; then the programmes of the plan catalogue by family.
 * A new record, domain or plan is on the page at the next build with no edit here.
 */
export function features(base: string, groups: readonly FeatureGroup[] = featureGroups()): string {
  const shown = groups.filter((g) => g.id !== BUILD_DOMAIN);
  const pills = shown.map((g) => `<a href="#funkce-${esc(g.id)}" data-testid="features-group-${
    esc(g.id)}" class="inline-flex min-h-12 items-center rounded-full border border-gray-300 px-4 `
    + 'text-sm font-medium text-gray-900 hover:bg-gray-100 focus:ring-4 focus:ring-primary-300 '
    + `dark:border-gray-700 dark:text-white dark:hover:bg-gray-800">${esc(g.title[LANG])}`
    + `<span class="ml-2 tabular-nums">${g.features.length}</span></a>`).join('');
  const body = shown.map((g) => `<div id="funkce-${esc(g.id)}" data-group="${esc(g.id)}" `
    + 'class="mb-10 scroll-mt-24"><h3 class="mb-1 text-2xl font-bold text-gray-900 '
    + `dark:text-white">${esc(g.title[LANG])}</h3><p class="mb-4 ${LEAD}">${esc(g.line[LANG])}</p>`
    + `${featureGrid(base, g.features)}</div>`).join('');
  const families = programmeFamilies().map((f) => `<div data-family="${esc(f.id)}" `
    + 'class="flex flex-col gap-2 sm:flex-row sm:items-start"><p class="shrink-0 font-semibold '
    + `text-gray-900 dark:text-white sm:w-28 sm:pt-3">${esc(f.title)}</p>`
    + '<div class="flex flex-wrap gap-2">' + f.plans.map((p) => `<a href="${esc(`${base}app/#/`
      + `plany?plan=${encodeURIComponent(p.id)}`)}" data-plan="${esc(p.id)}" `
      + `title="${esc(p.summary)}" class="${BTN_SECONDARY} px-3 text-sm">${esc(p.name)}</a>`)
      .join('') + '</div></div>').join('');
  const total = shown.reduce((n, g) => n + g.features.length, 0);
  return '<section id="funkce" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40" aria-labelledby="funkce-title"><div class="mx-auto max-w-screen-xl '
    + 'px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl"><h2 id="funkce-title" '
    + `class="${H2}">${esc(tr('features.title'))}</h2><p class="${LEAD}">`
    + `${esc(tr('features.lead'))}</p><p class="mt-2 flex flex-wrap items-center gap-x-2 text-sm `
    + `text-gray-600 dark:text-gray-400" data-testid="features-count" data-count="${total}">`
    + `${esc(tr('features.count', { n: total }))}`
    + `${sourceChip({ label: '.ai/repo/features', path: '.ai/repo/features' })}</p></div>`
    + `<nav aria-label="${esc(tr('features.groups'))}" class="mb-8 flex flex-wrap gap-2">`
    + `${pills}</nav>${body}`
    + '<div data-testid="programmes" class="rounded-xl border border-gray-200 bg-white p-4 '
    + 'dark:border-gray-800 dark:bg-gray-900 sm:p-6"><h3 class="mb-1 text-2xl font-bold '
    + `text-gray-900 dark:text-white">${esc(tr('features.programmes'))}</h3>`
    + `<p class="mb-4 ${LEAD}">${esc(tr('features.programmesLead'))}</p>`
    + `<div class="flex flex-col gap-4">${families}</div></div>`
    + sectionCta(appHref(base, 'camera'), STORY.hero.camera, 'features', true, 'camera')
    + '</div></section>';
}

/**
 * "Jak je BoxER postavený": the .ai layer, Majordomus, the kernel and privacy, with every number
 * counted from the repository at build time and the file it was counted in (src/landing/
 * showcase.ts), the features of the build domain, and links to the code, decisions and docs.
 */
export function engineering(base: string, facts: RepoFacts = repoFacts(),
  groups: readonly FeatureGroup[] = featureGroups(), counted: BuildInfo = build()): string {
  const stat = (id: string, value: number, label: string, path: string) =>
    `<div class="flex flex-col" data-stat="${id}" data-value="${value}">`
    + '<dt class="order-2 text-sm text-gray-600 dark:text-gray-400">'
    + `${esc(label)}</dt><dd class="order-1 text-4xl font-black tabular-nums text-primary-700 `
    + `dark:text-primary-400">${value}</dd>`
    + `<dd class="order-3">${sourceChip({ label: path, path })}</dd></div>`;
  const { rules, adrs, tests, releases, plan, content, kernel } = facts;
  const stats = [
    stat('rules', rules.total, tr('build.stats.rules', { own: rules.project,
      vendor: rules.vendor }), rules.dir),
    stat('adrs', adrs.count, tr('build.stats.adrs'), adrs.dir),
    stat('features', facts.features.stable, tr('build.stats.features',
      { draft: facts.features.draft }), facts.features.dir),
    stat('gates', facts.gates.count, tr('build.stats.gates'), facts.gates.path),
    stat('tests', tests.declared, tr('build.stats.tests', { unit: tests.unitFiles,
      e2e: tests.e2eFiles }), tests.dir),
    stat('releases', releases.count, tr('build.stats.releases', { latest: releases.latest }),
      releases.path),
    stat('plan', plan.closed, tr('build.stats.plan', { issues: plan.issues,
      milestones: plan.milestones }), plan.dir),
    stat('kernel', kernel.tests, tr('build.stats.kernel', { scripts: content.scripts,
      files: content.files }), kernel.dir),
  ].join('');
  const { sha } = counted;
  const rule = (id: string) => sourceChip({ label: id, path: rulePath(id) });
  const chip = (path: string, label = path) => sourceChip({ label, path });
  const pillar = (id: 'ai' | 'majordomus' | 'kernel' | 'privacy', chips: string,
    vars: Record<string, number> = {}) => `<article data-testid="pillar-${id}" class="flex `
    + 'flex-col rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 '
    + 'dark:bg-gray-900"><h3 class="mb-2 text-xl font-bold text-gray-900 dark:text-white">'
    + `${esc(tr(`build.${id}.title`))}</h3><p class="mb-4 text-gray-600 dark:text-gray-300">`
    + `${esc(tr(`build.${id}.body`, vars))}</p><div class="mt-auto flex flex-wrap gap-1 `
    + `border-t border-gray-200 pt-2 dark:border-gray-800">${chips}</div></article>`;
  const own = groups.find((g) => g.id === BUILD_DOMAIN)?.features ?? [];
  return '<section id="jak-je-postaveny" class="border-t border-gray-200 bg-white '
    + 'dark:border-gray-800 dark:bg-gray-950" aria-labelledby="jak-je-postaveny-title">'
    + '<div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl">'
    + `<h2 id="jak-je-postaveny-title" class="${H2}">${esc(tr('build.title'))}</h2>`
    + `<p class="${LEAD}">${esc(tr('build.lead'))}</p></div>`
    + '<div class="mb-10 rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 '
    + 'dark:bg-gray-900 sm:p-6 lg:p-8"><dl data-testid="build-stats" class="grid grid-cols-1 '
    + `gap-6 sm:grid-cols-2 lg:grid-cols-4">${stats}</dl>`
    + '<p class="mt-6 flex flex-wrap items-center gap-x-1 text-sm text-gray-600 '
    + `dark:text-gray-400" data-testid="build-counted">${esc(tr('build.counted'))}`
    + (sha ? `: <a href="${esc(`${REPO_URL}/commit/${sha}`)}" class="${INLINE} font-mono" `
      + `rel="noopener">${esc(sha.slice(0, 7))}</a>` : '') + '</p></div>'
    + '<div class="mb-10 grid grid-cols-1 gap-4 md:grid-cols-2">'
    + pillar('ai', chip('.ai/README.md') + chip(adrs.dir) + chip(plan.dir))
    + pillar('majordomus', externalChip('majordomus.dev', 'https://majordomus.dev/',
      'build-majordomus') + rule('project.new-code-tested') + rule('project.readme-derived')
      + rule('project.production-verified') + rule('project.semver-enforced'),
    { blocking: rules.blocking, total: rules.total })
    + pillar('kernel', chip('docs/wasm.md') + chip(content.dir)
      + rule('project.wasm-kernel-tested'))
    + pillar('privacy', chip('docs/privacy.md') + rule('project.user-data-stays-local'))
    + '</div>'
    + (own.length ? '<h3 class="mb-4 text-2xl font-bold text-gray-900 dark:text-white">'
      + `${esc(tr('build.featuresTitle'))}</h3>${featureGrid(base, own)}` : '')
    + '<div class="mt-8 flex flex-wrap items-center gap-x-2"><span class="text-sm font-semibold '
    + `text-gray-900 dark:text-white">${esc(tr('build.links'))}:</span>`
    + externalChip(tr('build.repo'), REPO_URL, 'build-repo')
    + chip(adrs.dir, tr('build.adrs')) + chip('docs', tr('build.docs'))
    + chip('.ai', tr('build.ai')) + '</div>'
    + sectionCta(`${base}projekt/`, tr('build.cta'), 'build', true, 'book')
    + '</div></section>';
}

/** The page's main content, between the navbar and the footer. */
export function renderMain(base: string): string {
  return `<main id="prijem-top">${hero(base)}${teaser(base)}${features(base)}${framingCheck(base)}`
    + `${method(base)}${why(base)}${chart(base)}${vitals(base)}`
    + techniques(base) + pipeline(base) + laboratory(base) + carousel(base) + news(base)
    + postpartum(base) + engineering(base) + family(base)
    + `${algoglyph(base)}${faq(base)}${cta(base)}</main>`;
}

/** The whole page body, rendered once at build time. */
export function renderPage(base: string): string {
  return navbar(base) + renderMain(base) + footer(base);
}

/** What goes inside a shell: the markup between its opening and closing tags. */
export const inner = (html: string, open: string, close: string): string =>
  html.slice(open.length, html.length - close.length);
