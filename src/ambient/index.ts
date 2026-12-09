import { RUNNING_EVENT } from '../viz3d/running';
import './ambient.css';
import { lookOf } from './kinds';
import type { Meter } from './meter';
import { stillGradient, type Palette } from './palette';
import {
  decide, degrade, limit, makeWay, missing, REASON_TEXT, type Mode, type Plan, type Reason,
} from './policy';
import type { Sketch } from './sketch';
import { resolvePalette } from './tokens';

// The living background of every page: a p5 sketch at low resolution behind the content, blurred,
// drawn from the app's own signal (the motion of the demo athlete) in the hue
// of the page's kind. This file is small and loads with the page; the sketch and p5 load lazily.

/** Where the settings keep the person's choice: the intensity (0.2..1), after 'off:' when off. */
export const AMBIENT_KEY = 'boxer.ambient';
/** The weakest intensity the settings offer: below it the field barely moves. */
export const MIN_INTENSITY = 0.2;

/** Dispatched on the document whenever the plan or the person's choice changed. */
export const CHANGE_EVENT = 'ambientchange';
/** The sketch is fetched when the page is idle, at the latest this many ms after it is wanted. */
export const LOAD_WITHIN_MS = 2000;

/** The background moves again this long after the last 3D skeleton left the screen: one view is
 *  often replaced by the next. */
export const AFTER_3D_MS = 500;

export interface AmbientOptions {
  /** A kind (src/ambient/kinds.ts) whose hue and motion the page takes. */
  palette?: string;
  /** MIN_INTENSITY..1: how strongly the athlete stirs the field and how bright its streaks. */
  intensity?: number;
  /** The page recognises a pose, from the camera or the demo: there is no layer at all. */
  pose?: boolean;
}

export interface Status {
  mode: Mode;
  reason: Reason;
  text: string;
}

export const clampIntensity = (x: number): number =>
  (Number.isFinite(x) ? Math.max(MIN_INTENSITY, Math.min(1, x)) : 1);

/** The stored text; null when there is none or the browser blocks storage. */
function stored(): string | null {
  try {
    return localStorage.getItem(AMBIENT_KEY);
  } catch {
    return null;
  }
}

/** The stored choice: on or off, and the intensity. */
export function readPref(raw: string | null = stored()): { on: boolean; intensity: number } {
  const off = raw?.startsWith('off') ?? false;
  return { on: !off, intensity: clampIntensity(raw === null ? 1 : Number(raw.replace(/^off:?/,
    '') || 1)) };
}

export class Ambient {
  host: HTMLElement | null = null;
  plan: Plan = decide({ enabled: false, reducedMotion: false, saveData: false });
  palette: Palette | null = null;
  kind = 'brand';
  /** The person's switch. */
  on = true;
  intensity = 1;
  pose = false;
  /** A 3D skeleton is on screen: the layer is one still. */
  private beside3d = false;
  private after3d = 0;
  /** When the person last did something; IDLE_MS later the animation rests. */
  lastActive = performance.now();
  /** The step down or the failure this page has seen: kept until the switch is used. */
  private learned: Plan | null = null;
  private idle = false;
  private sketch: Sketch | null = null;
  /** The sketch's code is on its way. */
  private loading = false;
  private hidden = false;

  /** A page sets what the background shows; unset keys keep their value. */
  set({ palette = this.kind, intensity = this.intensity, pose = this.pose }: AmbientOptions): void {
    // An address that only changes a parameter must not draw the still again.
    if (palette === this.kind && intensity === this.intensity && pose === this.pose) return;
    this.kind = palette;
    this.intensity = clampIntensity(intensity);
    this.pose = pose;
    if (this.host) this.replan();
  }

  /** The sketch saw nothing happen for IDLE_MS: it rests until the next sign of life. */
  rest(): void {
    this.idle = true;
    this.pause();
  }

  /** The person's switch and slider: applied at once, and stored where the browser allows it. */
  choose(on: boolean, intensity = this.intensity): void {
    this.prefer(on, clampIntensity(intensity));
    try {
      localStorage.setItem(AMBIENT_KEY, `${on ? '' : 'off:'}${this.intensity}`);
    } catch {
      // Storage is blocked: the choice holds for this page.
    }
  }

  status(): Status {
    return { mode: this.plan.mode, reason: this.plan.reason, text: REASON_TEXT[this.plan.reason] };
  }

  /** Mounts the layer as the first child of `root`, once. */
  mount(root: HTMLElement): void {
    if (this.host) return;
    const host = document.createElement('div');
    host.id = 'ambient';
    host.dataset.testid = 'ambient';
    host.setAttribute('aria-hidden', 'true');
    root.prepend(host);
    this.host = host;
    Object.assign(this, readPref());
    document.addEventListener('visibilitychange', () => this.pause());
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']) {
      window.addEventListener(type, this.wake, { capture: true, passive: true });
    }
    new IntersectionObserver(([e]) => {
      this.hidden = !e.isIntersecting;
      this.pause();
    }).observe(host);
    // The theme is a class and a data-theme on <html> (src/theme/themes.ts): its colours are read
    // again when either changes.
    new MutationObserver(() => this.repaint()).observe(document.documentElement, {
      attributeFilter: ['class', 'data-theme'],
    });
    // The app reloads itself when a chunk is lost (src/pwa/register.ts); decoration is no reason.
    // Listening from the start matters: on window, Chromium calls listeners in the order they
    // were added, capturing or not, and the app adds its own after this one. Only the sketch's
    // own chunks are held back: a view's chunk lost while the sketch loads still reloads the app.
    window.addEventListener('vite:preloadError', (e) => {
      if (this.loading && sketchChunkLost(e)) e.stopImmediatePropagation();
    }, true);
    document.addEventListener(RUNNING_EVENT, (e) => {
      const on = (e as CustomEvent<boolean>).detail;
      clearTimeout(this.after3d);
      this.after3d = window.setTimeout(() => this.make3dRoom(on), on ? 0 : AFTER_3D_MS);
    });
    // Another tab of the site changed the choice (a null key: it cleared the storage).
    window.addEventListener('storage', (e) => {
      if (e.key !== null && e.key !== AMBIENT_KEY) return;
      const { on, intensity } = readPref();
      this.prefer(on, intensity);
    });
    // A sketch that never arrived is asked for again once there is a network.
    window.addEventListener('online', () => {
      if (this.learned?.reason === 'missing') this.learn(null);
    });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.replan());
    this.replan();
  }

  private make3dRoom(on: boolean): void {
    if (on === this.beside3d) return;
    this.beside3d = on;
    this.replan();
  }

  /** The sketch measured its own frames: one tier down when they cost too much or come late. */
  measured(m: ReturnType<Meter['read']>): void {
    const next = degrade(this.plan, m);
    if (next) this.learn(next);
  }

  /** The sketch failed: the background goes away and the page carries on. */
  fail(): void {
    this.learn({ ...this.plan, mode: 'off', reason: 'error' });
  }

  private learn(plan: Plan | null): void {
    this.learned = plan;
    this.replan();
  }

  private prefer(on: boolean, intensity: number): void {
    if (on !== this.on) {
      // The switch is a fresh start: a failed sketch is built again, a slow one measured again.
      if (this.learned?.reason === 'error') this.drop();
      this.learned = null;
    }
    this.on = on;
    this.intensity = intensity;
    this.replan();
  }

  /** Takes the sketch away, canvas and loop; the next plan that draws builds a new one. */
  private drop(): void {
    this.sketch?.remove();
    this.sketch = null;
    delete this.host!.dataset.frames;
  }

  private readonly wake = (): void => {
    this.lastActive = performance.now();
    if (this.idle) {
      this.idle = false;
      this.pause();
    }
  };

  private replan(): void {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean };
      deviceMemory?: number };
    const plan = decide({
      enabled: this.on,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      saveData: nav.connection?.saveData === true,
      cores: nav.hardwareConcurrency,
      memoryGb: nav.deviceMemory,
    });
    this.adopt(limit(makeWay(plan, this.pose ? 'pose' : this.beside3d ? '3d' : 'no'),
      this.learned));
  }

  private adopt(plan: Plan): void {
    this.plan = plan;
    const host = this.host!;
    document.documentElement.dataset.ambient = plan.mode;
    Object.assign(host.dataset, { mode: plan.mode, tier: plan.tier, reason: plan.reason });
    host.hidden = plan.mode === 'off';
    // blur(0px) would still be a filter for the compositor.
    host.style.setProperty('--ambient-filter', plan.blurPx ? `blur(${plan.blurPx}px)` : 'none');
    if (this.pose) this.drop();
    if (this.draws() && !this.sketch) {
      // After the page's own first render, which must not wait for the animation's code.
      const load = () => { if (this.draws()) this.load().catch(() => this.fail()); };
      if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: LOAD_WITHIN_MS });
      else setTimeout(load, LOAD_WITHIN_MS / 4);
    }
    this.repaint();
    this.pause();
    document.dispatchEvent(new Event(CHANGE_EVENT));
  }

  private draws(): boolean {
    return this.plan.mode === 'live' || this.plan.mode === 'still';
  }

  /** Fetches and starts the sketch, unless it runs, is on its way or is no longer wanted. */
  private async load(): Promise<void> {
    if (this.sketch || this.loading) return;
    this.loading = true;
    // A lazy chunk the service worker stores on first use, not on install (src/pwa/precache.ts).
    const code = await import('./sketch').catch(() => null);
    this.loading = false;
    if (!code) return this.learn(missing());
    if (!this.draws()) return;
    this.sketch = code.startSketch(this.host!, this);
    this.pause();
  }

  private repaint(): void {
    const host = this.host;
    if (!host) return;
    this.palette = resolvePalette(lookOf(this.kind).family);
    Object.assign(host.dataset, { kind: this.kind,
      intensity: String(this.intensity) });
    host.style.opacity = String(this.palette.opacity);
    host.style.backgroundImage = this.plan.mode === 'css' ? stillGradient(this.palette) : '';
    this.sketch?.refresh();
  }

  private pause(): void {
    const paused = document.hidden || this.hidden || this.idle || this.plan.mode !== 'live';
    Object.assign(this.host!.dataset, { state: paused ? 'paused' : 'running',
      idle: String(this.idle) });
    this.sketch?.pause(paused);
  }
}

/** The one background of the page. */
export const ambient = new Ambient();

/**
 * One line per page: the layer behind everything under `root` (the body), and every
 * [data-ambient-toggle] button there wired to switch it. A button holds both its faces,
 * [data-when="on"] and [data-when="off"]; the one that applies is shown.
 */
export function mountAmbient(root: HTMLElement): Ambient {
  const buttons = root.querySelectorAll<HTMLElement>('[data-ambient-toggle]');
  const show = () => buttons.forEach((b) => b.querySelectorAll<HTMLElement>('[data-when]')
    .forEach((face) => { face.hidden = (face.dataset.when === 'on') !== ambient.on; }));
  buttons.forEach((b) => b.addEventListener('click', () => ambient.choose(!ambient.on)));
  document.addEventListener(CHANGE_EVENT, show);
  ambient.mount(root);
  return ambient;
}

/** The chunks the sketch loads (`./sketch` and the p5 it imports), by their built names. */
const SKETCH_CHUNK = /\/(?:sketch|p5)-[^/]*\.js/;

/** Whether a lost-chunk event (Vite's `vite:preloadError`) is about the sketch's own code. */
export function sketchChunkLost(e: Event): boolean {
  const payload = (e as Event & { payload?: unknown }).payload;
  return SKETCH_CHUNK.test(payload instanceof Error ? payload.message : String(payload ?? ''));
}
