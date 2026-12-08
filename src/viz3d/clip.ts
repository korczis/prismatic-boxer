import { Coach } from '../analysis/coach';
import { TECHNIQUES, type Technique } from '../analysis/techniques';
import { metric as metricById, METRICS, type Metric } from '../biomech/metrics';
import { EMPTY, type Telemetry } from '../biomech/telemetry';
import { DRILLS, pose, travelAt } from '../demo/synth';
import {
  at as scalar, createTsBiomech, DEFAULT_MASS_KG, OUT, OUT_LEN, S, type Biomech,
} from '../kernel/biomech';
import { decodeFrame, readTrace, type TraceLabel } from '../replay/trace';
import type { FigureSpec } from '../ui/figure';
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
/** The kernel counts a punch as the hand stops or turns back; the hit is where the wrist was
 *  furthest from its shoulder in the HIT_BACK_MS before, flying the way it went for HIT_DIR_MS. */
export const HIT_BACK_MS = 150;
export const HIT_DIR_MS = 80;

const TEL: readonly Telemetry[] = [EMPTY, { ...EMPTY, boxing: 1 }];

export class Track {
  readonly samples: Sample[] = [];
  lifted = false;
  /** Frames a recording had beyond MAX_FRAMES, not kept. */
  dropped = 0;
  /** The hits: one for each punch the kernel counted while boxing, unless the data gave its own. */
  events: Hit[] = [];
  /** Joints lit as the active chain. */
  highlight: number[] = [];
  /** The part of the clip a figure's slider spans (ms): the move itself, without the guard
   *  before and after. */
  window: { from: number; to: number } | null = null;
  readonly name: string;
  /** The body mass (kg) every estimate is computed for. */
  readonly massKg: number;
  /** The poses are the synthetic athlete's, not a person's. */
  synthetic: boolean;
  private readonly bio: Biomech;
  private readonly coach = new Coach();
  /** The live track's capacity (ms); Infinity for a clip. */
  private readonly keep: number;
  /** Boxing as the data says (a technique, a trace label): wins over the coach. */
  boxingHint: boolean | null = null;
  /** The kernel's punch counts so far, left and right. */
  private readonly punches = [0, 0];

  constructor(opts: { name?: string; live?: boolean; massKg?: number; bio?: Biomech;
    synthetic?: boolean } = {}) {
    this.name = opts.name ?? '';
    this.massKg = opts.massKg ?? DEFAULT_MASS_KG;
    this.synthetic = opts.synthetic ?? false;
    this.keep = opts.live ? LIVE_MS : Infinity;
    this.bio = opts.bio ?? createTsBiomech(this.massKg);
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
   *  a loop) starts the track over. `raw` is the pose before the source's filter: as in the
   *  training view, the coach reads the punches from it and everything else from `frame`. */
  push(frame: PoseFrame | null, t: number = frame?.t ?? 0,
    raw: PoseFrame | null = frame): Sample | null {
    if (this.samples.length && t < this.end) this.clear();
    this.coach.update(frame, t, raw);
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
    for (const side of [0, 1]) {
      const n = s.out[scalar(S.PUNCH_COUNT_L) + side];
      if (n > this.punches[side] && s.boxing) this.events.push(hitOf(this.samples, side));
      this.punches[side] = n;
    }
    if (Number.isFinite(this.keep)) {
      while (this.events.length && this.events[0].t < t - this.keep) this.events.shift();
    }
    return s;
  }

  clear(): void {
    this.samples.length = 0;
    this.events.length = 0;
    this.punches.fill(0);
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

const LEGS = [[LM.lHip, LM.lKnee, LM.lAnkle], [LM.rHip, LM.rKnee, LM.rAnkle]] as const;

/** The hit of the punch the kernel counted at the newest sample: its arm force (the metric
 *  table's punchForce), at the furthest reach of the stroke that just ended. */
function hitOf(samples: readonly Sample[], side: number): Hit {
  const { wrist, shoulder } = ARMS[side];
  const last = samples.length - 1;
  let k = last;
  for (let i = last; i >= 0 && samples[last].t - samples[i].t <= HIT_BACK_MS; i--) {
    if (dist3(samples[i].pos, shoulder, wrist) > dist3(samples[k].pos, shoulder, wrist)) k = i;
  }
  let from = k;
  while (from > 0 && samples[k].t - samples[from].t < HIT_DIR_MS) from--;
  return { t: samples[k].t, kind: 'hit', joint: wrist, point: at(samples[k], wrist),
    dir: direction(samples[from], samples[k], wrist),
    force: samples[last].out[scalar(S.PUNCH_FORCE_L) + side] };
}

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
 *  (or that the motion names in `tips`), hip, knee and ankle of every foot it names; for a
 *  movement of neither (a slip, a duck), the head and shoulders that carry it. */
export function chainOf(events: readonly Hit[], tips: readonly number[] = []): number[] {
  const arms = ARMS.filter((a) => events.some((e) => e.joint === a.wrist)
    || tips.includes(a.wrist)).map((a) => [a.hip, a.shoulder, a.elbow, a.wrist]);
  const legs = LEGS.filter((l) => tips.includes(l[2]));
  if (!arms.length && !legs.length) return [LM.nose, LM.lShoulder, LM.rShoulder];
  return [...new Set([...arms, ...legs].flat())];
}

export const techniqueById = (id: string): Technique | undefined =>
  TECHNIQUES.find((t) => t.id === id);

/**
 * The synthetic athlete doing a figure's window, with `lead` and `tail` ms around it, at
 * TECHNIQUE_FPS, from `offset`. World landmarks are centred on the hips, so a step would slide
 * under a body that stays and a squat would lift the floor: the drill's travel is added, measured
 * from the middle of the move, which keeps the body in the picture, and the lowest point of the
 * body keeps the height it starts at.
 */
export function figureClip({ motion, from, to }: Pick<FigureSpec, 'motion' | 'from' | 'to'>,
  lead = 0, tail = 0, offset = 0): PoseFrame[] {
  const a = Math.max(0, from - lead);
  const mid = travelAt(motion, (from + to) / 2);
  const out: PoseFrame[] = [];
  let floor = Number.NaN;
  for (let t = a; t <= to + tail; t += 1000 / TECHNIQUE_FPS) {
    const f = pose(motion, t, t);
    if (!f) continue; // untested: every motion a figure shows has a pose at every time
    const go = travelAt(motion, t);
    const low = Math.max(...f.world.map((l) => l.y));
    if (Number.isNaN(floor)) floor = low;
    out.push({ ...f, t: offset + t - a, world: f.world.map((l) => ({ ...l,
      x: l.x + go.x - mid.x, y: l.y + floor - low, z: l.z + go.z - mid.z })) });
  }
  return out;
}

/** A technique's frames: its drill window with the guard before and after. */
export const techniqueFrames = (tech: Technique, offset = 0): PoseFrame[] =>
  figureClip(tech.figure, LEAD_MS, TAIL_MS, offset);

/** A figure of no technique (an exercise, a fault) as a clip: its window, boxing or not. */
export function motionTrack(figure: FigureSpec, massKg?: number): Track {
  const track = new Track({ name: figure.motion, massKg, synthetic: true });
  track.boxingHint = figure.motion in DRILLS || figure.motion.startsWith('shadowbox');
  for (const f of figureClip(figure)) track.push(f, f.t);
  track.window = { from: 0, to: figure.to - figure.from };
  // Only a punch has a chain to light; an exercise works the whole body.
  track.highlight = track.events.length ? chainOf(track.events) : [];
  return track;
}

/** Where in its clip a technique's own move is (ms), the wrist it strikes with and the ankle it
 *  moves, if any. */
export function windowOf(tech: Technique, offset = 0): { from: number; to: number;
  joint: number | null; foot: number | null } {
  const { from, to, hand, foot } = tech.figure;
  const a = Math.max(0, from - LEAD_MS);
  return { from: offset + from - a, to: offset + to - a + HIT_SLACK_MS,
    joint: hand === 'left' ? LM.lWrist : hand === 'right' ? LM.rWrist : null,
    foot: foot === 'left' ? LM.lAnkle : foot === 'right' ? LM.rAnkle : null };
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

/** Whether a labelled recording was boxing at t; null when nobody labelled it. */
const labelled = (labels: readonly TraceLabel[], t: number): boolean | null => (labels.length
  ? labels.some((l) => l.exercise === 'shadowbox' && t >= l.from && t < l.to) : null);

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
 * the kernel counted; the highlight is the spec's, or the chain of the hits.
 */
export async function clipOf(spec: SkeletonSpec, opts: {
  fetchJson?: (url: string) => Promise<unknown>; massKg?: number } = {}): Promise<Track> {
  let frames: PoseFrame[];
  let name: string;
  let techs: Technique[] = [];
  let labels: readonly TraceLabel[] = [];
  const windows: Array<ReturnType<typeof windowOf> & { single: boolean }> = [];
  if (spec.frames?.length) {
    frames = spec.frames.map((f) => frameOf(f.t, f.joints));
    name = 'data';
  } else if (spec.trace) {
    const trace = readTrace(typeof spec.trace === 'string'
      ? await (opts.fetchJson ?? defaultFetch)(spec.trace) : spec.trace);
    frames = trace.frames.map(decodeFrame).filter((f): f is PoseFrame => f !== null);
    labels = trace.labels ?? [];
    name = 'trace';
  } else {
    const ids = spec.sequence?.length ? spec.sequence : [spec.technique ?? 'jab'];
    techs = ids.map((id) => techniqueById(id)).filter((t): t is Technique => !!t);
    frames = [];
    for (const t of techs) {
      const start = frames.length ? frames[frames.length - 1].t + 1000 / TECHNIQUE_FPS : 0;
      frames.push(...techniqueFrames(t, start));
      windows.push({ ...windowOf(t, start), single: t.group === 'punch' });
    }
    name = ids.join(',');
  }
  const track = new Track({ name, massKg: opts.massKg, synthetic: techs.length > 0 });
  // A drill of punches, combinations or defences is boxing whatever the coach makes of a second.
  const drill = techs.length ? techs.some((t) => t.group !== 'stance') : null;
  for (const f of frames.slice(0, MAX_FRAMES)) {
    track.boxingHint = drill ?? labelled(labels, f.t);
    track.push(f, f.t);
  }
  track.dropped = Math.max(0, frames.length - MAX_FRAMES);
  if (windows.length === 1) {
    track.window = { from: windows[0].from, to: windows[0].to - HIT_SLACK_MS };
  }
  if (spec.events) track.events = eventsFrom(spec.events, track);
  else if (windows.length) {
    // A drill's window shows the neighbouring moves too: a technique's hits are those of its own
    // window and hand. A single punch lands once: the kernel counts a body punch's way back as
    // another, and the table knows there is none.
    track.events = windows.flatMap((w) => track.events.filter((e) => e.t >= w.from && e.t <= w.to
      && (w.joint ?? e.joint) === e.joint).slice(0, w.single ? 1 : undefined));
  }
  const h = spec.style?.highlight;
  track.highlight = Array.isArray(h) ? h : h === 'none' ? []
    : chainOf(track.events, windows.flatMap((w) => [w.joint, w.foot])
      .filter((j): j is number => j !== null));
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
