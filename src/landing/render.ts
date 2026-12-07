// The landing page's markup, rendered from the story at build time (src/landing/html.ts puts it
// into index.html), so the page is complete before any script runs. Alpine directives in the
// markup are bound by src/landing/main.ts. Class lists are adapted from the Flowbite Pro
// marketing blocks (header, hero, feature, FAQ, footer).
import { byRole, ROLE_NAME } from './ecosystem';
import { pipelines } from './pipeline';
import { MOTIONS } from './motions';
import { techniqueIllustration } from './technique-illustrations';
import {
  APP_ROUTES, REPO_URL, sourceUrl, STORY, type AppRoute, type Prose, type SourceLink,
} from './story';

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The app's address for a route, under the site's base path. */
export const appHref = (base: string, route: AppRoute): string => `${base}app/${APP_ROUTES[route]}`;

const ICON = {
  camera: 'M3 7h3l2-3h8l2 3h3v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  play: 'M7 4v16l13-8z',
  list: 'M4 6h16M4 12h16M4 18h10',
  sun: 'M12 3v2m0 14v2m9-9h-2M5 12H3m15.4-6.4-1.4 1.4M7 17l-1.4 1.4m12.8 0L17 17M7 7 5.6 5.6'
    + 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  check: 'm5 12 4 4 10-10',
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

const LINK_CHIP = 'inline-flex min-h-12 items-center gap-1.5 rounded-lg px-2 font-mono text-xs '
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

export function navbar(base: string): string {
  const n = STORY.nav;
  const links = n.links.map((l) => '<li><a href="' + esc(l.href) + '" class="flex min-h-12 '
    + 'items-center rounded-lg px-3 text-gray-700 hover:bg-gray-100 lg:hover:bg-transparent '
    + 'lg:hover:text-primary-700 dark:text-gray-300 dark:hover:bg-gray-800 '
    + `dark:lg:hover:bg-transparent dark:lg:hover:text-primary-400">${esc(l.label)}</a></li>`);
  return NAV_OPEN + '<div class="mx-auto flex max-w-screen-xl flex-wrap '
    + 'items-center justify-between">'
    + `<a href="${esc(base)}" class="flex min-h-12 items-center gap-2 text-lg text-gray-900 `
    + `dark:text-white">${logo()}${brand()}</a>`
    + '<div class="flex items-center gap-1 lg:order-2">'
    + `<button type="button" class="${ICON_BTN}" data-testid="theme-toggle" `
    + `@click="toggleTheme()" aria-label="${esc(n.theme)}">`
    + `<span x-show="!dark">${icon('moon')}</span><span x-show="dark" x-cloak>${icon('sun')}</span>`
    + '</button>'
    + `<a href="${esc(appHref(base, 'overview'))}" data-testid="nav-open" `
    + `class="${BTN_BASE} hidden sm:inline-flex">${esc(n.open)}</a>`
    + `<button type="button" data-collapse-toggle="nav-menu" aria-controls="nav-menu" `
    + `aria-expanded="false" class="${ICON_BTN} lg:hidden" data-testid="nav-menu-toggle">`
    + `<span class="sr-only">${esc(n.menu)}</span>${icon('menu', 'h-6 w-6')}</button></div>`
    + '<div id="nav-menu" class="hidden w-full items-center justify-between lg:order-1 '
    + 'lg:flex lg:w-auto"><ul class="mt-2 flex flex-col font-medium lg:mt-0 lg:flex-row '
    + `lg:space-x-2">${links.join('')}</ul></div></div>` + NAV_CLOSE;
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
    + 'class="flex flex-col gap-3 rounded-2xl border border-gray-800 bg-gray-950 p-3 shadow-xl '
    + 'sm:p-4">'
    + '<div class="sim-stage relative overflow-hidden rounded-xl bg-black">'
    + `<img src="${esc(base)}img/portrait.jpg" alt="" width="352" height="292" `
    + 'class="absolute inset-0 h-full w-full object-cover object-right opacity-50">'
    + '<div class="absolute inset-0 bg-gradient-to-r from-black via-black/60 to-transparent">'
    + '</div>'
    + `<div id="hero-canvas" data-testid="hero-canvas" class="absolute inset-0" role="img" `
    + `aria-label="${esc(s.canvasLabel)}"></div>`
    + '<div class="pointer-events-none absolute left-3 top-3 flex flex-col gap-2">'
    + '<span class="inline-flex w-fit items-center gap-2 rounded-md bg-black/70 px-2.5 py-1 '
    + `font-mono text-xs uppercase tracking-widest text-primary-400">${esc(s.detected)}: `
    + `<span data-testid="sim-detected" x-text="detectedLabel">${esc(s.nothing)}</span></span>`
    + '<span class="w-fit rounded-md bg-black/70 px-2.5 py-1 text-white">'
    + `<span class="block font-mono text-[10px] uppercase tracking-widest text-gray-400">`
    + `${esc(s.count)}</span><span data-testid="hero-count" x-text="count" `
    + ':data-count="count" data-count="0" '
    + 'class="text-4xl font-black tabular-nums leading-none">0</span></span></div></div>'
    + `<div role="group" aria-label="Pohyb" class="flex gap-2">${picker.join('')}</div>`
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
    + '<div class="mx-auto grid max-w-screen-xl '
    + 'items-center gap-8 px-4 pb-12 lg:grid-cols-12 lg:gap-12 lg:pb-20">'
    + '<div class="lg:col-span-6">'
    + '<p class="mb-4 flex items-center gap-3 font-mono text-sm font-semibold uppercase '
    + 'tracking-[0.2em] text-primary-800 dark:text-primary-400"><span class="h-px w-8 '
    + `bg-current"></span>${esc(h.kicker)}</p>`
    + '<h1 class="mb-6 text-5xl font-black uppercase leading-[0.9] tracking-tight text-gray-900 '
    + `dark:text-white sm:text-6xl xl:text-7xl">${esc(h.titleTop)}<br><span class="italic">`
    + `${esc(h.titleBottom.slice(0, -1))}<span class="text-primary-600 dark:text-primary-400">`
    + `${esc(h.titleBottom.slice(-1))}</span></span></h1>`
    + '<p class="mb-8 max-w-xl text-lg text-gray-600 dark:text-gray-300 lg:text-xl">'
    + `${esc(h.lead)}</p>`
    + '<div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">'
    + `<a href="${esc(appHref(base, 'camera'))}" data-testid="landing-start-camera" `
    + `class="${BTN_PRIMARY}">`
    + `${icon('camera')}${esc(h.camera)}</a>`
    + `<a href="${esc(appHref(base, 'demo'))}" data-testid="landing-start-demo" `
    + `class="${BTN_SECONDARY}">`
    + `${icon('play')}${esc(h.demo)}</a>`
    + `<a href="${esc(appHref(base, 'routine'))}" data-testid="landing-start-routine" `
    + `class="${BTN_SECONDARY}">${icon('list')}${esc(h.routine)}</a></div>`
    + '<p class="mt-6 text-sm text-gray-500 dark:text-gray-400">'
    + `${esc(h.privacy)}</p></div>`
    + `<div class="lg:col-span-6">${simulator(base)}</div></div></section>`;
}

export function why(): string {
  const w = STORY.why;
  const b = STORY.brand;
  return '<section class="border-y border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900"><div class="mx-auto grid max-w-screen-xl items-center gap-8 px-4 py-12 '
    + 'md:grid-cols-12 lg:py-20">'
    + '<p class="text-7xl font-black uppercase italic leading-none tracking-tight text-gray-900 '
    + 'dark:text-white md:col-span-5 lg:text-9xl" aria-hidden="true">'
    + `${esc(b.box)}<span class="text-gray-400">+</span><span class="text-primary-600 `
    + `dark:text-primary-400">${esc(b.er)}</span></p>`
    + '<div class="md:col-span-7"><h2 class="mb-4 text-3xl font-extrabold tracking-tight '
    + `text-gray-900 dark:text-white md:text-4xl">${esc(w.title)}</h2>`
    + `<p class="text-lg text-gray-600 dark:text-gray-300 lg:text-xl">${esc(w.body)}</p></div>`
    + '</div></section>';
}

export function chart(): string {
  const items = STORY.chart.map((c, i) => `<li id="${esc(c.id)}" `
    + `data-testid="station-${esc(c.id)}" `
    + 'class="relative flex flex-col rounded-xl border border-gray-200 bg-white p-6 '
    + 'dark:border-gray-800 dark:bg-gray-900"><p class="mb-3 flex items-center gap-3 font-mono '
    + 'text-xs font-semibold uppercase tracking-[0.2em] text-primary-800 dark:text-primary-400">'
    + `<span class="tabular-nums">${String(i + 1).padStart(2, '0')}</span>`
    + `<span class="h-px w-6 bg-current"></span>${esc(c.station)}</p>`
    + `<h3 class="mb-3 text-xl font-bold text-gray-900 dark:text-white">${esc(c.title)}</h3>`
    + `<p class="mb-3 text-gray-600 dark:text-gray-300">${esc(c.body)}</p>`
    + '<p class="mb-4 border-l-2 border-primary-400 pl-3 text-sm text-gray-700 '
    + `dark:text-gray-300">${esc(c.mechanism)}</p>`
    + '<ul class="mb-4 space-y-2 text-sm text-gray-600 dark:text-gray-400">'
    + c.points.map((p) => '<li class="flex gap-2"><span class="mt-0.5 shrink-0 text-primary-700 '
      + `dark:text-primary-400">${icon('check', 'h-4 w-4')}</span>${esc(p)}</li>`).join('')
    + '</ul><div class="mt-auto flex flex-wrap gap-1 border-t border-gray-200 pt-2 '
    + `dark:border-gray-800">${c.links.map(sourceChip).join('')}</div></li>`);
  return '<section class="bg-white dark:bg-gray-950" aria-labelledby="chorobopis">'
    + '<div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + '<h2 id="chorobopis" class="mb-8 text-3xl font-extrabold tracking-tight text-gray-900 '
    + `dark:text-white md:text-4xl">${esc(STORY.chartTitle)}</h2>`
    + `<ol class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">${items.join('')}</ol></div></section>`;
}

export function vitals(): string {
  const v = STORY.vitals;
  const card = (id: string, c: typeof v.elbow | typeof v.circles) => '<figure class="flex '
    + 'flex-col rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 '
    + 'dark:bg-gray-900 sm:p-6"><figcaption class="mb-3"><span class="block text-lg font-bold '
    + `text-gray-900 dark:text-white">${esc(c.title)}</span><span class="mt-1 block text-sm `
    + `text-gray-600 dark:text-gray-400">${esc(c.explain)}</span></figcaption>`
    + `<div id="chart-${id}" data-testid="chart-${id}" data-chart="${id}" `
    + `class="chart-box w-full" role="img" aria-label="${esc(c.label)}"></div>`
    + '<p class="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-gray-500 '
    + `dark:text-gray-400">${esc(v.sourceLabel)}:${sourceChip(c.source)}</p></figure>`;
  return '<section id="vitalni-funkce" class="border-t border-gray-200 bg-gray-50 '
    + 'dark:border-gray-800 dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 '
    + 'lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="mb-4 text-3xl font-extrabold '
    + `tracking-tight text-gray-900 dark:text-white md:text-4xl">${esc(v.title)}</h2>`
    + `<p class="text-lg text-gray-600 dark:text-gray-300">${esc(v.lead)}</p></div>`
    + '<div class="grid gap-4 lg:grid-cols-2">'
    + card('elbow', v.elbow)
    + card('circles', v.circles)
    + '</div></div></section>';
}

export function pipeline(): string {
  const p = STORY.pipeline;
  const svg = pipelines();
  return '<section id="technika" class="bg-white dark:bg-gray-950"><div class="mx-auto '
    + 'max-w-screen-xl px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl"><h2 class="mb-4 '
    + 'text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white md:text-4xl">'
    + `${esc(p.title)}</h2><p class="text-lg text-gray-600 dark:text-gray-300">${esc(p.lead)}`
    + '</p></div>'
    + `<div class="hidden md:block" data-testid="pipeline-h">${svg.horizontal}</div>`
    + `<div class="mx-auto max-w-sm md:hidden" data-testid="pipeline-v">${svg.vertical}</div>`
    + '<div class="format mt-10 dark:format-invert lg:format-lg" data-testid="explainer">'
    + `${p.prose.map(prose).join('')}</div>`
    + tech() + '</div></section>';
}

export function techniques(): string {
  const t = STORY.techniques;
  const cards = t.items.map((x) => '<article class="overflow-hidden rounded-xl border '
    + 'border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900" '
    + `data-testid="technique-${x.id}"><figure class="bg-gray-950 p-3 sm:p-4">`
    + `${techniqueIllustration(x.id)}<figcaption class="sr-only">${esc(t.label)}: `
    + `${esc(x.name)}. ${esc(x.position)}.</figcaption></figure>`
    + '<div class="flex h-full flex-col p-5 sm:p-6">'
    + `<p class="mb-2 font-mono text-xs font-semibold uppercase tracking-widest `
    + `text-primary-800 dark:text-primary-400">${esc(x.position)}</p>`
    + `<h3 class="mb-3 text-xl font-bold text-gray-900 dark:text-white">${esc(x.name)}</h3>`
    + `<p class="mb-4 text-gray-600 dark:text-gray-300">${esc(x.summary)}</p>`
    + '<ol class="mb-5 space-y-3 text-sm text-gray-600 dark:text-gray-300">'
    + x.phases.map((phase, i) => '<li class="flex gap-3"><span class="mt-0.5 flex h-6 '
      + 'w-6 shrink-0 items-center justify-center rounded-full bg-primary-100 font-mono text-xs '
      + 'font-bold text-primary-900 dark:bg-primary-950 dark:text-primary-300">'
      + `${i + 1}</span><span>${esc(phase)}</span></li>`).join('')
    + '</ol><div class="mt-auto border-t border-gray-200 pt-2 dark:border-gray-800">'
    + `${sourceChip(x.source)}<button type="button" class="mt-2 inline-flex min-h-12 w-full `
    + 'items-center justify-center gap-2 rounded-lg bg-primary-400 px-4 py-3 font-semibold '
    + 'text-gray-950 hover:bg-primary-300 focus:ring-4 focus:ring-primary-300 '
    + `dark:focus:ring-primary-800" data-testid="technique-try-${x.id}" `
    + `@click="setMotion('${x.motion}', true)">${icon('play')} ${esc(t.try)}</button></div></div>`
    + '</article>').join('');
  return '<section id="cviky" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40" aria-labelledby="techniques-title"><div class="mx-auto max-w-screen-xl '
    + 'px-4 py-12 lg:py-20"><div class="mb-8 max-w-3xl"><h2 id="techniques-title" '
    + 'class="mb-4 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white md:text-4xl">'
    + `${esc(t.title)}</h2><p class="text-lg text-gray-600 dark:text-gray-300">${esc(t.lead)}</p>`
    + '</div><div class="grid items-stretch gap-4 lg:grid-cols-3">' + cards
    + '</div></div></section>';
}

function tech(): string {
  const t = STORY.tech;
  return '<h3 class="mb-6 mt-16 text-2xl font-bold text-gray-900 dark:text-white">'
    + `${esc(t.title)}</h3>`
    + '<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">'
    + t.items.map((x) => '<div><div class="mb-3 flex h-12 w-12 items-center justify-center '
      + 'rounded-lg bg-primary-100 text-primary-800 dark:bg-primary-950 dark:text-primary-400">'
      + `${icon('code', 'h-6 w-6')}</div><h4 class="mb-1 text-lg font-bold text-gray-900 `
      + `dark:text-white">${esc(x.name)}</h4><p class="text-gray-600 dark:text-gray-400">`
      + `${esc(x.detail)}</p>${sourceChip({ label: x.path, path: x.path })}</div>`).join('')
    + '</div>';
}

export function faq(): string {
  return '<section id="faq" class="border-t border-gray-200 bg-gray-50 dark:border-gray-800 '
    + 'dark:bg-gray-900/40"><div class="mx-auto max-w-screen-xl px-4 py-12 lg:py-20">'
    + '<h2 class="mb-8 text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white '
    + `md:text-4xl">${esc(STORY.faqTitle)}</h2>`
    + '<div class="grid border-t border-gray-200 pt-8 dark:border-gray-700 md:grid-cols-2 '
    + 'md:gap-16">'
    + STORY.faq.map((f) => '<div class="mb-10"><h3 class="mb-3 text-lg font-semibold '
      + `text-gray-900 dark:text-white">${esc(f.q)}</h3><p class="text-gray-600 `
      + `dark:text-gray-400">${esc(f.a)}</p>`
      + `${'link' in f && f.link ? sourceChip(f.link) : ''}</div>`).join('')
    + '</div></div></section>';
}

export function cta(base: string): string {
  const h = STORY.hero;
  return '<section class="bg-gray-950"><div class="mx-auto max-w-screen-xl px-4 py-16 '
    + 'text-center lg:py-24"><p class="mb-4 font-mono text-sm uppercase tracking-[0.2em] '
    + `text-primary-400">${esc(h.kicker)}</p>`
    + '<h2 class="mb-8 text-4xl font-black uppercase italic tracking-tight text-white '
    + `md:text-6xl">${esc(STORY.chart[0].title)}</h2>`
    + '<div class="flex flex-col justify-center gap-3 sm:flex-row">'
    + `<a href="${esc(appHref(base, 'camera'))}" class="${BTN_PRIMARY}">${icon('camera')}`
    + `${esc(h.camera)}</a><a href="${esc(appHref(base, 'demo'))}" class="inline-flex min-h-12 `
    + 'items-center justify-center gap-2 rounded-lg border border-gray-700 px-5 py-3 '
    + 'font-medium text-white hover:bg-gray-800 focus:ring-4 focus:ring-gray-800">'
    + `${icon('play')}${esc(h.demo)}</a></div></div></section>`;
}

export function footer(base: string): string {
  const f = STORY.footer;
  return FOOTER_OPEN + '<div class="mx-auto flex '
    + 'max-w-screen-xl flex-col items-center gap-4 px-4 py-8 text-center md:flex-row '
    + 'md:justify-between md:text-left">'
    + `<p class="flex items-center gap-2 text-gray-400">${logo()}<span>${esc(f.note)}</span></p>`
    + '<div class="flex flex-wrap justify-center gap-2">'
    + `<a href="${esc(appHref(base, 'overview'))}" class="flex min-h-12 items-center rounded-lg `
    + `px-3 text-gray-300 hover:text-white">${esc(f.app)}</a>`
    + `<a href="${esc(REPO_URL)}" data-testid="footer-github" class="flex min-h-12 items-center `
    + 'gap-2 rounded-lg px-3 text-gray-300 hover:text-white" rel="noopener">'
    + `${icon('github')}${esc(f.source)}</a></div></div>` + ecosystem() + FOOTER_CLOSE;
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

/** The page's main content, between the navbar and the footer. */
export function renderMain(base: string): string {
  return `<main id="prijem-top">${hero(base)}${why()}${chart()}${vitals()}${techniques()}`
    + `${pipeline()}${faq()}`
    + `${cta(base)}</main>`;
}

/** The whole page body, rendered once at build time. */
export function renderPage(base: string): string {
  return navbar(base) + renderMain(base) + footer(base);
}

/** What goes inside a shell: the markup between its opening and closing tags. */
export const inner = (html: string, open: string, close: string): string =>
  html.slice(open.length, html.length - close.length);
