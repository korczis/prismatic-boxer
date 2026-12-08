import 'flowbite';
import './styles.css';
import { cues, soundPrefs } from './ui/adapters';
import { renderAnalyser } from './ui/analyser';
import { esc, icon, pageHeader, setCrumbs } from './ui/dom';
import { renderGuides } from './ui/guides';
import { renderLibrary } from './ui/library';
import { renderOverview } from './ui/overview';
import { renderPlans } from './ui/plans';
import { ENTITY_ROOT, parseEntityPath } from './entities/route';
import { parse, type Route } from './ui/router';
import { renderSettings } from './ui/settings';
import { keepSidebarHonest, skipTo } from './ui/shell';
import { startAlpine } from './ui/stores';
import { renderGlossary } from './ui/glossary';
import { renderTraining } from './ui/train';
import { versionHtml } from './ui/version';

/**
 * The app's places, in the order the navigation shows them. The phone's bottom bar holds the
 * five a training needs at hand (`tab`); the library, the guides, the glossary and the analyser
 * laboratory are in the drawer, linked too.
 */
export const NAV = [
  { path: '/', label: 'Přehled', icon: 'home', tab: true },
  { path: '/trenink', label: 'Trénink', icon: 'camera', tab: true },
  { path: '/plany', label: 'Plány', icon: 'routine', tab: true },
  { path: '/knihovna', label: 'Knihovna', icon: 'book', tab: false },
  { path: '/navody', label: 'Návody', icon: 'book', tab: false },
  { path: '/historie', label: 'Historie', icon: 'history', tab: true },
  { path: '/analyza', label: 'Analýzy', icon: 'chart', tab: false },
  { path: '/nastaveni', label: 'Nastavení', icon: 'settings', tab: true },
  { path: '/slovnik', label: 'Slovník', icon: 'book', tab: false },
  { path: '/galerie', label: '3D galerie', icon: 'target', tab: false },
  { path: '/laborator', label: '3D laboratoř', icon: 'target', tab: false },
  { path: '/analyzator', label: 'Analyzátor', icon: 'chart', tab: false },
] as const;

/** A page whose code did not arrive (offline, or a new release replaced it) says so. */
function showLoadFailure(root: HTMLElement): void {
  root.innerHTML = `${pageHeader('Stránku se nepodařilo načíst', [])}
    <p class="mb-4 text-base text-gray-700 dark:text-gray-300" role="alert"
      data-testid="load-failed">Její kód nedorazil. Zkontroluj připojení a načti ji znovu.</p>
    <button type="button" class="glove inline-flex items-center justify-center rounded-lg
      bg-primary-400 px-5 text-base font-semibold text-gray-900 hover:bg-primary-300
      focus:ring-4 focus:ring-primary-200 focus:outline-none" data-testid="load-again">Načíst
      znovu</button>`;
  root.querySelector('button')!.addEventListener('click', () => location.reload());
}

/** A view whose module (and its libraries: three.js, ECharts) loads when first opened. */
const lazy = (load: () => Promise<(root: HTMLElement, r: Route) => () => void>) =>
  (root: HTMLElement, r: Route) => {
    let off: (() => void) | null = null;
    let gone = false;
    load().then((render) => {
      if (!gone) off = render(root, r);
    }).catch(() => {
      if (!gone) showLoadFailure(root);
    });
    return () => {
      gone = true;
      off?.();
    };
  };

const VIEWS: Record<string, (root: HTMLElement, r: Route) => () => void> = {
  '/': (root) => renderOverview(root),
  '/trenink': renderTraining,
  '/plany': renderPlans,
  '/knihovna': renderLibrary,
  '/navody': renderGuides,
  // The history pulls in ECharts; it loads when first opened, not with the app.
  '/historie': (root, r) => {
    let off: (() => void) | null = null;
    let gone = false;
    void import('./ui/history').then(({ renderHistory }) => {
      if (!gone) off = renderHistory(root, r);
    });
    return () => {
      gone = true;
      off?.();
    };
  },
  '/analyza': (root, r) => {
    let off: (() => void) | null = null;
    let gone = false;
    void import('./ui/analyses').then(({ renderAnalyses }) => {
      if (!gone) off = renderAnalyses(root, r);
    });
    return () => {
      gone = true;
      off?.();
    };
  },
  '/nastaveni': (root) => renderSettings(root),
  '/slovnik': renderGlossary,
  '/galerie': lazy(() => import('./viz3d/gallery').then((m) => m.renderGallery)),
  '/laborator': lazy(() => import('./viz3d/lab').then((m) => m.renderLab)),
  '/analyzator': renderAnalyser,
  // Every row of every table has a page under #/k (src/entities); loaded when first opened.
  [ENTITY_ROOT]: (root, r) => {
    let off: (() => void) | null = null;
    let gone = false;
    void import('./ui/entity').then(({ renderEntities }) => {
      if (!gone) off = renderEntities(root, r);
    });
    return () => {
      gone = true;
      off?.();
    };
  },
};

/** The view of a path: its own, the entity pages for #/k/..., else the overview. */
const viewOf = (path: string): string => (Object.hasOwn(VIEWS, path) ? path
  : parseEntityPath(path) ? ENTITY_ROOT : '/');

function paintNav(active: string): void {
  const side = document.querySelector('[data-nav="sidebar"]');
  const bottom = document.querySelector('[data-nav="bottom"]');
  if (side) {
    side.innerHTML = NAV.map((n) => `<li><a href="#${n.path}" data-testid="side-${n.path
      .slice(1) || 'home'}" class="group flex min-h-11 items-center rounded-lg p-2 text-base font-medium
      text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 ${active === n.path
      ? 'bg-gray-100 dark:bg-gray-700' : ''}" ${active === n.path ? 'aria-current="page"' : ''}>
      ${icon(n.icon, 'h-6 w-6 text-gray-500 group-hover:text-gray-900 dark:text-gray-400 '
        + 'dark:group-hover:text-white')}<span class="ml-3">${esc(n.label)}</span></a></li>`)
      .join('');
  }
  if (bottom) {
    bottom.innerHTML = NAV.filter((n) => n.tab).map((n) => `<a href="#${n.path}" data-testid="tab-${n.path
      .slice(1) || 'home'}" class="group inline-flex flex-col items-center justify-center px-2
      hover:bg-gray-50 dark:hover:bg-gray-700 ${active === n.path
      ? 'text-primary-800 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}"
      ${active === n.path ? 'aria-current="page"' : ''}>${icon(n.icon, 'mb-1 h-6 w-6')}
      <span class="text-xs">${esc(n.label)}</span></a>`).join('');
  }
}

let cleanup: (() => void) | null = null;
let shownPath = '';

function route(): void {
  const r = parse();
  const place = viewOf(r.path);
  const view = VIEWS[place];
  const root = document.getElementById('app')!;
  cleanup?.();
  cleanup = null;
  root.innerHTML = '';
  const moved = shownPath !== r.path;
  const first = shownPath === '';
  if (moved) window.scrollTo(0, 0);
  shownPath = r.path;
  // An entity page sits under the library, the shelf that leads to it.
  paintNav(place === ENTITY_ROOT ? '/knihovna' : place);
  // On a phone the sidebar is a Flowbite drawer: a chosen place closes it.
  const fb = (window as unknown as { FlowbiteInstances?: { getInstance(t: string, id: string):
    { hide(): void; isVisible(): boolean } | undefined } }).FlowbiteInstances;
  const drawer = fb?.getInstance('Drawer', 'sidebar');
  if (drawer?.isVisible()) drawer.hide();
  const here = NAV.find((n) => n.path === r.path);
  setCrumbs(here && here.path !== '/' ? [[here.label, `#${here.path}`]] : []);
  cleanup = view(root, r);
  const label = here?.label ?? 'Přehled';
  // An entity page names itself once its row is known (src/ui/entity.ts).
  if (place !== ENTITY_ROOT) document.title = `${label} · Prismatic BoxER`;
  // A hash route loads no document, so a screen reader is told where it went.
  if (moved && !first && place !== ENTITY_ROOT) {
    document.getElementById('announce')!.textContent = label;
  }
  document.documentElement.dataset.route = r.path;
}

startAlpine();
keepSidebarHonest(document.getElementById('sidebar')!);
document.getElementById('build-version')!.outerHTML = versionHtml();
skipTo(document.querySelector('[data-testid="skip"]')!, document.getElementById('main')!);
cues().muted = soundPrefs().muted;
window.addEventListener('hashchange', route);
// The first tap anywhere unlocks sound for the cues that follow without a tap.
window.addEventListener('pointerdown', () => void cues().unlock().catch(() => undefined), {
  once: true,
});
route();
document.documentElement.dataset.ready = 'true';
