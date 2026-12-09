import { ANGLES } from '../kernel';
import { at, OUT, S, SEEN } from '../kernel/biomech';
import type { Coach } from '../analysis/coach';
import { t } from '../i18n/t';
import { arm } from '../analysis/body';
import { visibility } from '../analysis/geometry';
import { project } from '../vision/draw';
import type { Fit } from '../vision/fit';
import { BONES, type Exercise, type PoseFrame } from '../vision/types';
import { drawMarks, gaugeBox, type Badge } from './exercise/draw';
import { exerciseMarks } from './exercise/index';
import type { Mark } from './exercise/marks';
import { applies, format, METRICS, type Metric } from './metrics';
import { DRAWN, drawSkeleton, ScreenPose } from './skeleton';
import type { Telemetry } from './telemetry';

/** The overlay's palette: the brand lime, a cool cyan, an amber for guesses. */
export const HUD_COLORS = {
  accent: '#d9f63f',
  cool: '#22d3ee',
  warn: '#f97316',
  ink: '#f9fafb',
  panel: 'rgba(3, 7, 18, 0.62)',
} as const;

/** A readout's text changes at most this often (ms): digits that never settle read as flicker. */
export const HOLD_MS = 160;
/** A velocity arrow shows where the wrist will be this far ahead (s). */
export const LOOKAHEAD_S = 0.1;
/** Wrist and centre-of-mass trail length (frames) and the energy sparkline's length. */
export const TRAIL = 14;
export const SPARK = 120;

export interface HudView {
  width: number;
  height: number;
  /** Canvas pixels per CSS pixel, so text keeps its size on a phone. */
  dpr: number;
  fit: Fit;
  /** The framing guide covers the corners: the corner layers are left out. */
  guide: boolean;
  /** The framing badge's edges in CSS pixels, measured on the page; null when none is shown. */
  badge?: Badge | null;
  /** The count on the gauge, as the journal has it; null shows none. */
  count?: number | null;
  mirror: boolean;
  /** prefers-reduced-motion: no trails, no eased meter. */
  reducedMotion: boolean;
  massKg: number;
  /** The coach whose analysers the exercise layer draws; null draws no exercise layer. */
  coach?: Coach | null;
  /** Unfiltered detector output, shown only in the user-enabled debug blend. */
  raw?: PoseFrame | null;
  /** Pose used for the analyser's exact world-space hand visibility gate. */
  gatePose?: PoseFrame | null;
  gateSource?: 'raw' | 'filtered';
  debug?: boolean;
  fps?: number;
  detectMs?: number | null;
  delegate?: string | null;
  videoWidth?: number;
  videoHeight?: number;
  captureFps?: number;
}

/** Everything a layer reads on one frame. */
interface Ctx {
  ctx: CanvasRenderingContext2D;
  frame: PoseFrame;
  raw: PoseFrame | null;
  out: Float32Array;
  tel: Telemetry;
  view: HudView;
  /** Canvas pixels per drawing unit: one CSS pixel on a phone, more on a large stage. */
  s: number;
  /** Too narrow for every readout: only the metrics marked hud: true are drawn. */
  compact: boolean;
  plank: boolean;
  ppm: number;
}

/** A layer of the overlay. `motion` layers are off under prefers-reduced-motion. */
interface Layer {
  id: string;
  /** Czech, for the in-app help. */
  label: string;
  motion: boolean;
  /** Drawn in a corner the framing guide uses. */
  corner?: boolean;
  draw(h: Hud, c: Ctx): void;
}

/** The metrics each anchor draws, from the table, computed once. */
const BY_ANCHOR = (a: Metric['anchor']) => METRICS.filter((m) => m.hud && m.anchor === a);
/** Under this width (CSS px) the overlay is compact. */
export const COMPACT_PX = 480;
const shown = (m: Metric, c: Ctx) => applies(m, c.plank) && !(c.compact && m.hud === 'wide');
/** The elbow's values are read at the wrist: in a guard two labels would cover each other. */
const READ_AT: Record<number, number> = { 13: 15, 14: 16 };
const AT_JOINTS = BY_ANCHOR('joint');
const AT_COM = BY_ANCHOR('com');
const METERS = BY_ANCHOR('meter');
const SPARKS = BY_ANCHOR('spark');
const PANEL = BY_ANCHOR('panel');

/** Pixels per metre at the body, from the torso's length on screen and in the world. */
function pixelsPerMetre(p: ScreenPose, f: PoseFrame): number {
  const w = f.world;
  const sx = (p.x[11] + p.x[12]) / 2 - (p.x[23] + p.x[24]) / 2;
  const sy = (p.y[11] + p.y[12]) / 2 - (p.y[23] + p.y[24]) / 2;
  const wx = (w[11].x + w[12].x) / 2 - (w[23].x + w[24].x) / 2;
  const wy = (w[11].y + w[12].y) / 2 - (w[23].y + w[24].y) / 2;
  const wz = (w[11].z + w[12].z) / 2 - (w[23].z + w[24].z) / 2;
  const world = Math.hypot(wx, wy, wz);
  return world > 0.05 ? Math.hypot(sx, sy) / world : 0;
}

function pill(c: Ctx, x: number, y: number, lines: string[], dim: boolean, alignRight: boolean) {
  if (lines.length === 0) return;
  const { ctx, s, view } = c;
  const fs = Math.round(11 * s);
  ctx.font = `600 ${fs}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  let w = 0;
  for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const pad = 4 * s;
  const lh = fs + 3 * s;
  // Kept inside the picture: a readout at its edge would be cut off.
  const bw = w + 2 * pad;
  const bh = lines.length * lh + pad;
  const bx = Math.max(0, Math.min(view.width - bw, alignRight ? x - bw : x));
  const by = Math.max(0, Math.min(view.height - bh, y));
  ctx.globalAlpha = dim ? 0.45 : 0.9;
  ctx.fillStyle = HUD_COLORS.panel;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = dim ? HUD_COLORS.warn : HUD_COLORS.ink;
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, bx + pad, by + pad / 2 + i * lh + s));
  ctx.globalAlpha = 1;
}

/** The layers, back to front. A new visual is one row; the help lists them from here. */
export const LAYERS: readonly Layer[] = [
  {
    id: 'scanlines',
    label: 'Jemné řádkování (statické, nebliká)',
    motion: false,
    draw(h, { ctx, view }) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = h.scanPattern(ctx) ?? 'transparent';
      ctx.fillRect(0, 0, view.width, view.height);
    },
  },
  {
    id: 'trails',
    label: 'Stopy zápěstí a těžiště',
    motion: true,
    draw(h, c) {
      const { ctx, s } = c;
      ctx.lineWidth = 2 * s;
      // The centre of mass needs the hips: no trail of a guess.
      const trails = c.out[at(S.HIPS_SEEN)] === 1 ? 3 : 2;
      for (let side = 0; side < trails; side++) {
        if (side < 2 && h.pose.vis[15 + side] < SEEN) continue;
        const n = Math.min(h.trailCount, TRAIL);
        for (let k = 1; k < n; k++) {
          const i0 = ((h.trailHead - k + TRAIL) % TRAIL) * 6 + side * 2;
          const i1 = ((h.trailHead - k - 1 + TRAIL) % TRAIL) * 6 + side * 2;
          ctx.globalAlpha = 0.5 * (1 - k / n);
          ctx.strokeStyle = side === 2 ? HUD_COLORS.cool : HUD_COLORS.accent;
          ctx.beginPath();
          ctx.moveTo(h.trail[i0], h.trail[i0 + 1]);
          ctx.lineTo(h.trail[i1], h.trail[i1 + 1]);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    },
  },
  {
    id: 'skeleton',
    label: 'Kostra: tloušťka podle hloubky, barva podle kinetické energie, kroužek jistoty',
    motion: false,
    draw(h, c) {
      drawSkeleton(c.ctx, h.pose, c.out, { scale: c.s, massKg: c.view.massKg });
    },
  },
  {
    id: 'raw-confidence',
    get label() { return t('diagnostics.rawLayer'); },
    motion: false,
    draw(_h, c) {
      const { raw, ctx, view, s } = c;
      if (!view.debug || !raw) return;
      const points = raw.image.map((point) => {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
        const confidence = visibility(point);
        return { ...project(point, { width: view.width, height: view.height,
          mirror: view.mirror, fit: view.fit }), confidence };
      });
      ctx.lineWidth = 2 * s;
      ctx.lineCap = 'round';
      for (const [a, b] of BONES) {
        const p = points[a];
        const q = points[b];
        if (!p || !q) continue;
        const confidence = Math.min(p.confidence, q.confidence);
        if (confidence < 0.05) continue;
        ctx.globalAlpha = confidence;
        ctx.strokeStyle = confidence >= 0.5 ? HUD_COLORS.cool : HUD_COLORS.warn;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.lineWidth = 1.5 * s;
      for (let i = 0; i < points.length; i++) {
        const point = points[i];
        if (!point) continue;
        const confidence = point.confidence;
        if (confidence < 0.05) continue;
        ctx.globalAlpha = confidence;
        ctx.strokeStyle = confidence >= 0.5 ? HUD_COLORS.cool : HUD_COLORS.warn;
        ctx.beginPath();
        ctx.arc(point.x, point.y, (2 + confidence * 3) * s, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const rate = view.fps && view.fps > 0 ? `${view.fps} fps` : t('diagnostics.waitingFps');
      const latency = view.detectMs === null || view.detectMs === undefined
        ? 'model —' : `model ${Math.round(view.detectMs)} ms`;
      const delegate = view.delegate ? ` · ${view.delegate}` : '';
      const dimensions = view.videoWidth && view.videoHeight
        ? `${view.videoWidth}×${view.videoHeight}` : t('diagnostics.sizePending');
      const captureRate = view.captureFps && view.captureFps > 0
        ? ` @${Math.round(view.captureFps)} fps` : '';
      const gatePose = view.gatePose ?? raw;
      const side = (name: string, sideName: 'left' | 'right') => {
        if (!gatePose) return t('diagnostics.sideUnknown', { side: name });
        const limb = arm(gatePose, sideName);
        const scores = [limb.shoulder, limb.elbow, limb.wrist].map(visibility);
        const open = limb.visibility >= 0.5;
        const source = view.gateSource === 'filtered' ? 'FIL' : 'RAW';
        return t('diagnostics.gate', { source, side: name,
          scores: scores.map((v) => Math.round(v * 100)).join('/'),
          state: t(open ? 'diagnostics.gateOpen' : 'diagnostics.gateBlocked') });
      };
      pill(c, view.width - 8 * s, 8 * s,
        [t('diagnostics.legendSkeleton'), t('diagnostics.legendAlpha'),
          `${dimensions} · pose ${rate} · ${latency}${delegate}`,
          `capture${captureRate} · inference p95 ${Math.round(c.tel.detect.p95)} ms`,
          `${side(t('diagnostics.sideLeft'), 'left')} · `
            + `${side(t('diagnostics.sideRight'), 'right')}`], false, true);
    },
  },
  {
    id: 'vectors',
    label: `Šipky rychlosti zápěstí (kam bude ruka za ${LOOKAHEAD_S * 1000} ms)`,
    motion: false,
    draw(h, c) {
      const { ctx, out, s, view } = c;
      if (c.plank || c.ppm === 0) return;
      for (let side = 0; side < 2; side++) {
        const j = 15 + side;
        const sp = out[OUT.SPEED + j];
        const alpha = Math.max(0, Math.min(1, (sp - 0.3) / 1.2));
        if (alpha === 0) continue;
        const vx = out[OUT.VEL + j * 3] * (view.mirror ? -1 : 1);
        const vy = out[OUT.VEL + j * 3 + 1];
        const x0 = h.pose.x[j];
        const y0 = h.pose.y[j];
        const x1 = x0 + vx * c.ppm * LOOKAHEAD_S;
        const y1 = y0 + vy * c.ppm * LOOKAHEAD_S;
        const a = Math.atan2(y1 - y0, x1 - x0);
        ctx.globalAlpha = alpha * (h.pose.vis[j] >= SEEN ? 1 : 0.4);
        ctx.strokeStyle = HUD_COLORS.cool;
        ctx.fillStyle = HUD_COLORS.cool;
        ctx.lineWidth = 2.5 * s;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - 8 * s * Math.cos(a - 0.4), y1 - 8 * s * Math.sin(a - 0.4));
        ctx.lineTo(x1 - 8 * s * Math.cos(a + 0.4), y1 - 8 * s * Math.sin(a + 0.4));
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  },
  {
    id: 'arcs',
    label: 'Oblouk úhlu kloubu',
    motion: false,
    draw(h, c) {
      const { ctx, s } = c;
      for (const m of AT_JOINTS) {
        if (m.angle === undefined || !applies(m, c.plank)) continue;
        for (let side = 0; side < 2; side++) {
          const [, a, v, b] = ANGLES[m.angle + side];
          const p = h.pose;
          if (Math.min(p.vis[a], p.vis[v], p.vis[b]) < DRAWN) continue;
          const t0 = Math.atan2(p.y[a] - p.y[v], p.x[a] - p.x[v]);
          const t1 = Math.atan2(p.y[b] - p.y[v], p.x[b] - p.x[v]);
          let d = t1 - t0;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          ctx.globalAlpha = p.vis[v] >= SEEN ? 0.85 : 0.3;
          ctx.strokeStyle = HUD_COLORS.accent;
          ctx.lineWidth = 2 * s;
          ctx.beginPath();
          ctx.arc(p.x[v], p.y[v], 16 * s, t0, t0 + d, d < 0);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    },
  },
  {
    id: 'exercise',
    label: 'Analyzátor cviku: jeho prahy, pásma a měřítko nahoře (jedna vrstva na cvik)',
    motion: false,
    draw(h, c) {
      if (!c.view.coach) return;
      const { exercise, marks } = exerciseMarks({
        pose: h.pose, frame: c.frame, coach: c.view.coach,
        count: c.view.count ?? null, ppm: c.ppm, s: c.s,
      });
      h.exercise = exercise;
      h.marks = marks;
      drawMarks(c.ctx, marks.filter((m) => m.kind !== 'gauge'), c.view.width, c.s);
    },
  },
  {
    id: 'readouts',
    label: 'Hodnoty u kloubů (rychlost, síla, úhel…)',
    motion: false,
    draw(h, c) {
      const p = h.pose;
      for (const joint of h.jointLines(c)) {
        if (p.vis[joint.j] < DRAWN) continue;
        // Outwards from the body by the shoulders, not by the hand: a hook crosses the body, and
        // the label must not jump to the other side with it. Side-on in a plank it stays put.
        const side = joint.j % 2 ? 0 : 1;
        const right = c.plank ? side === 0 : p.x[11 + side] < p.x[12 - side];
        const x = p.x[joint.j] + (right ? -14 : 14) * c.s;
        pill(c, x, p.y[joint.j] - 8 * c.s, joint.lines, p.vis[joint.j] < SEEN, right);
      }
    },
  },
  {
    id: 'com',
    label: 'Těžiště (de Leva) a práce kliku',
    motion: false,
    draw(h, c) {
      const { ctx, s } = c;
      if (!c.plank || c.ppm === 0) return;
      const [x, y] = h.comScreen(c);
      ctx.strokeStyle = HUD_COLORS.cool;
      ctx.lineWidth = 1.5 * s;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 7 * s, 0, 2 * Math.PI);
      ctx.moveTo(x - 12 * s, y);
      ctx.lineTo(x + 12 * s, y);
      ctx.moveTo(x, y - 12 * s);
      ctx.lineTo(x, y + 12 * s);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const lines = AT_COM.filter((m) => shown(m, c))
        .map((m) => h.text(m, 0, c)).filter((t) => t !== null) as string[];
      pill(c, x + 14 * s, y + 6 * s, lines, false, false);
    },
  },
  {
    id: 'meter',
    label: 'Ukazatel špičkové rychlosti',
    motion: false,
    draw(h, c) {
      const { ctx, s, view, out, tel } = c;
      const w = 10 * s;
      const top = view.height * 0.18;
      const len = view.height * 0.5;
      METERS.forEach((m, i) => {
        const x = view.width - (18 + i * 22) * s - w;
        const live = METRICS.find((x2) => x2.id === m.live);
        const now = live ? Math.max(live.value(out, 0, tel) ?? 0, live.value(out, 1, tel) ?? 0)
          : 0;
        const peak = Math.max(m.value(out, 0, tel) ?? 0, m.value(out, 1, tel) ?? 0);
        const max = m.max ?? 1;
        h.meterFill += view.reducedMotion ? now - h.meterFill : 0.5 * (now - h.meterFill);
        const fill = Math.min(1, h.meterFill / max) * len;
        ctx.globalAlpha = 0.8;
        ctx.fillStyle = HUD_COLORS.panel;
        ctx.fillRect(x, top, w, len);
        ctx.fillStyle = HUD_COLORS.accent;
        ctx.fillRect(x, top + len - fill, w, fill);
        const py = top + len - Math.min(1, peak / max) * len;
        ctx.fillStyle = HUD_COLORS.ink;
        ctx.fillRect(x - 3 * s, py - 1 * s, w + 6 * s, 2 * s);
        ctx.globalAlpha = 1;
        pill(c, x + w, top + len + 4 * s, [m.label.toUpperCase(), h.text(m, -1, c) ?? '–'],
          false, true);
      });
    },
  },
  {
    id: 'spark',
    label: 'Živá křivka kinetické energie (bez průvodce záběrem)',
    motion: false,
    corner: true,
    draw(h, c) {
      const { ctx, s, view } = c;
      const w = Math.min(view.width * 0.42, 220 * s);
      const hh = 34 * s;
      const x0 = 10 * s;
      const y0 = view.height - hh - 12 * s;
      SPARKS.forEach((m, k) => {
        const y = y0 - k * (hh + 10 * s);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = HUD_COLORS.panel;
        ctx.fillRect(x0, y - 14 * s, w, hh + 16 * s);
        const n = Math.min(h.sparkCount, SPARK);
        let max = m.max ?? 1;
        for (const v of h.spark) max = Math.max(max, v);
        ctx.strokeStyle = HUD_COLORS.accent;
        ctx.lineWidth = 1.5 * s;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const v = h.spark[(h.sparkHead - n + i + SPARK) % SPARK];
          const px = x0 + (i / (SPARK - 1)) * w;
          const py = y + hh - (v / max) * (hh - 4 * s);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = HUD_COLORS.ink;
        ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Menlo, monospace`;
        ctx.textBaseline = 'top';
        ctx.fillText(`${m.symbol} ${h.text(m, 0, c) ?? '–'}`, x0 + 4 * s, y - 12 * s);
      });
    },
  },
  {
    id: 'panel',
    label: 'Souhrn: hmotnost, MET, kcal (bez průvodce záběrem)',
    motion: false,
    corner: true,
    draw(h, c) {
      const lines: string[] = [];
      for (const m of PANEL) {
        if (!shown(m, c)) continue;
        const t = h.text(m, -1, c);
        if (t !== null) lines.push(`${m.label} ${t}`);
      }
      pill(c, 8 * c.s, 8 * c.s, lines, false, false);
    },
  },
  {
    id: 'gauge',
    label: 'Měřítko analyzátoru nahoře: signál, prahy z kódu, pásma a počet (nad vším ostatním)',
    motion: false,
    draw(h, c) {
      const gauges = h.marks.filter((m) => m.kind === 'gauge');
      // Below the framing badge where the two would meet, however long its advice is.
      const { badge: b, dpr, width } = c.view;
      const badge = b ? { right: b.right * dpr, bottom: b.bottom * dpr } : null;
      drawMarks(c.ctx, gauges, width, c.s, badge);
      const box = gaugeBox(width, c.s, badge);
      h.gaugeAt = { left: box.x / dpr, top: box.y / dpr, bottom: (box.y + box.h) / dpr };
    },
  },
];

/**
 * The sci-fi HUD: every layer of LAYERS drawn from the kernel's output (a Float32Array) over
 * the camera. Text is held for HOLD_MS so digits settle; nothing blinks, nothing flashes
 * (WCAG 2.3.1); under prefers-reduced-motion the motion layers are skipped.
 */
export class Hud {
  readonly pose = new ScreenPose();
  /** Wrist L, wrist R and centre of mass, screen x and y, a ring of TRAIL frames. */
  readonly trail = new Float32Array(TRAIL * 6);
  trailHead = 0;
  trailCount = 0;
  readonly spark = new Float32Array(SPARK);
  sparkHead = 0;
  sparkCount = 0;
  meterFill = 0;
  /** Frames drawn, and the layers drawn on the last one (tests and the developer panel). */
  frames = 0;
  drawn: string[] = [];
  /** The exercise the exercise layer drew on the last frame, and its marks. */
  exercise: Exercise | null = null;
  marks: Mark[] = [];
  /** Where the gauge was drawn, in CSS pixels of the picture. */
  gaugeAt = { left: 0, top: 0, bottom: 0 };
  private readonly held = new Map<string, { text: string | null; at: number }>();
  private pattern: CanvasPattern | null = null;
  private patternFor: CanvasRenderingContext2D | null = null;
  private now = 0;

  /** The scanline pattern, built once per context: a 1-px line every 3 px. */
  scanPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
    if (this.patternFor !== ctx) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 3;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(217, 246, 63, 0.045)';
      g.fillRect(0, 0, 1, 1);
      this.pattern = ctx.createPattern(c, 'repeat');
      this.patternFor = ctx;
    }
    return this.pattern;
  }

  /** A metric's text for a side (-1: both, "L / R"), held for HOLD_MS. */
  text(m: Metric, side: number, c: Ctx): string | null {
    const key = `${m.id}:${side}`;
    const h = this.held.get(key);
    if (h && this.now - h.at < HOLD_MS) return h.text;
    let text: string | null;
    if (side < 0 && m.sided) {
      const l = m.value(c.out, 0, c.tel);
      const r = m.value(c.out, 1, c.tel);
      text = l === null && r === null ? null : `${format(m, l)} / ${format(m, r)}`;
    } else {
      const v = m.value(c.out, Math.max(0, side), c.tel);
      text = v === null ? null : format(m, v);
    }
    this.held.set(key, { text, at: this.now });
    return text;
  }

  /** The readout lines at each joint, from the table. */
  jointLines(c: Ctx): Array<{ j: number; lines: string[] }> {
    const by = new Map<number, string[]>();
    for (const m of AT_JOINTS) {
      if (!shown(m, c)) continue;
      for (let side = 0; side < 2; side++) {
        const j = READ_AT[m.joints[side]] ?? m.joints[side];
        const t = this.text(m, side, c);
        if (t === null) continue;
        const lines = by.get(j) ?? [];
        lines.push(`${m.symbol} ${t}`);
        by.set(j, lines);
      }
    }
    return [...by.entries()].map(([j, lines]) => ({ j, lines }));
  }

  comScreen(c: Ctx): [number, number] {
    const p = this.pose;
    const hx = (p.x[23] + p.x[24]) / 2;
    const hy = (p.y[23] + p.y[24]) / 2;
    const w = c.frame.world;
    const ox = c.out[at(S.COM_X)] - (w[23].x + w[24].x) / 2;
    const oy = c.out[at(S.COM_Y)] - (w[23].y + w[24].y) / 2;
    return [hx + ox * c.ppm * (c.view.mirror ? -1 : 1), hy + oy * c.ppm];
  }

  /** Draws the overlay for one frame; clears the canvas when nobody is in view. */
  draw(
    ctx: CanvasRenderingContext2D,
    frame: PoseFrame | null,
    out: Float32Array,
    tel: Telemetry,
    view: HudView,
    now: number,
  ): void {
    ctx.clearRect(0, 0, view.width, view.height);
    this.drawn = [];
    this.exercise = null;
    this.marks = [];
    if (!frame || frame.image.length < 33 || frame.world.length < 33) return;
    this.now = now;
    this.pose.smooth(frame, view.width, view.height, view.mirror, view.fit);
    const s = view.dpr * Math.max(1, Math.min(view.width, view.height) / view.dpr / 480);
    const c: Ctx = {
      ctx, frame, raw: view.raw ?? null, out, tel, view, s,
      compact: view.width / view.dpr < COMPACT_PX,
      plank: out[at(S.PLANK)] === 1,
      ppm: pixelsPerMetre(this.pose, frame),
    };
    this.record(c);
    for (const layer of LAYERS) {
      if ((layer.motion && view.reducedMotion) || (layer.corner && view.guide)
        || (layer.id === 'raw-confidence' && !view.debug)) continue;
      layer.draw(this, c);
      this.drawn.push(layer.id);
    }
    this.frames++;
  }

  private record(c: Ctx): void {
    const o = this.trailHead * 6;
    const [cx, cy] = this.comScreen(c);
    this.trail.set([this.pose.x[15], this.pose.y[15], this.pose.x[16], this.pose.y[16], cx, cy], o);
    this.trailHead = (this.trailHead + 1) % TRAIL;
    this.trailCount = Math.min(TRAIL, this.trailCount + 1);
    this.spark[this.sparkHead] = SPARKS[0].value(c.out, 0, c.tel) ?? 0;
    this.sparkHead = (this.sparkHead + 1) % SPARK;
    this.sparkCount = Math.min(SPARK, this.sparkCount + 1);
  }

  /** One line for screen readers and tests: the panel's metrics, as text. */
  summary(out: Float32Array, tel: Telemetry): string {
    const plank = out[at(S.PLANK)] === 1;
    return PANEL.concat(AT_COM).filter((m) => applies(m, plank)).map((m) => {
      const l = m.value(out, 0, tel);
      if (l === null) return null;
      const v = m.sided ? `${format(m, l)} / ${format(m, m.value(out, 1, tel))}` : format(m, l);
      return `${m.label} ${v}`;
    }).filter(Boolean).join(' · ');
  }

  reset(): void {
    this.pose.reset();
    this.trailHead = this.trailCount = this.sparkHead = this.sparkCount = 0;
    this.meterFill = 0;
    this.spark.fill(0);
    this.held.clear();
  }
}
