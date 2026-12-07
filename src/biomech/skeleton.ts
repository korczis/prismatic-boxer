import { visibility } from '../analysis/geometry';
import { OUT, SEEN, SEGMENTS } from '../kernel/biomech';
import { place, type Fit } from '../vision/fit';
import { LANDMARK_COUNT, type PoseFrame } from '../vision/types';

/** Every body connection of MediaPipe's pose landmarker (POSE_CONNECTIONS), 35 pairs. */
export const CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 7], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
  [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28],
  [27, 29], [28, 30], [29, 31], [30, 32], [27, 31], [28, 32],
];

/** Landmarks outside de Leva's endpoints and the segment they belong to: face to the head,
 *  fingers to the hands, heels and toes to the feet. */
const EXTRA: Record<number, string> = {
  1: 'head', 2: 'head', 3: 'head', 4: 'head', 5: 'head', 6: 'head', 7: 'head', 8: 'head',
  9: 'head', 10: 'head', 17: 'handLeft', 19: 'handLeft', 21: 'handLeft', 18: 'handRight',
  20: 'handRight', 22: 'handRight', 29: 'footLeft', 31: 'footLeft', 30: 'footRight',
  32: 'footRight',
};

/** The segment (row of SEGMENTS) whose kinetic energy colours a connection: the one whose end
 *  points hold both landmarks, else the one an extra landmark belongs to, else the trunk. */
export function segmentOf(a: number, b: number): number {
  const ends = (s: (typeof SEGMENTS)[number]) => new Set([...s.from, ...s.to]);
  const exact = SEGMENTS.findIndex((s) => ends(s).has(a) && ends(s).has(b));
  if (exact >= 0) return exact;
  const name = EXTRA[a] ?? EXTRA[b];
  const i = SEGMENTS.findIndex((s) => s.name === name);
  return i >= 0 ? i : SEGMENTS.findIndex((s) => s.name === 'trunk');
}

/** The segment of each connection, computed once. */
export const BONE_SEGMENT = CONNECTIONS.map(([a, b]) => segmentOf(a, b));

/** Every landmark a connection touches, and a scratch row of heat indices: built once. */
const JOINTS_DRAWN = [...new Set(CONNECTIONS.flat())];
const HEAT_ROW = new Int8Array(SEGMENTS.length);

/** Below this visibility the model has no evidence for a joint, so nothing is drawn there. */
export const DRAWN = 0.15;

/** Specific kinetic energy (J/kg, ½v²) at which a limb glows hottest: 4 m/s. */
export const HOT_J_PER_KG = 8;

/** The heat ramp, cool to hot: cyan, the brand lime, orange. Quantised so no colour string is
 *  built per frame. */
const RAMP = [[34, 211, 238], [217, 246, 63], [249, 115, 22]];
export const HEAT: readonly string[] = Array.from({ length: 16 }, (_, i) => {
  const t = i / 15;
  const seg = Math.min(1, Math.floor(t * 2));
  const k = t * 2 - seg;
  const [a, b] = [RAMP[seg], RAMP[seg + 1]];
  const c = a.map((x, j) => Math.round(x + (b[j] - x) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
});

/** The heat index (0..15) of a segment from the kernel's kinetic energy and the body mass. */
export function heatIndex(out: ArrayLike<number>, row: number, massKg: number): number {
  const m = (massKg * SEGMENTS[row].massPct) / 100;
  const specific = m > 0 ? out[OUT.KE + row] / m : 0;
  return Math.max(0, Math.min(15, Math.round((specific / HOT_J_PER_KG) * 15)));
}

/** Screen points of the skeleton: x, y in canvas pixels, depth cue 0 (far)..1 (near), and the
 *  visibility, per landmark. */
export class ScreenPose {
  readonly x = new Float32Array(LANDMARK_COUNT);
  readonly y = new Float32Array(LANDMARK_COUNT);
  readonly near = new Float32Array(LANDMARK_COUNT);
  readonly vis = new Float32Array(LANDMARK_COUNT);
  private primed = false;
  private tPrev = 0;

  /**
   * The one smoothing of the overlay: an exponential average in screen space with a cutoff that
   * rises with speed (8 Hz still, up to 20 Hz on a fast limb), so the skeleton holds still
   * without lagging a punch. Behind this one function, so it can be swapped for a shared One
   * Euro implementation in a single line.
   */
  smooth(frame: PoseFrame, w: number, h: number, mirror: boolean, fit: Fit): void {
    const dt = this.primed ? Math.max(0.001, (frame.t - this.tPrev) / 1000) : 0;
    this.tPrev = frame.t;
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const l = frame.image[i];
      if (!l) continue;
      const nx = place(mirror ? 1 - l.x : l.x, fit.x) * w;
      const ny = place(l.y, fit.y) * h;
      // World z points away from the camera: nearer joints are nearer 1.
      const z = frame.world[i]?.z ?? 0;
      const near = Math.max(0, Math.min(1, 0.5 - z / 0.8));
      // Unknown confidence (missing, NaN) draws nothing, as the analysers read it.
      const vis = visibility(l);
      if (!this.primed || !(dt > 0) || dt > 0.25) {
        this.x[i] = nx;
        this.y[i] = ny;
        this.near[i] = near;
        this.vis[i] = vis;
        continue;
      }
      const speed = Math.hypot(nx - this.x[i], ny - this.y[i]) / dt / Math.max(w, h);
      const cutoff = Math.min(20, 8 + speed * 12);
      const k = 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
      this.x[i] += k * (nx - this.x[i]);
      this.y[i] += k * (ny - this.y[i]);
      this.near[i] += k * (near - this.near[i]);
      this.vis[i] += k * (vis - this.vis[i]);
    }
    this.primed = true;
  }

  reset(): void {
    this.primed = false;
  }
}

export interface SkeletonStyle {
  /** Base line width, px. */
  scale: number;
  massKg: number;
}

/**
 * The skeleton: every connection as a tapered capsule (thicker at the proximal end), coloured
 * by its segment's kinetic energy, wider and brighter when nearer the camera; every joint sized
 * by its confidence with a ring that shows how sure the model is, dashed and faded below SEEN.
 */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  p: ScreenPose,
  out: ArrayLike<number>,
  style: SkeletonStyle,
): void {
  const s = style.scale;
  const heat = HEAT_ROW;
  for (let row = 0; row < SEGMENTS.length; row++) heat[row] = heatIndex(out, row, style.massKg);
  ctx.lineCap = 'round';
  for (let i = 0; i < CONNECTIONS.length; i++) {
    const [a, b] = CONNECTIONS[i];
    const vis = Math.min(p.vis[a], p.vis[b]);
    if (vis < DRAWN) continue;
    const sure = vis >= SEEN;
    const r1 = (2.2 + 2.6 * p.near[a]) * s;
    const r2 = (1.4 + 2.0 * p.near[b]) * s;
    const ang = Math.atan2(p.y[b] - p.y[a], p.x[b] - p.x[a]);
    ctx.globalAlpha = sure ? 0.45 + 0.45 * Math.min(p.near[a], p.near[b]) : 0.22;
    ctx.fillStyle = HEAT[heat[BONE_SEGMENT[i]]];
    ctx.beginPath();
    ctx.arc(p.x[a], p.y[a], r1, ang + Math.PI / 2, ang + (3 * Math.PI) / 2);
    ctx.arc(p.x[b], p.y[b], r2, ang - Math.PI / 2, ang + Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    if (!sure) {
      ctx.setLineDash([3 * s, 3 * s]);
      ctx.strokeStyle = HEAT[heat[BONE_SEGMENT[i]]];
      ctx.lineWidth = 1 * s;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const i of JOINTS_DRAWN) {
    const v = p.vis[i];
    if (v < DRAWN) continue;
    const sure = v >= SEEN;
    const r = (1.5 + 3.5 * v) * s * (0.8 + 0.4 * p.near[i]);
    ctx.globalAlpha = sure ? 0.95 : 0.35;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x[i], p.y[i], r, 0, 2 * Math.PI);
    ctx.fill();
    // The confidence ring: a full circle is certain, a short arc a guess.
    ctx.strokeStyle = sure ? '#d9f63f' : '#f97316';
    ctx.lineWidth = 1.2 * s;
    if (!sure) ctx.setLineDash([2 * s, 2 * s]);
    ctx.beginPath();
    ctx.arc(p.x[i], p.y[i], r + 2.5 * s, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * v);
    ctx.stroke();
    if (!sure) ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
}
