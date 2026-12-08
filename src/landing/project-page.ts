// The "under the hood" page (projekt/index.html): the landing's styles, Flowbite for the navbar's
// collapse, and the one piece of state the page has, the theme.
import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { mountAmbient } from '../ambient';
import { keepSidebarHonest } from '../ui/shell';

Alpine.data('page', () => ({
  dark: document.documentElement.classList.contains('dark'),

  toggleTheme() {
    this.dark = !this.dark;
    document.documentElement.classList.toggle('dark', this.dark);
    localStorage.setItem('color-theme', this.dark ? 'dark' : 'light');
  },
}));

window.Alpine = Alpine;
Alpine.start();
mountAmbient(document.body);
// The sidebar is pinned from lg up, a drawer below; there a chosen section closes it.
const sidebar = document.getElementById('sidebar')!;
keepSidebarHonest(sidebar, 1024);
sidebar.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('a') || sidebar.getAttribute('aria-modal') !== 'true') return;
  document.querySelector<HTMLElement>('[data-drawer-toggle="sidebar"]')!.click();
});
