import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { Hero } from './hero';
import { EXERCISE_LABEL, FAULT_LABEL, type Diagnosis } from './live';
import {
  readMaximised, readMotion, writeMaximised, writeMotion, type MotionId,
} from './motions';
import { STORY } from './story';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Not reactive on purpose: p5 must never be wrapped in Alpine's proxies.
let hero: Hero | null = null;
let refreshCharts: (() => void) | null = null;

const replaceQuery = (query: string) =>
  history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);

Alpine.data('landing', () => ({
  motion: readMotion(location.search) as MotionId,
  maximised: readMaximised(location.search),
  paused: false,
  dark: document.documentElement.classList.contains('dark'),
  detectedLabel: STORY.simulator.nothing as string,
  count: 0,
  faults: [] as string[],

  init() {
    const host = document.getElementById('hero-canvas')!;
    hero = new Hero(host, {
      motion: this.motion,
      reduced: reducedMotion,
      onDiagnosis: (d: Diagnosis) => this.show(d),
    });
    const vitals = document.getElementById('vitalni-funkce')!;
    // ECharts loads with the charts, not with the first paint.
    void import('./charts').then(({ mountCharts }) => {
      refreshCharts = mountCharts(vitals, () => ({ dark: this.dark }));
    });
    if (this.maximised) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.maximised) this.toggleMax();
    });
  },

  show(d: Diagnosis) {
    this.detectedLabel = d.detected ? EXERCISE_LABEL[d.detected] : STORY.simulator.nothing;
    this.count = d.count;
    this.faults = d.faults.map((f) => FAULT_LABEL[f]);
  },

  setMotion(motion: MotionId, scroll = false) {
    this.motion = motion;
    replaceQuery(writeMotion(location.search, motion));
    this.show({ detected: null, count: 0, faults: [] });
    hero?.setMotion(motion);
    if (scroll) document.getElementById('simulator')?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  },

  togglePause() {
    this.paused = !this.paused;
    hero?.setPaused(this.paused);
  },

  toggleMax() {
    this.maximised = !this.maximised;
    replaceQuery(writeMaximised(location.search, this.maximised));
    document.body.style.overflow = this.maximised ? 'hidden' : '';
    const button = document.querySelector<HTMLElement>('[data-testid="sim-fullscreen"]');
    if (!this.maximised) button?.focus();
  },

  toggleTheme() {
    this.dark = !this.dark;
    document.documentElement.classList.toggle('dark', this.dark);
    localStorage.setItem('color-theme', this.dark ? 'dark' : 'light');
    refreshCharts?.();
  },
}));

window.Alpine = Alpine;
Alpine.start();

declare global {
  interface Window {
    Alpine: typeof Alpine;
  }
}
