import { LANDMARK_COUNT, LM, type Landmark } from '../vision/types';

/**
 * The maths of the 3D skeleton, free of three.js so the unit suite runs every line: the scene's
 * frame, interpolation, joint-angle arcs, the floor, the base of support, headings.
 *
 * The scene's frame: metres, x right as the camera sees it, y up, the camera on +z. MediaPipe's
 * world landmarks are x right, y down, z away from the camera, centred on the hips, so a landmark
 * maps to (x, -y, -z). Mirroring (the selfie view) is the stage's scale.x = -1, never the data.
 */

/** xyz per landmark. */
export const N3 = LANDMARK_COUNT * 3;

/** A joint counts as seen from this visibility on (the kernel's SEEN). */
export const SEEN = 0.5;

/** A typical shoulder width (m): the scale of a picture lifted to 3D when no world pose exists. */
export const SHOULDER_M = 0.38;

/** Writes world landmarks into scene positions and visibilities. */
export function toScene(world: readonly Landmark[], pos: Float32Array, vis: Float32Array): void {
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const l = world[i];
    pos[i * 3] = l?.x ?? 0;
    pos[i * 3 + 1] = -(l?.y ?? 0);
    pos[i * 3 + 2] = -(l?.z ?? 0);
    vis[i] = l ? l.visibility ?? 1 : 0;
  }
}

/**
 * Lifts normalised picture landmarks to metres when a source gives no world pose: centred on the
 * hips (the shoulders when the hips are not seen), scaled so the shoulders are SHOULDER_M apart,
 * depth from the model's relative z. A guess, and the view says so.
 */
export function liftImage(image: readonly Landmark[], aspect = 4 / 3): Landmark[] {
  const at = (i: number) => image[i] ?? { x: 0.5, y: 0.5, z: 0, visibility: 0 };
  const seen = (i: number) => (at(i).visibility ?? 1) >= SEEN;
  const [a, b] = seen(LM.lHip) && seen(LM.rHip) ? [LM.lHip, LM.rHip] : [LM.lShoulder, LM.rShoulder];
  const cx = (at(a).x + at(b).x) / 2;
  const cy = (at(a).y + at(b).y) / 2;
  const ls = at(LM.lShoulder);
  const rs = at(LM.rShoulder);
  const w = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
  const k = w > 0.02 ? SHOULDER_M / w : 1.7;
  return Array.from({ length: LANDMARK_COUNT }, (_, i) => {
    const l = at(i);
    return { x: (l.x - cx) * aspect * k, y: (l.y - cy) * k, z: l.z * aspect * k,
      visibility: l.visibility };
  });
}

/** out = a + (b - a) * k, element by element. */
export function lerpInto(a: ArrayLike<number>, b: ArrayLike<number>, k: number,
  out: Float32Array): Float32Array {
  for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}

export const dist3 = (p: ArrayLike<number>, i: number, j: number): number =>
  Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]);

/** The angle at vertex v between a and c (degrees), from scene positions. */
export function angleAt(p: ArrayLike<number>, a: number, v: number, c: number): number {
  const ux = p[a * 3] - p[v * 3];
  const uy = p[a * 3 + 1] - p[v * 3 + 1];
  const uz = p[a * 3 + 2] - p[v * 3 + 2];
  const wx = p[c * 3] - p[v * 3];
  const wy = p[c * 3 + 1] - p[v * 3 + 1];
  const wz = p[c * 3 + 2] - p[v * 3 + 2];
  const nu = Math.hypot(ux, uy, uz);
  const nw = Math.hypot(wx, wy, wz);
  if (nu === 0 || nw === 0) return 0;
  const cos = Math.min(1, Math.max(-1, (ux * wx + uy * wy + uz * wz) / (nu * nw)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * `n` points (xyz) of the arc of radius r at vertex v from the direction of a to that of c: the
 * joint angle drawn where it is. Returns false (and writes nothing) for a degenerate joint.
 */
export function arcInto(p: ArrayLike<number>, a: number, v: number, c: number, r: number,
  out: Float32Array, n = out.length / 3): boolean {
  const u = [p[a * 3] - p[v * 3], p[a * 3 + 1] - p[v * 3 + 1], p[a * 3 + 2] - p[v * 3 + 2]];
  const w = [p[c * 3] - p[v * 3], p[c * 3 + 1] - p[v * 3 + 1], p[c * 3 + 2] - p[v * 3 + 2]];
  const nu = Math.hypot(u[0], u[1], u[2]);
  const nw = Math.hypot(w[0], w[1], w[2]);
  if (nu < 1e-6 || nw < 1e-6) return false;
  for (let k = 0; k < 3; k++) {
    u[k] /= nu;
    w[k] /= nw;
  }
  const th = Math.acos(Math.min(1, Math.max(-1, u[0] * w[0] + u[1] * w[1] + u[2] * w[2])));
  const s = Math.sin(th);
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : i / (n - 1);
    // Spherical interpolation; a straight or folded joint (sin θ = 0) draws the first direction.
    const ka = s < 1e-6 ? 1 : Math.sin((1 - f) * th) / s;
    const kc = s < 1e-6 ? 0 : Math.sin(f * th) / s;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = p[v * 3 + k] + r * (ka * u[k] + kc * w[k]);
  }
  return true;
}

/** Height of the floor: just below the lowest seen joint (feet standing, hands and feet in a
 *  plank). NaN when nothing is seen. */
export const FLOOR_PAD = 0.06;
export function floorOf(pos: ArrayLike<number>, vis: ArrayLike<number>): number {
  let y = Infinity;
  for (let i = 0; i < LANDMARK_COUNT; i++) if (vis[i] >= SEEN) y = Math.min(y, pos[i * 3 + 1]);
  return Number.isFinite(y) ? y - FLOOR_PAD : Number.NaN;
}

/** The joints that can stand on the floor and the radius of the print each leaves (m). */
export const CONTACTS: ReadonlyArray<readonly [number, number]> = [
  [LM.lAnkle, 0.09], [LM.rAnkle, 0.09], [29, 0.04], [30, 0.04], [31, 0.04], [32, 0.04],
  [LM.lWrist, 0.05], [LM.rWrist, 0.05],
];
/** A joint this close above the floor (m) touches it. */
export const CONTACT_BAND = 0.14;

/** Points (x, z) of the prints of every joint touching the floor: six around each. */
export function contactPoints(pos: ArrayLike<number>, vis: ArrayLike<number>,
  floor: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  if (!Number.isFinite(floor)) return out;
  for (const [j, r] of CONTACTS) {
    if (vis[j] < SEEN || pos[j * 3 + 1] - floor > CONTACT_BAND) continue;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      out.push([pos[j * 3] + r * Math.cos(a), pos[j * 3 + 2] + r * Math.sin(a)]);
    }
  }
  return out;
}

const cross = (o: number[], a: number[], b: number[]) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** The convex hull of 2D points, counter-clockwise (Andrew's monotone chain). */
export function convexHull(points: ReadonlyArray<readonly [number, number]>):
  Array<[number, number]> {
  const ps = [...points].map((p) => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (ps.length < 3) return ps as Array<[number, number]>;
  const half = (list: number[][]) => {
    const h: number[][] = [];
    for (const p of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(ps), ...half([...ps].reverse())] as Array<[number, number]>;
}

/**
 * Signed distance (m) from a point to a convex counter-clockwise polygon's edge: positive inside
 * (the margin of balance), negative outside. -Infinity for a polygon of fewer than 3 points.
 */
export function margin(pt: readonly [number, number],
  poly: ReadonlyArray<readonly [number, number]>): number {
  if (poly.length < 3) return -Infinity;
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    if (ex * (pt[1] - a[1]) - ez * (pt[0] - a[0]) < 0) inside = false;
    const len2 = ex * ex + ez * ez;
    const k = len2 > 0 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * ex + (pt[1] - a[1]) * ez)
      / len2)) : 0;
    best = Math.min(best, Math.hypot(pt[0] - a[0] - k * ex, pt[1] - a[1] - k * ez));
  }
  return inside ? best : -best;
}

/** Heading (degrees) of the line from joint i to joint j in the floor plane. */
export function heading(p: ArrayLike<number>, i: number, j: number): number {
  return (Math.atan2(p[j * 3 + 2] - p[i * 3 + 2], p[j * 3] - p[i * 3]) * 180) / Math.PI;
}

/** An angle wrapped into (-180, 180]. */
export function wrap180(a: number): number {
  const w = ((a + 180) % 360 + 360) % 360 - 180;
  return w === -180 ? 180 : w;
}

/** Midpoint of joints i and j into out[o..o+2]. */
export function midInto(p: ArrayLike<number>, i: number, j: number, out: Float32Array | number[],
  o = 0): void {
  for (let k = 0; k < 3; k++) out[o + k] = (p[i * 3 + k] + p[j * 3 + k]) / 2;
}
