import 'flowbite';
import './styles.css';
import { cues, soundPrefs } from './ui/adapters';
import { esc, icon, setCrumbs } from './ui/dom';
import { NOT_FOUND, renderNotFound } from './ui/notfound';
import { type Place, PLACES, placeOf } from './ui/places';
import { GROUPS } from './ui/routes';
import { parse } from './ui/router';
import { focusDrawer, keepSidebarHonest, skipTo } from './ui/shell';
import { startAlpine } from './ui/stores';
import { offerInstall, registerServiceWorker, watchConnection } from './pwa/register';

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
  paintNav(here ? r.path : '');
  // On a phone the sidebar is a Flowbite drawer: a chosen place closes it.
  const fb = (window as unknown as { FlowbiteInstances?: { getInstance(t: string, id: string):
    { hide(): void; isVisible(): boolean } | undefined } }).FlowbiteInstances;
  const drawer = fb?.getInstance('Drawer', 'sidebar');
  if (drawer?.isVisible()) {
    drawer.hide();
    // The drawer took the focus with it: the chosen place has it now.
    document.getElementById('main')!.focus({ preventScroll: true });
  }
  setCrumbs(!here ? [[NOT_FOUND, '']]
    : here.path === '/' ? [] : [[here.label, `#${here.path}`]]);
  cleanup = view(root, r);
  const label = here?.label ?? NOT_FOUND;
  document.title = `${label} · Prismatic BoxER`;
  // A hash route loads no document, so a screen reader is told where it went.
  if (moved && !first) document.getElementById('announce')!.textContent = label;
  document.documentElement.dataset.route = r.path;
}

startAlpine();
keepSidebarHonest(document.getElementById('sidebar')!);
focusDrawer(document.getElementById('sidebar')!, document.querySelector('[data-testid="menu"]')!);
skipTo(document.querySelector('[data-testid="skip"]')!, document.getElementById('main')!);
cues().muted = soundPrefs().muted;
window.addEventListener('hashchange', route);
// The first tap anywhere unlocks sound for the cues that follow without a tap.
window.addEventListener('pointerdown', () => void cues().unlock().catch(() => undefined), {
  once: true,
});
route();
watchConnection(document.getElementById('offline')!, window);
const install = offerInstall([...document.querySelectorAll<HTMLElement>('[data-install-offer]')],
  window);
for (const b of document.querySelectorAll('[data-install]')) b.addEventListener('click', install);
// Installable and offline (src/pwa): only a build has a worker to register.
if (import.meta.env.PROD) {
  void registerServiceWorker(navigator.serviceWorker, import.meta.env.BASE_URL).then((scope) => {
    if (scope) document.documentElement.dataset.sw = scope;
  });
}
document.documentElement.dataset.ready = 'true';
