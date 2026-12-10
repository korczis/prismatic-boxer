// The "under the hood" page (projekt/index.html): the landing's styles, Flowbite for the navbar's
// collapse, the theme, and the existence matrix's filters (src/landing/existence-view.ts).
import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { mountAmbient } from '../ambient';
import { mountExistence } from './existence-view';
import { mountSwitcher } from '../i18n/switcher';
import { keepSidebarHonest } from '../ui/shell';
import { applyChoice, currentTheme } from '../theme/dom';
import { nextChoice } from '../theme/themes';

Alpine.data('page', () => ({
  dark: document.documentElement.classList.contains('dark'),
  theme: currentTheme().id,

  toggleTheme() {
    const t = applyChoice(nextChoice(currentTheme().id, false));
    this.dark = t.dark;
    this.theme = t.id;
  },
}));

window.Alpine = Alpine;
Alpine.start();
mountAmbient(document.body);
mountSwitcher(document, window, import.meta.env.BASE_URL);
mountExistence(document, window);
// The sidebar is pinned from lg up, a drawer below; there a chosen section closes it.
const sidebar = document.getElementById('sidebar')!;
keepSidebarHonest(sidebar, 1024);
sidebar.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('a') || sidebar.getAttribute('aria-modal') !== 'true') return;
  document.querySelector<HTMLElement>('[data-drawer-toggle="sidebar"]')!.click();
});
