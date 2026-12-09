import { WebGLRenderer } from 'three';
import { Ring } from '../biomech/telemetry';
import { RUNNING_EVENT } from './running';

/**
 * One WebGL renderer for every 3D skeleton on the page, and one animation loop. A browser gives
 * a page about sixteen WebGL contexts; a gallery of twenty techniques would lose some of them.
 * So no view owns a context: each draws its scene into the shared renderer's off-screen canvas
 * and copies the picture into its own 2D canvas, in the same task, before the browser presents.
 * Views that are off screen, hidden or idle are skipped, so the loop's work is bounded by what
 * is visible and moving.
 */

export type Tier = 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  /** The largest device-pixel ratio drawn: a phone's 3x costs nine times the pixels of 1x. */
  dprCap: number;
  antialias: boolean;
  /** Sphere and cylinder detail of the stage. */
  detail: 'high' | 'low';
}

export interface Device {
  cores: number;
  /** GiB, navigator.deviceMemory (Chromium only); 0 when unknown. */
  memory: number;
  /** A touch screen as the main pointer: a phone or a tablet. */
  coarse: boolean;
}

/** The tier a device starts at, from what it says of itself; the loop steps down from there
 *  when frames take too long (see FRAME_BUDGET_MS). */
export function qualityFor(d: Device): Quality {
  const weak = (d.cores > 0 && d.cores <= 4) || (d.memory > 0 && d.memory <= 2);
  const tier: Tier = weak ? 'low' : d.coarse ? 'medium' : 'high';
  return QUALITY[tier];
}

export const QUALITY: Record<Tier, Quality> = {
  high: { tier: 'high', dprCap: 2, antialias: true, detail: 'high' },
  medium: { tier: 'medium', dprCap: 1.5, antialias: true, detail: 'high' },
  low: { tier: 'low', dprCap: 1, antialias: false, detail: 'low' },
};

/** A frame of the whole loop over this (ms, 95th percentile) is too slow for 60 fps with room
 *  to spare: the pixel ratio steps down by DPR_STEP, to at least MIN_SCALE of the tier's cap. */
export const FRAME_BUDGET_MS = 14;
export const DPR_STEP = 0.8;
export const MIN_SCALE = 0.5;
/** Frames measured before a step and between two steps. */
export const ADAPT_FRAMES = 90;

/** What the loop asks of a view. */
export interface Drawable {
  /** On screen, the page visible, not disposed. */
  readonly active: boolean;
  /** Advances time; returns whether the picture changed and must be drawn. */
  tick(now: number): boolean;
  draw(gl: WebGLRenderer | null): void;
  /** The context was lost (true) or restored (false). */
  lost(on: boolean): void;
  /** Its tick or draw threw: the view says so and stops; the others go on. */
  failed(e: unknown): void;
}

/**
 * The loop and the renderer. `scale` (0..1] multiplies every view's pixel ratio; it falls when
 * the measured frame time says the device cannot keep up.
 */
export class Shared {
  readonly views = new Set<Drawable>();
  readonly frames = new Ring();
  readonly quality: Quality;
  gl: WebGLRenderer | null = null;
  /** Why WebGL could not start; the views then draw in 2D. */
  failure: string | null = null;
  scale = 1;
  isLost = false;
  /** The renderer is in a VR or AR session (src/viz3d/immersive.ts): the page's views wait. */
  presenting = false;
  /** Whether a view is on screen; `onRunning` hears every change. */
  running = false;
  onRunning: (on: boolean) => void = () => undefined;
  private raf = 0;
  private measured = 0;
  private width = 1;
  private height = 1;

  constructor(quality: Quality, make: () => WebGLRenderer = () => new WebGLRenderer({
    antialias: quality.antialias, alpha: false, powerPreference: 'high-performance',
  })) {
    this.quality = quality;
    try {
      this.gl = make();
      this.gl.setPixelRatio(1);
      const canvas = this.gl.domElement;
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.setLost(true);
      });
      canvas.addEventListener('webglcontextrestored', () => this.setLost(false));
    } catch (e) {
      this.failure = e instanceof Error ? e.message : String(e);
    }
  }

  private setLost(on: boolean): void {
    this.isLost = on;
    for (const v of this.views) v.lost(on);
    this.wake();
  }

  add(v: Drawable): void {
    this.views.add(v);
    this.wake();
  }

  remove(v: Drawable): void {
    this.views.delete(v);
    if (!this.views.size) this.setRunning(false);
  }

  private setRunning(on: boolean): void {
    if (on === this.running) return;
    this.running = on;
    this.onRunning(on);
  }

  /** Starts the loop if it is not running. */
  wake(): void {
    if (!this.raf && this.views.size && !this.presenting) this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  /** Grows the shared canvas to hold a w × h picture (never shrinks: a resize costs a copy). */
  fit(w: number, h: number): { width: number; height: number } {
    if (this.gl && (w > this.width || h > this.height)) {
      this.width = Math.max(w, this.width);
      this.height = Math.max(h, this.height);
      this.gl.setSize(this.width, this.height, false);
    }
    return { width: this.width, height: this.height };
  }

  loop(now: number): void {
    this.raf = 0;
    if (!this.views.size || this.presenting) return;
    // Asked for first, so nothing a view does can end the loop.
    this.raf = requestAnimationFrame((t) => this.loop(t));
    const t0 = performance.now();
    let drew = false;
    for (const v of this.views) {
      try {
        if (!v.active || !v.tick(now)) continue;
        v.draw(this.isLost ? null : this.gl);
        drew = true;
      } catch (e) {
        v.failed(e);
      }
    }
    if (drew) this.measure(performance.now() - t0);
    this.setRunning([...this.views].some((v) => v.active));
  }

  /** Records a frame's time and steps the pixel ratio down when the device cannot keep up. */
  measure(ms: number): void {
    this.frames.push(ms);
    if (++this.measured < ADAPT_FRAMES) return;
    this.measured = 0;
    if (this.frames.timing().p95 > FRAME_BUDGET_MS && this.scale > MIN_SCALE) {
      this.scale = Math.max(MIN_SCALE, this.scale * DPR_STEP);
      this.frames.clear();
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.views.clear();
    this.setRunning(false);
    this.gl?.dispose();
  }
}

let instance: Shared | null = null;

/** The page's one loop and renderer, created on first use. */
export function shared(): Shared {
  if (!instance) {
    const nav = navigator as Navigator & { deviceMemory?: number };
    instance = new Shared(qualityFor({
      cores: nav.hardwareConcurrency ?? 0,
      memory: nav.deviceMemory ?? 0,
      coarse: matchMedia('(pointer: coarse)').matches,
    }));
    instance.onRunning = (on) => {
      document.dispatchEvent(new CustomEvent(RUNNING_EVENT, { detail: on }));
    };
    // A handle for diagnostics and the end-to-end suite: lose and restore the context on demand.
    (globalThis as { boxerSkeleton?: unknown }).boxerSkeleton = {
      shared: instance,
      loseContext: () => instance?.gl?.forceContextLoss(),
      restoreContext: () => instance?.gl?.forceContextRestore(),
    };
  }
  return instance;
}
