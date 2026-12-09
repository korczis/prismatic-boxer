import 'flowbite';
import './styles.css';
import { mountAmbient } from './ambient/app';
import { ENTITY_ROOT } from './entities/route';
import { pageLocale } from './i18n/locale';
import { mountSwitcher } from './i18n/switcher';
import { t } from './i18n/t';
import { viewLang } from './i18n/views';
import { scriptFailure, watchScripts } from './kernel/scripts';
import { cues, soundPrefs } from './ui/adapters';
import { esc, icon, setCrumbs } from './ui/dom';
import { KERNEL_FAILED } from './ui/labels';
import { NOT_FOUND, renderNotFound } from './ui/notfound';
import { type Place, PLACES, placeOf } from './ui/places';
import { GROUPS } from './ui/routes';
import { parse } from './ui/router';
import {
  closeDrawers, closeDrawersWith, focusDrawer, keepSidebarHonest, overlay, OVERLAYS, skipTo,
} from './ui/shell';
import { mountSearch } from './ui/search';
import { startAlpine, toast } from './ui/stores';
import { fitBadge, versionBadge, versionHtml } from './ui/version';
import {
  cameraStored, offerInstall, registerServiceWorker, reloadOnLostChunk, shouldRegister,
  watchConnection, watchUpdates,
} from './pwa/register';

/** The lists of the sidebar (`GROUPS`) with the places that `of` keeps, `gap` around the rule
 *  between two. */
function grouped(
  of: (n: Place) => boolean, item: (n: Place) => string, list: string, gap: string,
): string {
  return Array.from({ length: GROUPS }, (_, g) => PLACES.filter((n) => n.group === g && of(n)))
    .map((ns, g) => `<ul data-group="${g}" class="${list}${g ? ` ${gap} border-t border-gray-200 `
      + 'dark:border-gray-700' : ''}">${ns.map(item).join('')}</ul>`).join('');
}

function paintNav(active: string): void {
  const nav = (name: string) => document.querySelector(`[data-nav="${name}"]`)!;
  const id = (n: Place) => n.path.slice(1) || 'home';
  const current = (n: Place) => (active === n.path ? 'aria-current="page"' : '');
  nav('sidebar').innerHTML = grouped(() => true, (n) => `<li><a href="#${n.path}"
      data-testid="side-${id(n)}" class="group flex min-h-11 items-center rounded-lg p-2 text-base
      font-medium text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 ${
      active === n.path ? 'bg-gray-100 dark:bg-gray-700' : ''}" ${current(n)}>
      ${icon(n.icon, `h-6 w-6 ${active === n.path ? 'text-gray-900 dark:text-white'
        : 'text-gray-500 group-hover:text-gray-900 dark:text-gray-400 '
        + 'dark:group-hover:text-white'}`)}<span
        class="ml-3">${esc(n.label)}</span></a></li>`, 'space-y-2',
  'mt-5 pt-5');
  nav('bottom').innerHTML = PLACES.filter((n) => n.tab).map((n) => `<a href="#${n.path}"
      data-testid="tab-${id(n)}" class="group inline-flex flex-col items-center justify-center px-2
      hover:bg-gray-50 dark:hover:bg-gray-700 ${active === n.path
      ? 'text-primary-800 dark:text-primary-400' : 'text-gray-500 dark:text-gray-400'}"
      ${current(n)}>${icon(n.icon, 'mb-1 h-6 w-6')}
      <span class="text-xs">${esc(n.label)}</span></a>`).join('');
  // The sheet Víc holds what the bar has no room for.
  nav('more').innerHTML = grouped((n) => !n.tab, (n) => `<li><a href="#${n.path}"
      data-testid="more-${id(n)}" class="flex min-h-20 flex-col items-center justify-center
      rounded-lg px-1 py-2 text-center text-sm font-medium text-gray-900 hover:bg-gray-100
      dark:text-white dark:hover:bg-gray-600 ${active === n.path ? 'bg-gray-200 dark:bg-gray-600'
      : 'bg-gray-50 dark:bg-gray-700'}" ${current(n)}>${icon(n.icon, 'mb-1 h-6 w-6 '
      + 'text-gray-500 dark:text-gray-300')}${esc(n.label)}</a></li>`, 'grid grid-cols-3 gap-2',
  'mt-3 pt-3');
  // Its button is lit while the page shown is one of them.
  document.querySelector('[data-testid="tab-more"]')!.setAttribute('aria-current',
    String(PLACES.some((n) => n.path === active && n.group !== null && !n.tab)));
}

let cleanup: (() => void) | null = null;
let shownPath = '';

function route(): void {
  const r = parse();
  const here = placeOf(r.path);
  const view = here?.view ?? ((root: HTMLElement) => renderNotFound(root, r.path));
  const root = document.getElementById('app')!;
  cleanup?.();
  cleanup = null;
  root.innerHTML = '';
  const moved = shownPath !== r.path;
  const first = shownPath === '';
  if (moved) window.scrollTo(0, 0);
  shownPath = r.path;
  // An entity page sits under the library, the shelf that leads to it.
  const entity = here?.path === ENTITY_ROOT;
  paintNav(entity ? '/knihovna' : here?.path ?? '');
  // On a phone the navigation is in Flowbite drawers: a chosen place closes them.
  closeDrawers(document.getElementById('main')!);
  setCrumbs(!here ? [[NOT_FOUND, '']]
    : here.path === '/' ? [] : [[here.label, `#${here.path}`]]);
  // On a page in another language, a view whose words are not yet in the catalogue says so.
  const lang = viewLang(pageLocale(), here ? here.path : null);
  if (lang) root.lang = lang;
  else root.removeAttribute('lang');
  cleanup = view(root, r);
  const label = here?.label ?? NOT_FOUND;
  // An entity page names itself once its row is known (src/ui/entity.ts).
  if (!entity) document.title = `${label} · Prismatic BoxER`;
  // A hash route loads no document, so a screen reader is told where it went.
  if (moved && !first && !entity) document.getElementById('announce')!.textContent = label;
  document.documentElement.dataset.route = r.path;
}

const { toasts } = startAlpine();
mountAmbient(document.body);
const main = document.getElementById('main')!;
const sidebar = document.getElementById('sidebar')!;
for (const [id, [type, button]] of Object.entries(OVERLAYS)) {
  const el = document.getElementById(id)!;
  if (type === 'Drawer') keepSidebarHonest(el);
  // The search lies over the desktop's sidebar too.
  focusDrawer(el, document.querySelector(`[data-testid="${button}"]`)!, [
    ...document.querySelectorAll<HTMLElement>('[data-behind-drawer]'),
    ...type === 'Modal' ? [sidebar] : []]);
}
closeDrawersWith(main);
// Search from anywhere: the palette (Ctrl/Cmd+K) and the field of the sheet Víc.
const picked = () => closeDrawers(main);
mountSearch(document.querySelector('[data-search="palette"]')!, 'palette', {
  picked, autofocus: true,
});
const places = document.querySelector<HTMLElement>('[data-nav="more"]')!;
mountSearch(document.querySelector('[data-search="sheet"]')!, 'sheet', {
  picked, typed: (on) => { places.hidden = on; },
});
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
  e.preventDefault();
  overlay('search')?.show();
});
document.querySelector('[data-testid="search-keys"]')!.textContent =
  /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K';
document.getElementById('build-version')!.outerHTML = versionHtml();
document.getElementById('version-badge')!.outerHTML = versionBadge('#/zmeny');
fitBadge(document.getElementById('navbar-row')!);
skipTo(document.querySelector('[data-testid="skip"]')!, document.getElementById('main')!);
mountSwitcher(document, window, import.meta.env.BASE_URL);
cues().muted = soundPrefs().muted;
window.addEventListener('hashchange', route);
// The first tap anywhere unlocks sound for the cues that follow without a tap.
window.addEventListener('pointerdown', () => void cues().unlock().catch(() => undefined), {
  once: true,
});
route();
const scriptsAlert = document.getElementById('scripts-failed')!;
// The page's words name the exercises of content/exercises, whichever they are.
scriptsAlert.querySelector('[data-scripted]')!.textContent = `${KERNEL_FAILED.title}.`;
scriptsAlert.querySelector('button')!.addEventListener('click', () => location.reload());
watchScripts(() => {
  scriptsAlert.hidden = !scriptFailure();
});
// Installable and offline (src/pwa).
const BASE = import.meta.env.BASE_URL;
/** Tells the worker, once there is one; without one nothing is listening. */
const tell = (type: 'hello' | 'warm') => void navigator.serviceWorker?.ready
  .then((reg) => reg.active?.postMessage({ type }));
const reload = () => location.reload();
reloadOnLostChunk(window, sessionStorage, reload);
watchConnection(document.getElementById('offline')!, window, () => {
  void cameraStored(window.caches, BASE).then((stored) => {
    for (const e of document.querySelectorAll<HTMLElement>('[data-offline-camera]')) {
      e.hidden = e.dataset.offlineCamera !== (stored ? 'stored' : 'missing');
    }
  });
});
// Who installs the app wants the camera offline: the model and its runtime are stored at once.
const install = offerInstall([...document.querySelectorAll<HTMLElement>('[data-install-offer]')],
  window, () => tell('warm'));
for (const b of document.querySelectorAll('[data-install]')) b.addEventListener('click', install);
let offered = 0;
// Only a build has a worker to register.
if (import.meta.env.PROD && shouldRegister(location.hostname, localStorage)) {
  void registerServiceWorker(navigator.serviceWorker, BASE).then((reg) => {
    if (!reg) return;
    document.documentElement.dataset.sw = reg.scope;
    watchUpdates(reg, {
      container: navigator.serviceWorker, win: window, doc: document, reload,
    }, (accept) => {
      toasts.dismiss(offered);
      offered = toast(t('shell.updateReady'), {
        action: t('shell.updateLoad'), run: accept, ms: 0,
      });
    });
    tell('hello');
    if (window.matchMedia('(display-mode: standalone)').matches) tell('warm');
  });
}
document.documentElement.dataset.ready = 'true';
