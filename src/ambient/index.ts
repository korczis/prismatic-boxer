import './ambient.css';
import type { PoseFrame } from '../vision/types';
import { lookOf } from './kinds';
import { stillGradient, type Palette } from './palette';
import {
  decide, degrade, lighten, REASON_TEXT, type Mode, type Plan, type Reason,
} from './policy';
import type { Sketch } from './sketch';
import { resolvePalette } from './tokens';

// The living background of every page: a p5 sketch at low resolution behind the content, blurred,
// drawn from the app's own signal (the demo athlete, or the live pose while training) in the hue
// of the page's kind. This file is small and loads with the page; the sketch and p5 load lazily.

/** Where the settings keep the person's choice: the intensity (0.2..1), after 'off:' when off. */
export const AMBIENT_KEY = 'boxer.ambient';
/** The weakest intensity the settings offer: below it the field barely moves. */
export const MIN_INTENSITY = 0.2;

export type Source = 'demo' | 'live';

export interface AmbientOptions {
  /** 'demo': the synthetic athlete; 'live': the poses given to pose(), the demo between them. */
  source?: Source;
  /** A kind (src/ambient/kinds.ts) whose hue and motion the page takes. */
  palette?: string;
  /** MIN_INTENSITY..1: how strongly the athlete stirs the field and how bright its streaks. */
  intensity?: number;
  /** The page is heavy itself (the training view): the layer takes the lite tier. */
  busy?: boolean;
}

export interface LivePose {
  frame: PoseFrame | null;
  at: number;
}

export interface Status {
  mode: Mode;
  reason: Reason;
  text: string;
}

export const clampIntensity = (x: number): number =>
  (Number.isFinite(x) ? Math.max(MIN_INTENSITY, Math.min(1, x)) : 1);

/** The stored choice: on or off, and the intensity. */
export function readPref(raw: string | null = localStorage.getItem(AMBIENT_KEY)): { on: boolean;
  intensity: number } {
  const off = raw?.startsWith('off') ?? false;
  return { on: !off, intensity: clampIntensity(raw === null ? 1 : Number(raw.replace(/^off:?/,
    '') || 1)) };
}

export class Ambient {
  host: HTMLElement | null = null;
  plan: Plan = decide({ enabled: false, reducedMotion: false, saveData: false });
  palette: Palette | null = null;
  kind = 'brand';
  source: Source = 'demo';
  intensity = 1;
  busy = false;
  live: LivePose | null = null;
  /** When the person (or a live pose) last did something; IDLE_MS later the animation rests. */
  lastActive = performance.now();
  private idle = false;
  private sketch: Sketch | null = null;
  private hidden = false;

  /** A page sets what the background shows; unset keys keep their value. */
  set(o: AmbientOptions): void {
    if (o.source) this.source = o.source;
    if (o.palette) this.kind = o.palette;
    if (o.intensity !== undefined) this.intensity = clampIntensity(o.intensity);
    if (o.busy !== undefined && o.busy !== this.busy) {
      this.busy = o.busy;
      if (this.host) return this.replan();
    }
    this.repaint();
  }

  /** The newest live pose (null: nobody in view); a 'live' page follows it while it comes. */
  pose(frame: PoseFrame | null): void {
    this.live = { frame, at: performance.now() };
    this.wake();
  }

  /** The sketch saw nothing happen for IDLE_MS: it rests until the next sign of life. */
  rest(): void {
    this.idle = true;
    this.pause();
  }

  /** The settings' switch and slider: stored, and applied at once. */
  choose(on: boolean, intensity: number): void {
    localStorage.setItem(AMBIENT_KEY, `${on ? '' : 'off:'}${clampIntensity(intensity)}`);
    this.intensity = clampIntensity(intensity);
    this.replan();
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
    this.intensity = readPref().intensity;
    document.addEventListener('visibilitychange', () => this.pause());
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']) {
      window.addEventListener(type, this.wake, { capture: true, passive: true });
    }
    new IntersectionObserver(([e]) => {
      this.hidden = !e.isIntersecting;
      this.pause();
    }).observe(host);
    // The theme is a class on <html>: its colours are read again when it changes.
    new MutationObserver(() => this.repaint()).observe(document.documentElement, {
      attributeFilter: ['class'],
    });
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.replan());
    this.replan();
  }

  /** The sketch measured its own frames: one tier down when they cost too much. */
  measured(avgMs: number, frames: number): void {
    const next = degrade(this.plan, avgMs, frames);
    if (next) this.adopt(next);
  }

  /** The sketch failed: the background goes away and the page carries on. */
  fail(): void {
    this.adopt({ ...this.plan, mode: 'off', reason: 'error' });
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
      enabled: readPref().on,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      saveData: nav.connection?.saveData === true,
      cores: nav.hardwareConcurrency,
      memoryGb: nav.deviceMemory,
    });
    this.adopt(this.busy ? lighten(plan) : plan);
  }

  private adopt(plan: Plan): void {
    this.plan = plan;
    const host = this.host!;
    document.documentElement.dataset.ambient = plan.mode;
    Object.assign(host.dataset, { mode: plan.mode, tier: plan.tier, reason: plan.reason });
    host.hidden = plan.mode === 'off';
    host.style.setProperty('--ambient-blur', `${plan.blurPx}px`);
    if ((plan.mode === 'live' || plan.mode === 'still') && !this.sketch) {
      // A normal lazy chunk: the service worker precaches it from the build manifest.
      void import('./sketch').then(({ startSketch }) => {
        this.sketch ??= startSketch(host, this);
        this.pause();
      });
    }
    this.repaint();
    this.pause();
  }

  private repaint(): void {
    const host = this.host;
    if (!host) return;
    this.palette = resolvePalette(lookOf(this.kind).family);
    Object.assign(host.dataset, { kind: this.kind, source: this.source,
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

/** One line per page: the layer behind everything under `root` (the body). */
export function mountAmbient(root: HTMLElement): Ambient {
  ambient.mount(root);
  return ambient;
}
