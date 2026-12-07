import { Coach } from '../analysis/coach';
import { TECHNIQUES, type Technique } from '../analysis/techniques';
import { metric as metricById, METRICS, type Metric } from '../biomech/metrics';
import { EMPTY, type Telemetry } from '../biomech/telemetry';
import { pose } from '../demo/synth';
import {
  createTsBiomech, DEFAULT_MASS_KG, OUT, OUT_LEN, PUNCH_MASS_PCT, PUNCH_ON, PUNCH_REFRACTORY_MS,
  type Biomech,
} from '../kernel/biomech';
import { decodeFrame, readTrace } from '../replay/trace';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../vision/types';
import { dist3, liftImage, N3, SEEN, toScene } from './geometry';
import type { EventInput, SkeletonSpec } from './spec';

/**
 * The data of a 3D skeleton: poses in time, each with the kernel's biomechanics, and the events
 * (hits) on it. A clip is fixed and can be scrubbed; a live track appends what a source delivers
 * and keeps a few seconds. Both are a Track, sampled the same way.
 */

/** One pose: scene positions, visibilities, the kernel's output, whether the coach saw boxing. */
export interface Sample {
  t: number;
  pos: Float32Array;
  vis: Float32Array;
  out: Float32Array;
  boxing: number;
}

/** A hit (or block) in the scene: where, which way the fist went, how hard (N, estimate). */
export interface Hit {
  t: number;
  kind: 'hit' | 'block';
  joint: number;
  point: [number, number, number];
  dir: [number, number, number];
  force: number;
}

/** Frames per second the synthetic athlete is sampled at for a technique: smooth slow motion. */
export const TECHNIQUE_FPS = 60;
/** Time shown before and after a technique's window (ms): the guard it starts from and returns to. */
export const LEAD_MS = 250;
export const TAIL_MS = 350;
/** A live track keeps this much (ms). */
export const LIVE_MS = 3000;
/** A clip is cut at this many frames (two minutes at 30 fps). */
export const MAX_FRAMES = 3600;
/** A stroke counts as a hit from this share of the arm's length, risen by at least HIT_RISE. */
export const HIT_REACH = 0.6;
export const HIT_RISE = 0.15;
/** The shortest stroke path (m) a force is computed over. */
export const MIN_PATH = 0.05;

const TEL: readonly Telemetry[] = [EMPTY, { ...EMPTY, boxing: 1 }];

export class Track {
  readonly samples: Sample[] = [];
  lifted = false;
  events: Hit[] = [];
  /** Joints lit as the active chain. */
  highlight: number[] = [];
  readonly name: string;
  private readonly bio: Biomech;
  private readonly coach = new Coach();
  /** The live track's capacity (ms); Infinity for a clip. */
  private readonly keep: number;
  /** Boxing as the data says (a technique, a trace label): wins over the coach. */
  boxingHint: boolean | null = null;

  constructor(opts: { name?: string; live?: boolean; massKg?: number; bio?: Biomech } = {}) {
    this.name = opts.name ?? '';
    this.keep = opts.live ? LIVE_MS : Infinity;
    this.bio = opts.bio ?? createTsBiomech(opts.massKg ?? DEFAULT_MASS_KG);
  }

  get start(): number {
    return this.samples[0]?.t ?? 0;
  }

  get end(): number {
    return this.samples[this.samples.length - 1]?.t ?? 0;
  }

  get duration(): number {
    return this.end - this.start;
  }

  /** Appends a frame (null: nobody seen, nothing kept). Time running backwards (a new source,
   *  a loop) starts the track over. */
  push(frame: PoseFrame | null, t: number = frame?.t ?? 0): Sample | null {
    if (this.samples.length && t < this.end) this.clear();
    this.coach.update(frame, t);
    if (!frame) return null;
    const world = frame.world?.length ? frame.world : null;
    if (!world) this.lifted = true;
    const f: PoseFrame = world ? frame : { ...frame, world: liftImage(frame.image) };
    const old = this.samples.length && this.samples[0].t < t - this.keep ? this.samples.shift()
      : null;
    const s: Sample = old ?? { t, pos: new Float32Array(N3), vis: new Float32Array(LANDMARK_COUNT),
      out: new Float32Array(OUT_LEN), boxing: 0 };
    s.t = t;
    toScene(f.world, s.pos, s.vis);
    s.out.set(this.bio.step(f));
    const seen = (this.coach.exercise ?? this.coach.detectedExercise) === 'shadowbox';
    s.boxing = (this.boxingHint ?? seen) ? 1 : 0;
    this.samples.push(s);
    return s;
  }

  clear(): void {
    this.samples.length = 0;
    this.bio.reset();
  }

  /** The index of the last sample at or before t (0 before the first). */
  index(t: number): number {
    const s = this.samples;
    let lo = 0;
    let hi = s.length - 1;
    if (hi < 0 || t <= s[0].t) return 0;
    if (t >= s[hi].t) return hi;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (s[m].t <= t) lo = m;
      else hi = m;
    }
    return lo;
  }

  /** The pose at time t, interpolated between the two samples around it, into pos and vis;
   *  returns the earlier sample (its kernel output is the one shown), null when empty. */
  sample(t: number, pos: Float32Array, vis: Float32Array): Sample | null {
    const s = this.samples;
    if (!s.length) return null;
    const i = this.index(t);
    const a = s[i];
    const b = s[Math.min(i + 1, s.length - 1)];
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    for (let j = 0; j < N3; j++) pos[j] = a.pos[j] + (b.pos[j] - a.pos[j]) * k;
    for (let j = 0; j < LANDMARK_COUNT; j++) vis[j] = Math.min(a.vis[j], b.vis[j]);
    return a;
  }

  /** A metric's value at a sample, as the panels read it. */
  value(m: Metric, s: Sample, side = 0): number | null {
    const v = m.value(s.out, side, TEL[s.boxing]);
    return v === null || !Number.isFinite(v) ? null : v;
  }

  /** The hits shown at t: those within `window` ms after their moment, with their age 0..1. */
  activeHits(t: number, window: number): Array<{ hit: Hit; age: number }> {
    return this.events.filter((e) => t >= e.t && t < e.t + window)
      .map((hit) => ({ hit, age: (t - hit.t) / window }));
  }
}

/** Joint speed (m/s) between two samples. */
export function jointSpeed(a: Sample, b: Sample, j: number): number {
  const dt = (b.t - a.t) / 1000;
  if (dt <= 0) return 0;
  return Math.hypot(b.pos[j * 3] - a.pos[j * 3], b.pos[j * 3 + 1] - a.pos[j * 3 + 1],
    b.pos[j * 3 + 2] - a.pos[j * 3 + 2]) / dt;
}

const ARMS = [
  { wrist: LM.lWrist, elbow: LM.lElbow, shoulder: LM.lShoulder, hip: LM.lHip },
  { wrist: LM.rWrist, elbow: LM.rElbow, shoulder: LM.rShoulder, hip: LM.rHip },
] as const;

/**
 * Hits read from the motion alone: on each arm, the moment the wrist is furthest from its
 * shoulder (at least HIT_REACH of the arm's length, risen by HIT_RISE from where the stroke
 * began) after the wrist moved faster than the kernel's PUNCH_ON. The force is the kernel's
 * estimate of the mean arm force, 2·Eₚ/s, with Eₚ = ½·m·PUNCH_MASS_PCT·v² and s the wrist's
 * path in the stroke; one arm rests PUNCH_REFRACTORY_MS between hits.
 */
export function detectHits(samples: readonly Sample[], massKg = DEFAULT_MASS_KG,
  kind: Hit['kind'] = 'hit'): Hit[] {
  const hits: Hit[] = [];
  for (const arm of ARMS) {
    const reach = samples.map((s) => {
      const len = dist3(s.pos, arm.shoulder, arm.elbow) + dist3(s.pos, arm.elbow, arm.wrist);
      const seen = s.vis[arm.wrist] >= SEEN && s.vis[arm.elbow] >= SEEN
        && s.vis[arm.shoulder] >= SEEN;
      return seen && len > 0 ? dist3(s.pos, arm.shoulder, arm.wrist) / len : Number.NaN;
    });
    let start = 0;
    let last = -Infinity;
    for (let k = 1; k < samples.length - 1; k++) {
      if (!(reach[k] >= reach[k - 1])) {
        if (reach[k] < reach[start] || !Number.isFinite(reach[start])) start = k;
        continue;
      }
      if (!(reach[k] > reach[k + 1]) || reach[k] < HIT_REACH
        || reach[k] - reach[start] < HIT_RISE) continue;
      let peak = 0;
      let path = 0;
      for (let i = start + 1; i <= k; i++) {
        peak = Math.max(peak, jointSpeed(samples[i - 1], samples[i], arm.wrist));
        path += dist3Between(samples[i - 1], samples[i], arm.wrist);
      }
      const t = samples[k].t;
      if (peak >= PUNCH_ON && t - last >= PUNCH_REFRACTORY_MS) {
        const energy = 0.5 * massKg * (PUNCH_MASS_PCT / 100) * peak * peak;
        hits.push({ t, kind, joint: arm.wrist, point: at(samples[k], arm.wrist),
          dir: direction(samples[start], samples[k], arm.wrist),
          force: (2 * energy) / Math.max(MIN_PATH, path) });
        last = t;
      }
      start = k;
    }
  }
  return hits.sort((a, b) => a.t - b.t);
}

const dist3Between = (a: Sample, b: Sample, j: number) => Math.hypot(
  b.pos[j * 3] - a.pos[j * 3], b.pos[j * 3 + 1] - a.pos[j * 3 + 1],
  b.pos[j * 3 + 2] - a.pos[j * 3 + 2]);
const at = (s: Sample, j: number): [number, number, number] =>
  [s.pos[j * 3], s.pos[j * 3 + 1], s.pos[j * 3 + 2]];

/** The unit direction of joint j from sample a to sample b; straight ahead (+z, at the camera)
 *  when it did not move. */
export function direction(a: Sample, b: Sample, j: number): [number, number, number] {
  const d = [0, 1, 2].map((k) => b.pos[j * 3 + k] - a.pos[j * 3 + k]);
  const n = Math.hypot(d[0], d[1], d[2]);
  return n > 1e-6 ? [d[0] / n, d[1] / n, d[2] / n] : [0, 0, 1];
}

/** Events given as data, placed in the scene: a missing point is the joint's position at t (the
 *  nearer wrist when no joint is named), a missing force is 0. Points are world metres. */
export function eventsFrom(input: readonly EventInput[], track: Track): Hit[] {
  return input.flatMap((e) => {
    const i = track.index(e.t);
    const s = track.samples[i];
    if (!s) return [];
    const before = track.samples[Math.max(0, i - 3)];
    const joint = e.joint ?? (s.pos[LM.lWrist * 3 + 2] >= s.pos[LM.rWrist * 3 + 2] ? LM.lWrist
      : LM.rWrist);
    const point: [number, number, number] = e.point ? [e.point[0], -e.point[1], -e.point[2]]
      : at(s, joint);
    return [{ t: e.t, kind: e.kind ?? 'hit', joint, point, dir: direction(before, s, joint),
      force: e.force ?? 0 }];
  }).sort((a, b) => a.t - b.t);
}

/** The active chain of a motion's hits: hip, shoulder, elbow and wrist of every arm that hit
 *  (or that the motion names, `wrists`); for a movement of neither (a slip, a duck), the head and
 *  shoulders that carry it. */
export function chainOf(events: readonly Hit[], wrists: readonly number[] = []): number[] {
  const arms = ARMS.filter((a) => events.some((e) => e.joint === a.wrist)
    || wrists.includes(a.wrist));
  if (!arms.length) return [LM.nose, LM.lShoulder, LM.rShoulder];
  return arms.flatMap((a) => [a.hip, a.shoulder, a.elbow, a.wrist]);
}

export const techniqueById = (id: string): Technique | undefined =>
  TECHNIQUES.find((t) => t.id === id);

/** A technique's frames: its drill window from the synthetic athlete, with the guard before
 *  and after, at TECHNIQUE_FPS, in the clip's own time from 0. */
export function techniqueFrames(tech: Technique, offset = 0): PoseFrame[] {
  const { motion, from, to } = tech.figure;
  const a = Math.max(0, from - LEAD_MS);
  const b = to + TAIL_MS;
  const out: PoseFrame[] = [];
  for (let t = a; t <= b; t += 1000 / TECHNIQUE_FPS) {
    const f = pose(motion, t, t);
    if (f) out.push({ ...f, t: offset + t - a });
  }
  return out;
}

/** Where in its clip a technique's own move is (ms) and the wrist it strikes with, if one. */
export function windowOf(tech: Technique, offset = 0): { from: number; to: number;
  joint: number | null } {
  const { from, to, hand } = tech.figure;
  const a = Math.max(0, from - LEAD_MS);
  return { from: offset + from - a, to: offset + to - a + HIT_SLACK_MS,
    joint: hand === 'left' ? LM.lWrist : hand === 'right' ? LM.rWrist : null };
}
/** A hit may land this long after a technique's window closes (ms). */
export const HIT_SLACK_MS = 60;

/** World landmarks given as rows of numbers, as a frame. */
export function frameOf(t: number, joints: readonly number[][]): PoseFrame {
  const world: Landmark[] = Array.from({ length: LANDMARK_COUNT }, (_, i) => {
    const j = joints[i];
    return j ? { x: j[0], y: j[1], z: j[2], visibility: j[3] ?? 1 }
      : { x: 0, y: 0, z: 0, visibility: 0 };
  });
  return { t, world, image: world.map((l) => ({ ...l, x: 0.5 + l.x * 0.45, y: 0.5 + l.y * 0.45 })) };
}

/** Reads a trace given as a URL (fetched) or as the parsed object. */
async function traceFrames(trace: string | object,
  fetchJson: (url: string) => Promise<unknown>): Promise<PoseFrame[]> {
  const t = readTrace(typeof trace === 'string' ? await fetchJson(trace) : trace);
  return t.frames.map(decodeFrame).filter((f): f is PoseFrame => f !== null);
}

/** Reads a trace from this site only: a GET of a recording, nothing of the person leaves. */
const defaultFetch = async (url: string): Promise<unknown> => {
  const u = new URL(url, location.href);
  if (u.origin !== location.origin) throw new Error(`${url}: a trace is read from this site only`);
  // network: a landmark recording on this site that the embed names (docs/embedding.md)
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};

/**
 * The clip a spec asks for, in this order: frames given as data, a trace, a sequence of
 * techniques, one technique; with none of them, the jab. Events given as data win over the hits
 * read from the motion; the highlight is the spec's, or the chain of the hits.
 */
export async function clipOf(spec: SkeletonSpec, opts: {
  fetchJson?: (url: string) => Promise<unknown>; massKg?: number } = {}): Promise<Track> {
  const massKg = opts.massKg ?? DEFAULT_MASS_KG;
  let frames: PoseFrame[];
  let name: string;
  let techs: Technique[] = [];
  const windows: Array<{ from: number; to: number; joint: number | null }> = [];
  if (spec.frames?.length) {
    frames = spec.frames.map((f) => frameOf(f.t, f.joints));
    name = 'data';
  } else if (spec.trace) {
    frames = await traceFrames(spec.trace, opts.fetchJson ?? defaultFetch);
    name = 'trace';
  } else {
    const ids = spec.sequence?.length ? spec.sequence : [spec.technique ?? 'jab'];
    techs = ids.map((id) => techniqueById(id)).filter((t): t is Technique => !!t);
    frames = [];
    for (const t of techs) {
      const start = frames.length ? frames[frames.length - 1].t + 1000 / TECHNIQUE_FPS : 0;
      frames.push(...techniqueFrames(t, start));
      windows.push(windowOf(t, start));
    }
    name = ids.join(',');
  }
  const track = new Track({ name, massKg });
  // A drill of punches, combinations or defences is boxing whatever the coach makes of a second.
  if (techs.length) track.boxingHint = techs.some((t) => t.group !== 'stance');
  for (const f of frames.slice(0, MAX_FRAMES)) track.push(f, f.t);
  const defence = techs.length > 0 && techs.every((t) => t.group === 'defence');
  // A drill's window shows the neighbouring moves too: a technique's hits are those of its own
  // window and hand.
  track.events = spec.events ? eventsFrom(spec.events, track)
    : detectHits(track.samples, massKg, defence ? 'block' : 'hit').filter((e) => !windows.length
      || windows.some((w) => e.t >= w.from && e.t <= w.to && (w.joint ?? e.joint) === e.joint));
  const h = spec.style?.highlight;
  track.highlight = Array.isArray(h) ? h : h === 'none' ? []
    : chainOf(track.events, windows.flatMap((w) => (w.joint === null ? [] : [w.joint])));
  return track;
}

/** Full scale of joint speed for colouring (m/s): the metric table's peak meter. */
export const SPEED_FULL = metricById('peakSpeed').max ?? 12;

/**
 * Values 0..1 (NaN: not coloured) per joint for `colorBy` at sample index i: 'speed' colours
 * every joint by its speed over SPEED_FULL; a metric id colours that metric's joints by its value
 * over its full scale (its `max`, else the largest magnitude in the track).
 */
export function colourValues(track: Track, i: number, colorBy: string | undefined,
  out: Float32Array): Float32Array {
  out.fill(Number.NaN);
  const s = track.samples[i];
  if (!s || !colorBy || colorBy === 'none') return out;
  if (colorBy === 'speed') {
    const p = track.samples[Math.max(0, i - 1)];
    for (let j = 0; j < LANDMARK_COUNT; j++) {
      if (s.vis[j] >= SEEN) out[j] = Math.min(1, jointSpeed(p, s, j) / SPEED_FULL);
    }
    return out;
  }
  const m = METRICS.find((x) => x.id === colorBy);
  if (!m) return out;
  const full = m.max ?? scaleOf(track, m);
  for (let side = 0; side < (m.sided ? 2 : 1); side++) {
    const v = track.value(m, s, side);
    const joints = m.sided ? [m.joints[side]] : m.joints;
    if (v === null || full <= 0) continue;
    for (const j of joints) out[j] = Math.min(1, Math.abs(v) / full);
  }
  return out;
}

const scales = new WeakMap<Track, Map<string, { n: number; end: number; top: number }>>();
/** The largest magnitude of a metric over a track, cached until the track changes. */
export function scaleOf(track: Track, m: Metric): number {
  let byId = scales.get(track);
  if (!byId) scales.set(track, (byId = new Map()));
  const c = byId.get(m.id);
  if (c && c.n === track.samples.length && c.end === track.end) return c.top;
  let top = 0;
  for (const s of track.samples) {
    for (let side = 0; side < (m.sided ? 2 : 1); side++) {
      top = Math.max(top, Math.abs(track.value(m, s, side) ?? 0));
    }
  }
  byId.set(m.id, { n: track.samples.length, end: track.end, top });
  return top;
}

/** The kernel output block a joint's velocity sits in (m/s, MediaPipe world axes). */
export const velocityOf = (out: ArrayLike<number>, j: number): [number, number, number] =>
  [out[OUT.VEL + j * 3], -out[OUT.VEL + j * 3 + 1], -out[OUT.VEL + j * 3 + 2]];
