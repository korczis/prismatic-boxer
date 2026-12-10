import './landing.css';
import Alpine from 'alpinejs';
import 'flowbite';
import { mountAmbient } from '../ambient';
import { Hero } from './hero';
import { EXERCISE_LABEL, FAULT_LABEL, KERNEL_FAILED_HTML, type Diagnosis } from './live';
import {
  readMaximised, readMotion, writeMaximised, writeMotion, type MotionId,
} from './motions';
import {
  readReplayNoise, readView, writeReplayNoise, writeView, type ViewParams,
} from './controls';
import { wantsCards } from './card-state';
import { LAB_DEFAULTS, readLab, SPEEDS, writeLab, type LabParams } from './lab';
import type { LiveBio } from './bio';
import { scriptFailure, scriptsReady, watchScripts } from '../kernel/scripts';
import { KERNEL_FAILED } from '../ui/labels';
import { STORY } from './story';
import { maximisable } from '../ui/viz-frame';
import { mountSwitcher } from '../i18n/switcher';
import { applyChoice, currentTheme } from '../theme/dom';
import { nextChoice } from '../theme/themes';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The browser asks to save data (as the living background reads it, src/ambient). */
const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  ?.saveData === true;
/** The carousel's cards stay stills, and its slides wait, until the person presses play. */
const carouselStill = reducedMotion || saveData;
/** How long a slide stays before the carousel moves on by itself. */
const SLIDE_MS = 7000;
// Not reactive on purpose: p5 must never be wrapped in Alpine's proxies.
let hero: Hero | null = null;
let refreshCharts: (() => void) | null = null;
let bio: LiveBio | null = null;
let viewfinder: import('./viewfinder').Viewfinder | null = null;
let viewUrl = 0;
let liveCarousel: import('./carousel').LiveCarousel | null = null;
/** How long a slider rests before its value goes to the address: Safari refuses a burst. */
const URL_MS = 250;

/** Runs `then` once `el` comes near the screen. */
const whenNear = (el: Element, then: () => void, margin = '200px') => {
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    then();
  }, { rootMargin: margin });
  io.observe(el);
};

/** What runs the analysers at once waits for the exercise scripts too (ADR 0012). */
const withScripts = <T>(chunk: Promise<T>): Promise<T> => scriptsReady.then(() => chunk);

const replaceQuery = (query: string) =>
  history.replaceState(null, '', `${location.pathname}${query}${location.hash}`);

Alpine.data('landing', () => ({
  motion: readMotion(location.search) as MotionId,
  maximised: readMaximised(location.search),
  paused: false,
  dark: document.documentElement.classList.contains('dark'),
  theme: currentTheme().id,
  detectedLabel: STORY.simulator.nothing as string,
  count: 0,
  faults: [] as string[],
  // The laboratory: its parameters live in the address, its charts are drawn on demand.
  lab: readLab(location.search) as LabParams,
  labMax: new URLSearchParams(location.search).get('max') === 'lab',
  SPEEDS,
  // The carousel: autoplay only without reduced motion or data saving, held while hovered or
  // focused.
  slide: 0,
  slideCount: 0,
  playing: !carouselStill,
  held: false,
  // The virtual camera of the framing check, and the replay's camera noise: both in the address.
  view: readView(location.search) as ViewParams,
  viewPaused: reducedMotion,
  viewMax: new URLSearchParams(location.search).get('max') === 'zaber',
  rnoise: readReplayNoise(location.search),

  init() {
    const host = document.getElementById('hero-canvas')!;
    hero = new Hero(host, {
      motion: this.motion,
      reduced: reducedMotion,
      onDiagnosis: (d: Diagnosis) => this.show(d),
    });
    const vitals = document.getElementById('vitalni-funkce')!;
    maximisable(document.getElementById('prijem-top')!);
    const labRoot = document.getElementById('laborator')!;
    whenNear(labRoot, () => this.drawLab());
    if (this.labMax) {
      document.body.style.overflow = 'hidden';
      // Maximised from the address, the section itself never scrolls into view.
      this.drawLab();
    }
    // ECharts loads when its charts come near the screen, not with the first paint.
    whenNear(vitals, () => void withScripts(import('./charts')).then(({ mountCharts }) => {
      refreshCharts = mountCharts(vitals, () => ({ dark: this.dark, theme: this.theme }));
    }), '600px');
    const vf = document.getElementById('viewfinder')!;
    if (this.viewMax) document.body.style.overflow = 'hidden';
    whenNear(vf, () => void import('./viewfinder').then(({ Viewfinder }) => {
      viewfinder = new Viewfinder(vf, document.querySelector('[data-vf-details]')!,
        { ...this.view }, this.viewPaused);
    }));
    const replay = document.getElementById('replay')!;
    whenNear(replay, () => this.replaySet(this.rnoise));
    // Scripts back after a failure: what was drawn without them is drawn again.
    watchScripts(() => {
      if (scriptFailure()) return;
      if (vitals.querySelector('[data-testid="kernel-failed"]')) refreshCharts?.();
      if (labRoot.querySelector('[data-testid="kernel-failed"]')) this.drawLab();
      if (replay.dataset.state === 'failed') this.replaySet(this.rnoise);
    });
    // The live cards: at once when the address names one, else when the section comes near. The
    // module itself loads three.js only with the first card on screen.
    const cviky = document.getElementById('cviky')!;
    const mountCards = () => void import('./cards')
      .then((m) => m.mountCards(cviky, reducedMotion, replaceQuery));
    if (wantsCards(location.search)) mountCards();
    else whenNear(cviky, mountCards);
    this.slideCount = document.querySelectorAll('[aria-roledescription="slide"]').length;
    // The carousel's live cards: the module, and three.js with it, once the carousel comes near.
    const ukazky = document.querySelector<HTMLElement>('[data-testid="carousel"]')!;
    whenNear(ukazky, () => void import('./carousel').then(({ mountCarousel }) => {
      liveCarousel = mountCarousel(ukazky, carouselStill, this.playing, this.slide);
    }));
    setInterval(() => {
      if (this.playing && !this.held && !document.hidden) this.next();
    }, SLIDE_MS);
    if (this.maximised) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.maximised) this.toggleMax();
      if (e.key === 'Escape' && this.labMax) this.toggleLabMax();
      if (e.key === 'Escape' && this.viewMax) this.toggleViewMax();
    });
  },

  show(d: Diagnosis) {
    const nothing = scriptFailure() ? KERNEL_FAILED.title : STORY.simulator.nothing;
    this.detectedLabel = d.detected ? EXERCISE_LABEL[d.detected] : nothing;
    this.count = d.count;
    this.faults = d.faults.map((f) => FAULT_LABEL[f]);
  },

  setMotion(motion: MotionId) {
    this.motion = motion;
    replaceQuery(writeMotion(location.search, motion));
    this.show({ detected: null, count: 0, faults: [] });
    hero?.setMotion(motion);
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
    void withScripts(Promise.all([import('./charts'), import('./bio')])).then(([
      { renderLab }, { LiveBio },
    ]) => {
      renderLab(root, { dark: this.dark, theme: this.theme }, { ...this.lab });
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

  viewSet(change: Partial<ViewParams>) {
    this.view = { ...this.view, ...change };
    viewfinder?.set({ ...this.view });
    clearTimeout(viewUrl);
    viewUrl = window.setTimeout(() => replaceQuery(writeView(location.search, this.view)), URL_MS);
  },

  toggleViewPause() {
    this.viewPaused = !this.viewPaused;
    viewfinder?.setPaused(this.viewPaused);
  },

  toggleViewMax() {
    this.viewMax = !this.viewMax;
    const q = new URLSearchParams(location.search);
    if (this.viewMax) q.set('max', 'zaber');
    else q.delete('max');
    const query = q.toString();
    replaceQuery(query ? `?${query}` : '');
    document.body.style.overflow = this.viewMax ? 'hidden' : '';
    if (!this.viewMax) document.querySelector<HTMLElement>('[data-testid="vf-fullscreen"]')
      ?.focus();
  },

  /** Replays the labelled synthetic trace with `noise` cm of camera noise, into #replay. */
  replaySet(noise: number) {
    this.rnoise = noise;
    replaceQuery(writeReplayNoise(location.search, noise));
    const host = document.getElementById('replay')!;
    host.dataset.state = 'running';
    void withScripts(import('./evidence')).then(({ replayHtml, runReplay }) => {
      const v = runReplay(noise);
      if (scriptFailure()) {
        // Push-ups nobody counted are no evidence.
        host.innerHTML = KERNEL_FAILED_HTML;
        host.dataset.state = 'failed';
        return;
      }
      host.innerHTML = replayHtml(v);
      host.dataset.noise = String(noise);
      host.dataset.counted = String(v.rows.reduce((n, r) => n + r.counted, 0));
      host.dataset.state = 'done';
    });
  },

  go(i: number) {
    this.slide = (i + this.slideCount) % this.slideCount;
    liveCarousel?.show(this.slide);
  },

  next() {
    this.go(this.slide + 1);
  },

  prev() {
    this.go(this.slide - 1);
  },

  togglePlay() {
    this.playing = !this.playing;
    liveCarousel?.play(this.playing);
  },

  hold(on: boolean) {
    this.held = on;
  },

  toggleTheme() {
    // Every theme of the registry in turn: dark, light, Růžová.
    const t = applyChoice(nextChoice(currentTheme().id, false));
    this.dark = t.dark;
    this.theme = t.id;
    refreshCharts?.();
    this.drawLab();
  },
}));

window.Alpine = Alpine;
Alpine.start();
mountAmbient(document.body);
mountSwitcher(document, window, import.meta.env.BASE_URL);

declare global {
  interface Window {
    Alpine: typeof Alpine;
  }
}
