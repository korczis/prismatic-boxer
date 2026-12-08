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
import { NOT_FOUND, renderNotFound } from './ui/notfound';
import { type Place, PLACES, placeOf } from './ui/places';
import { GROUPS } from './ui/routes';
import { parse } from './ui/router';
import { focusDrawer, keepSidebarHonest, skipTo } from './ui/shell';
import { startAlpine, toast } from './ui/stores';
import { versionHtml } from './ui/version';
import {
  cameraStored, offerInstall, registerServiceWorker, reloadOnLostChunk, shouldRegister,
  watchConnection, watchUpdates,
} from './pwa/register';

function paintNav(active: string): void {
  const side = document.querySelector('[data-nav="sidebar"]');
  const bottom = document.querySelector('[data-nav="bottom"]');
  if (side) {
    const item = (n: Place) => `<li><a href="#${n.path}" data-testid="side-${n.path
      .slice(1) || 'home'}" class="group flex min-h-11 items-center rounded-lg p-2 text-base
      font-medium text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 ${active === n.path
      ? 'bg-gray-100 dark:bg-gray-700' : ''}" ${active === n.path ? 'aria-current="page"' : ''}>
      ${icon(n.icon, `h-6 w-6 ${active === n.path ? 'text-gray-900 dark:text-white'
        : 'text-gray-500 group-hover:text-gray-900 dark:text-gray-400 '
        + 'dark:group-hover:text-white'}`)}<span
        class="ml-3">${esc(n.label)}</span></a></li>`;
    const list = (g: number) => `<ul data-group="${g}" class="space-y-2${g ? ' mt-5 border-t '
      + 'border-gray-200 pt-5 dark:border-gray-700' : ''}">${PLACES.filter((n) => n.group === g)
      .map(item).join('')}</ul>`;
    side.innerHTML = Array.from({ length: GROUPS }, (_, g) => list(g)).join('');
  }
  if (bottom) {
    bottom.innerHTML = PLACES.filter((n) => n.tab).map((n) => `<a href="#${n.path}"
      data-testid="tab-${n.path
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
  // On a phone the sidebar is a Flowbite drawer: a chosen place closes it.
  const fb = (window as unknown as { FlowbiteInstances?: { getInstance(t: string, id: string):
    { hide(): void; isVisible(): boolean } | undefined } }).FlowbiteInstances;
  const drawer = fb?.getInstance('Drawer', 'sidebar');
  if (drawer?.isVisible()) {
    drawer.hide();
    // The drawer took the focus with it: the chosen place has it now, once focusDrawer has seen
    // the drawer close and made the page reachable again.
    queueMicrotask(() => document.getElementById('main')!.focus({ preventScroll: true }));
  }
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
keepSidebarHonest(document.getElementById('sidebar')!);
focusDrawer(document.getElementById('sidebar')!, document.querySelector('[data-testid="menu"]')!,
  document.querySelectorAll<HTMLElement>('[data-behind-drawer]'));
document.getElementById('build-version')!.outerHTML = versionHtml();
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
