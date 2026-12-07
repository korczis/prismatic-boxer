// The background's p5 sketch, loaded lazily by src/ambient/index.ts. It draws at a fraction of
// the screen's resolution (CSS scales it up and blurs it): a field of particles stirred by the
// athlete's joints, a light streak behind each wrist, and a soft pulse at every wrist-speed peak.
import type P5 from 'p5';
import { DEMO, programmeAt } from '../demo/synth';
import p5 from '../landing/p5';
import type { Ambient } from './index';
import { lookOf, MOTIONS } from './kinds';
import { toCss } from './palette';
import { IDLE_MS } from './policy';
import { flow, PULSE_MS, Signal, STALE_MS, stage, TRAIL } from './signal';

export interface Sketch {
  /** Re-reads the plan and the palette (a tier, a theme or a page changed). */
  refresh(): void;
  pause(paused: boolean): void;
}

/** The still (reduced motion) shows the demo athlete this far into its shadowboxing. */
export const STILL_AT = DEMO.slice(0, DEMO.findIndex((s) => s.motion === 'shadowbox'))
  .reduce((t, s) => t + s.ms, 0) + 1700;
/** Steps the still simulates before it is drawn, so its trails have length. */
export const STILL_STEPS = 45;
/** Share of the picture that fades per frame at 30 fps: the length of the trails. */
const FADE = 0.12;

export function startSketch(host: HTMLElement, a: Ambient): Sketch {
  const signal = new Signal();
  let parts = new Float32Array(0);
  let clock = 0;
  let fed = -1;
  let frames = 0;
  let avgMs = 0;
  let avgDt = 1000 / 30;
  let paused = true;
  let w = 0;
  let h = 0;
  let canvas: HTMLCanvasElement | null = null;
  let tier = a.plan.tier;
  let drawn: 'live' | 'demo' = 'demo';

  const fit = (p: P5) => {
    const pw = Math.max(16, Math.round(innerWidth * a.plan.scale));
    const ph = Math.max(16, Math.round(innerHeight * a.plan.scale));
    if (pw !== w || ph !== h) {
      w = pw;
      h = ph;
      p.resizeCanvas(w, h);
      canvas!.style.width = '100%';
      canvas!.style.height = '100%';
    }
    if (parts.length !== a.plan.particles * 2) {
      parts = Float32Array.from({ length: a.plan.particles * 2 }, (_, i) =>
        Math.random() * (i % 2 ? h : w));
    }
    p.frameRate(a.plan.fps);
  };

  /** Feeds the signal its next pose: the live one while it is fresh, else the demo athlete. */
  const feed = (now: number, dt: number) => {
    const live = a.live;
    drawn = a.source === 'live' && live && now - live.at < STALE_MS ? 'live' : 'demo';
    if (drawn === 'live') {
      if (live!.at !== fed) signal.feed(live!.frame, now);
      fed = live!.at;
      return;
    }
    clock += dt;
    signal.feed(programmeAt(DEMO, clock), now);
  };

  const step = (p: P5, ctx: CanvasRenderingContext2D, now: number, dt: number) => {
    feed(now, dt);
    const pal = a.palette!;
    const m = MOTIONS[lookOf(a.kind).motion];
    const s = stage(w, h);
    const sec = dt / 1000;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0, 0, 0, ${1 - (1 - FADE) ** (sec * 30)})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    // The particles: each moves with the field and draws its path since the last frame.
    ctx.lineWidth = 1;
    ctx.strokeStyle = toCss(pal.field);
    const intensity = a.intensity;
    for (let i = 0; i < parts.length; i += 2) {
      const x = parts[i];
      const y = parts[i + 1];
      const n = p.noise(x * 0.02, y * 0.02, now * 0.0001);
      const [vx, vy] = flow(x, y, signal.joints, s, m, n, intensity);
      const nx = (((x + vx * sec) % w) + w) % w;
      const ny = (((y + vy * sec) % h) + h) % h;
      ctx.globalAlpha = Math.min(1, 0.35 + Math.hypot(vx, vy) / s.size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(Math.abs(nx - x) < w / 2 ? nx : x, Math.abs(ny - y) < h / 2 ? ny : y);
      ctx.stroke();
      parts[i] = nx;
      parts[i + 1] = ny;
    }
    // A glow over the athlete's hips that swells with the work.
    const hips = signal.joints[7];
    if (hips) {
      const gx = s.x + hips.x * s.size;
      const gy = s.y + hips.y * s.size;
      const r = s.size * (0.22 + Math.min(0.2, signal.energy * 0.05));
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, toCss(pal.accent, Math.min(1, 0.25 * sec * 30)));
      g.addColorStop(1, toCss(pal.accent, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // The wrists' light streaks and the pulses of their peaks.
    ctx.strokeStyle = toCss(pal.accent);
    ctx.lineCap = 'round';
    for (const trail of signal.trails) {
      for (let k = 1; k < trail.length; k++) {
        ctx.globalAlpha = (k / TRAIL) * intensity;
        ctx.lineWidth = Math.max(1, s.size * 0.012 * (k / TRAIL));
        ctx.beginPath();
        ctx.moveTo(s.x + trail[k - 1].x * s.size, s.y + trail[k - 1].y * s.size);
        ctx.lineTo(s.x + trail[k].x * s.size, s.y + trail[k].y * s.size);
        ctx.stroke();
      }
    }
    for (const pulse of signal.pulses) {
      const age = (now - pulse.t) / PULSE_MS;
      ctx.globalAlpha = (1 - age) * pulse.strength;
      ctx.lineWidth = Math.max(1, s.size * 0.02 * (1 - age));
      ctx.beginPath();
      ctx.arc(s.x + pulse.x * s.size, s.y + pulse.y * s.size, s.size * (0.03 + 0.25 * age), 0,
        Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  /** The still: the demo athlete mid-combination, simulated for a moment and drawn once. */
  const still = (p: P5, ctx: CanvasRenderingContext2D) => {
    clock = STILL_AT;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < STILL_STEPS; k++) step(p, ctx, STILL_AT + k * 33, 33);
    host.dataset.frames = '1';
  };

  const inst = new p5((p: P5) => {
    p.setup = () => {
      canvas = p.createCanvas(16, 16).elt as HTMLCanvasElement;
      canvas.dataset.testid = 'ambient-canvas';
      p.pixelDensity(1);
      fit(p);
      if (paused) p.noLoop();
    };
    p.draw = () => {
      const began = performance.now();
      const ctx = p.drawingContext as CanvasRenderingContext2D;
      try {
        if (a.plan.mode === 'still') {
          still(p, ctx);
          p.noLoop();
          return;
        }
        if (began - a.lastActive > IDLE_MS) return a.rest();
        const dt = Math.min(p.deltaTime || 1000 / a.plan.fps, 100);
        step(p, ctx, began, dt);
      } catch {
        a.fail();
        return;
      }
      frames += 1;
      const ms = performance.now() - began;
      avgMs = frames === 1 ? ms : avgMs + (ms - avgMs) * 0.05;
      avgDt += (p.deltaTime - avgDt) * 0.05;
      if (frames % 15 === 0) {
        Object.assign(host.dataset, { frames: String(frames), frameMs: avgMs.toFixed(2),
          fps: (1000 / avgDt).toFixed(1), drawn });
        a.measured(avgMs, frames);
      }
    };
    p.windowResized = () => {
      fit(p);
      p.redraw();
    };
  }, host);

  return {
    refresh() {
      if (!canvas) return;
      // A new tier is measured afresh.
      if (a.plan.tier !== tier) frames = 0;
      tier = a.plan.tier;
      fit(inst);
      if (a.plan.mode === 'still') inst.redraw();
    },
    pause(on: boolean) {
      paused = on;
      if (!canvas) return;
      if (on) inst.noLoop();
      else inst.loop();
    },
  };
}
