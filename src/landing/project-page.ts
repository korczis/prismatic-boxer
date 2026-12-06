// The "under the hood" page (projekt/index.html): the landing's styles, Flowbite for the navbar's
// collapse, and the one piece of state the page has, the theme.
import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { honestDrawer } from '../ui/drawer';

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
// The sidebar is pinned from lg up, a drawer below.
honestDrawer(document.getElementById('sidebar')!, matchMedia('(min-width: 1024px)'));
