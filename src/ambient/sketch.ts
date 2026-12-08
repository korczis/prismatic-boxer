// The background's p5 sketch, loaded lazily by src/ambient/index.ts. It draws at a fraction of
// the screen's resolution (CSS scales it up and blurs it): a field of particles stirred by the
// athlete's joints, a light streak behind each wrist, and a soft pulse at every wrist-speed peak.
import type P5 from 'p5';
import { DEMO, programmeAt } from '../demo/synth';
import p5 from '../landing/p5';
import type { Ambient } from './index';
import { lookOf, MOTIONS } from './kinds';
import { Meter } from './meter';
import { toCss } from './palette';
import { IDLE_MS } from './policy';
import { flow, PULSE_MS, Signal, stage, TRAIL } from './signal';

export interface Sketch {
  /** Re-reads the plan and the palette (a tier, a theme or a page changed). */
  refresh(): void;
  pause(paused: boolean): void;
  /** Takes the canvas and the loop away. */
  remove(): void;
}

/** The still (reduced motion) shows the demo athlete this far into its shadowboxing. */
export const STILL_AT = DEMO.slice(0, DEMO.findIndex((s) => s.motion === 'shadowbox'))
  .reduce((t, s) => t + s.ms, 0) + 1700;
/** Steps the still simulates before it is drawn, so its trails have length. */
export const STILL_STEPS = 45;
/** Share of the picture that fades per frame at 30 fps: the length of the trails. */
const FADE = 0.12;

/** A phone's address bar hides and shows: a height change within this share keeps the canvas. */
export const KEEP_HEIGHT = 0.2;

/** `n` particles spread evenly over w x h, always the same way (the R2 sequence), as x, y pairs. */
export const scatter = (n: number, w: number, h: number) =>
  Float32Array.from({ length: n * 2 }, (_, i) => (i % 2
    ? (((i >> 1) * 0.5698402909980532) % 1) * h : (((i >> 1) * 0.7548776662466927) % 1) * w));

/** Whether a canvas of w x h still serves a window that asks for pw x ph. */
export const fits = (w: number, h: number, pw: number, ph: number): boolean =>
  pw === w && Math.abs(ph - h) <= h * KEEP_HEIGHT;

export function startSketch(host: HTMLElement, a: Ambient): Sketch {
  const signal = new Signal();
  const meter = new Meter();
  let parts = new Float32Array(0);
  let clock = 0;
  let paused = true;
  let w = 0;
  let h = 0;
  let canvas: HTMLCanvasElement | null = null;
  let tier = a.plan.tier;
  /** The surface the canvas is painted on now, as CSS. */
  let ground = '';
  /** Every other canvas of the page with its own touch-action, until the first frame. */
  let touch: [HTMLCanvasElement, string][] = [];

  /**
   * Sizes the canvas to the window and the tier; the picture and the particles stretch along.
   * True when the size changed.
   */
  const fit = (p: P5): boolean => {
    const pw = Math.max(16, Math.round(innerWidth * a.plan.scale));
    const ph = Math.max(16, Math.round(innerHeight * a.plan.scale));
    const resize = !fits(w, h, pw, ph);
    if (resize) {
      const old = document.createElement('canvas');
      old.width = canvas!.width;
      old.height = canvas!.height;
      old.getContext('2d')!.drawImage(canvas!, 0, 0);
      parts = parts.map((v, i) => (i % 2 ? (v * ph) / h : (v * pw) / w));
      w = pw;
      h = ph;
      p.resizeCanvas(w, h, true);
      (p.drawingContext as CanvasRenderingContext2D).drawImage(old, 0, 0, w, h);
      canvas!.style.width = '100%';
      canvas!.style.height = '100%';
    }
    if (parts.length !== a.plan.particles * 2) parts = scatter(a.plan.particles, w, h);
    p.frameRate(a.plan.fps);
    return resize;
  };

  const fill = (ctx: CanvasRenderingContext2D, colour: string,
    how: GlobalCompositeOperation = 'source-over') => {
    ctx.globalCompositeOperation = how;
    ctx.globalAlpha = 1;
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, w, h);
  };

  /** A canvas painted on another theme's surface starts again on this one's. */
  const onSurface = (ctx: CanvasRenderingContext2D) => {
    const surface = toCss(a.palette!.surface);
    if (surface !== ground) fill(ctx, surface);
    ground = surface;
  };

  /** One frame: `sig`'s athlete stirs the particles `ps`. */
  const step = (p: P5, ctx: CanvasRenderingContext2D, sig: Signal, ps: Float32Array, now: number,
    dt: number) => {
    const pal = a.palette!;
    const m = MOTIONS[lookOf(a.kind).motion];
    const s = stage(w, h);
    const sec = dt / 1000;
    fill(ctx, toCss(pal.surface, 1 - (1 - FADE) ** (sec * 30)));
    // The particles: each moves with the field and draws its path since the last frame.
    ctx.lineCap = 'round';
    ctx.lineWidth = 1;
    ctx.strokeStyle = toCss(pal.field);
    const intensity = a.intensity;
    for (let i = 0; i < ps.length; i += 2) {
      const x = ps[i];
      const y = ps[i + 1];
      const n = p.noise(x * 0.02, y * 0.02, now * 0.0001);
      const [vx, vy] = flow(x, y, sig.joints, s, m, n, intensity);
      const nx = (((x + vx * sec) % w) + w) % w;
      const ny = (((y + vy * sec) % h) + h) % h;
      ctx.globalAlpha = Math.min(1, 0.35 + Math.hypot(vx, vy) / s.size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(Math.abs(nx - x) < w / 2 ? nx : x, Math.abs(ny - y) < h / 2 ? ny : y);
      ctx.stroke();
      ps[i] = nx;
      ps[i + 1] = ny;
    }
    // A glow over the athlete's hips that swells with the work.
    const hips = sig.joints[7];
    if (hips) {
      const gx = s.x + hips.x * s.size;
      const gy = s.y + hips.y * s.size;
      const r = s.size * (0.22 + Math.min(0.2, sig.energy * 0.05));
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, toCss(pal.accent, Math.min(1, 0.25 * sec * 30)));
      g.addColorStop(1, toCss(pal.accent, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // The wrists' light streaks and the pulses of their peaks.
    ctx.strokeStyle = toCss(pal.accent);
    for (const trail of sig.trails) {
      for (let k = 1; k < trail.length; k++) {
        ctx.globalAlpha = (k / TRAIL) * intensity;
        ctx.lineWidth = Math.max(1, s.size * 0.012 * (k / TRAIL));
        ctx.beginPath();
        ctx.moveTo(s.x + trail[k - 1].x * s.size, s.y + trail[k - 1].y * s.size);
        ctx.lineTo(s.x + trail[k].x * s.size, s.y + trail[k].y * s.size);
        ctx.stroke();
      }
    }
    for (const pulse of sig.pulses) {
      const age = (now - pulse.t) / PULSE_MS;
      // Only within its life: an arc of a negative radius throws.
      if (age < 0 || age > 1) continue;
      ctx.globalAlpha = (1 - age) * pulse.strength;
      ctx.lineWidth = Math.max(1, s.size * 0.02 * (1 - age));
      ctx.beginPath();
      ctx.arc(s.x + pulse.x * s.size, s.y + pulse.y * s.size, s.size * (0.03 + 0.25 * age), 0,
        Math.PI * 2);
      ctx.stroke();
    }
    // Per channel, exactly: the contrast budget holds whatever the blending rounded to.
    fill(ctx, toCss(pal.lo), 'lighten');
    fill(ctx, toCss(pal.hi), 'darken');
    ctx.globalCompositeOperation = 'source-over';
  };

  /**
   * The still: the demo athlete mid-combination, simulated for a moment and drawn once. Its
   * signal and particles are its own, so it is the same picture every time and leaves the live
   * ones alone.
   */
  const still = (p: P5, ctx: CanvasRenderingContext2D) => {
    const sig = new Signal();
    const ps = scatter(a.plan.particles, w, h);
    fill(ctx, toCss(a.palette!.surface));
    for (let k = 1; k <= STILL_STEPS; k++) {
      const t = STILL_AT + k * 33;
      sig.feed(programmeAt(DEMO, t), t);
      step(p, ctx, sig, ps, t, 33);
    }
    host.dataset.frames = '1';
  };

  const live = (p: P5, ctx: CanvasRenderingContext2D) => {
    const began = performance.now();
    if (!paused && began - a.lastActive > IDLE_MS) return a.rest();
    const dt = Math.min(p.deltaTime || 1000 / a.plan.fps, 100);
    clock += dt;
    signal.feed(programmeAt(DEMO, clock), began);
    step(p, ctx, signal, parts, began, dt);
    meter.add(performance.now() - began, p.deltaTime);
    if (meter.frames % 15) return;
    const m = meter.read();
    Object.assign(host.dataset, { frames: String(meter.frames), frameMs: m.costMs.toFixed(2),
      fps: (1000 / m.gapMs).toFixed(1) });
    a.measured(m);
  };

  const inst = new p5((p: P5) => {
    p.setup = () => {
      try {
        canvas = p.createCanvas(16, 16).elt as HTMLCanvasElement;
        canvas.dataset.testid = 'ambient-canvas';
        p.pixelDensity(1);
        w = canvas.width;
        h = canvas.height;
        fit(p);
        onSurface(p.drawingContext as CanvasRenderingContext2D);
        if (paused) p.noLoop();
        // After setup() p5 sets touch-action: none on every canvas of the document, which would
        // stop a finger from scrolling over the page's own: the first frame gives it back.
        touch = [...document.querySelectorAll('canvas')].filter((c) => c !== canvas)
          .map((c) => [c, c.style.touchAction]);
      } catch {
        p.noLoop();
        a.fail();
      }
    };
    p.draw = () => {
      for (const [c, own] of touch) c.style.touchAction = own;
      touch = [];
      const ctx = p.drawingContext as CanvasRenderingContext2D;
      // Read afresh each time: the live frame's own measurement may turn the plan into a still.
      const mode = () => a.plan.mode;
      try {
        if (mode() === 'live') live(p, ctx);
        if (mode() === 'still') still(p, ctx);
      } catch {
        a.fail();
      }
    };
    p.windowResized = () => {
      // A resting picture is drawn once at its new size.
      if (canvas && fit(p) && paused) void p.redraw();
    };
  }, host);

  return {
    refresh() {
      if (!canvas || a.plan.mode === 'off') return;
      // A new tier is measured afresh.
      if (a.plan.tier !== tier) meter.reset();
      tier = a.plan.tier;
      fit(inst);
      onSurface(inst.drawingContext as CanvasRenderingContext2D);
      if (a.plan.mode === 'still') void inst.redraw();
    },
    pause(on: boolean) {
      paused = on;
      if (!canvas) return;
      if (!on) return inst.loop();
      inst.noLoop();
      // noLoop() leaves the frame already asked for, and loop() would start a second chain.
      cancelAnimationFrame((inst as unknown as { _requestAnimId: number })._requestAnimId);
    },
    remove() {
      // p5 starts asynchronously: a sketch taken away before its setup() must not run it later.
      (inst as unknown as { hitCriticalError: boolean }).hitCriticalError = true;
      void inst.remove();
    },
  };
}
