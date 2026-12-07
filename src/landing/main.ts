import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { Hero } from './hero';
import { EXERCISE_LABEL, FAULT_LABEL, type Diagnosis } from './live';
import {
  readMaximised, readMotion, writeMaximised, writeMotion, type MotionId,
} from './motions';
import { LAB_DEFAULTS, readLab, SPEEDS, writeLab, type LabParams } from './lab';
import type { LiveBio } from './bio';
import { scriptFailure } from '../kernel/scripts';
import { KERNEL_FAILED } from '../ui/labels';
import { STORY } from './story';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How long a slide stays before the carousel moves on by itself. */
const SLIDE_MS = 7000;
// Not reactive on purpose: p5 must never be wrapped in Alpine's proxies.
let hero: Hero | null = null;
let refreshCharts: (() => void) | null = null;
let bio: LiveBio | null = null;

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
  // The laboratory: its parameters live in the address, its charts are drawn on demand.
  lab: readLab(location.search) as LabParams,
  labMax: new URLSearchParams(location.search).get('max') === 'lab',
  SPEEDS,
  // The carousel: autoplay only without reduced motion, held while hovered or focused.
  slide: 0,
  slideCount: 0,
  playing: !reducedMotion,
  held: false,

  init() {
    const host = document.getElementById('hero-canvas')!;
    hero = new Hero(host, {
      motion: this.motion,
      reduced: reducedMotion,
      onDiagnosis: (d: Diagnosis) => this.show(d),
    });
    const vitals = document.getElementById('vitalni-funkce')!;
    const labRoot = document.getElementById('laborator')!;
    const labIo = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      labIo.disconnect();
      this.drawLab();
    }, { rootMargin: '200px' });
    labIo.observe(labRoot);
    if (this.labMax) {
      document.body.style.overflow = 'hidden';
      // Maximised from the address, the section itself never scrolls into view.
      this.drawLab();
    }
    // ECharts loads with the charts, not with the first paint.
    void import('./charts').then(({ mountCharts }) => {
      refreshCharts = mountCharts(vitals, () => ({ dark: this.dark }));
    });
    this.slideCount = document.querySelectorAll('[aria-roledescription="slide"]').length;
    setInterval(() => {
      if (this.playing && !this.held && !document.hidden) this.next();
    }, SLIDE_MS);
    if (this.maximised) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.maximised) this.toggleMax();
      if (e.key === 'Escape' && this.labMax) this.toggleLabMax();
    });
  },

  show(d: Diagnosis) {
    const nothing = scriptFailure() ? KERNEL_FAILED.title : STORY.simulator.nothing;
    this.detectedLabel = d.detected ? EXERCISE_LABEL[d.detected] : nothing;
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

  labSet(change: Partial<LabParams>) {
    this.lab = { ...LAB_DEFAULTS, ...this.lab, ...change };
    replaceQuery(writeLab(location.search, this.lab));
    this.drawLab();
  },

  drawLab() {
    const root = document.getElementById('laborator')!;
    void Promise.all([import('./charts'), import('./bio')]).then(([{ renderLab }, { LiveBio }]) => {
      renderLab(root, { dark: this.dark }, { ...this.lab });
      bio ??= new LiveBio(document.getElementById('lab-live')!, reducedMotion);
      bio.run({ ...this.lab }, this.dark);
    });
  },

  toggleLabMax() {
    this.labMax = !this.labMax;
    const q = new URLSearchParams(location.search);
    if (this.labMax) q.set('max', 'lab');
    else q.delete('max');
    const query = q.toString();
    replaceQuery(query ? `?${query}` : '');
    document.body.style.overflow = this.labMax ? 'hidden' : '';
    if (!this.labMax) document.querySelector<HTMLElement>('[data-testid="lab-fullscreen"]')?.focus();
    this.drawLab();
  },

  go(i: number) {
    this.slide = (i + this.slideCount) % this.slideCount;
  },

  next() {
    this.go(this.slide + 1);
  },

  prev() {
    this.go(this.slide - 1);
  },

  togglePlay() {
    this.playing = !this.playing;
  },

  hold(on: boolean) {
    this.held = on;
  },

  toggleTheme() {
    this.dark = !this.dark;
    document.documentElement.classList.toggle('dark', this.dark);
    localStorage.setItem('color-theme', this.dark ? 'dark' : 'light');
    refreshCharts?.();
    this.drawLab();
  },
}));

window.Alpine = Alpine;
Alpine.start();

declare global {
  interface Window {
    Alpine: typeof Alpine;
  }
}
