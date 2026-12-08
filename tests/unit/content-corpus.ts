import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import {
  DEMO, DRILLS, pose, PROGRAMMES, programmeAt, programmeLength, type Drill, type Motion,
} from '../../src/demo/synth';
import { noisy } from '../../src/replay/lens';
import { decodeFrame, readTrace } from '../../src/replay/trace';
import type { PoseFrame } from '../../src/vision/types';
import { frames, upperBody } from './helpers';
import { jitter } from './kernel-helpers';

/** A synthetic programme at `fps`, as the camera would deliver it. */
const programme = (name: string, fps = 30) => {
  const p = PROGRAMMES[name];
  const out: Array<PoseFrame | null> = [];
  for (let t = 0; t < programmeLength(p); t += 1000 / fps) out.push(programmeAt(p, t));
  return out;
};

/** Every frame changed by `change`, on a copy. */
const edit = (fs: Array<PoseFrame | null>, change: (g: PoseFrame) => void) => fs.map((f) => {
  if (!f) return f;
  const g = structuredClone(f);
  change(g);
  return g;
});

/** The jittered demo programme the kernel's filter tests use. */
const jitterDemo = () => Array.from({ length: Math.ceil(programmeLength(DEMO) / (1000 / 30)) },
  (_, i) => jitter(programmeAt(DEMO, (i * 1000) / 30)!, (i * 1000) / 30));

/**
 * The push-up corpus of the content parity test (ADR 0012): every committed landmark trace and
 * the synthetic athlete (ADR 0005) in the shapes that reach every branch of the push-up machine:
 * clean, sagging, shallow, piked, a far side guessed, occluded arms, lost frames, a desk camera,
 * camera jitter and a low frame rate.
 */
export function corpus(): Record<string, Array<PoseFrame | null>> {
  const pushups = frames('pushups', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:pushups': programme('pushups'),
    'programme:faults': programme('faults'),
    'programme:pushups@8fps': programme('pushups', 8),
    'programme:pushups@15fps': programme('pushups', 15),
    'motion:pushupsSag': frames('pushupsSag', 20000),
    'motion:pushupsShallow': frames('pushupsShallow', 20000),
    'motion:pushups:pike': edit(pushups, (g) => {
      for (const k of [23, 24]) {
        g.world[k].y -= 0.2;
        g.image[k].y -= 0.09;
      }
    }),
    'motion:pushups:farSideGuessed': edit(pushups, (g) => {
      g.world[28].y -= 0.3;
      g.image[28].y -= 0.14;
    }),
    'motion:pushups:armsOccluded': pushups.map((f) => {
      if (!f || Math.floor(f.t / 1500) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [13, 14, 15, 16]) g.world[id].visibility = 0.1;
      return g;
    }),
    'motion:pushups:lost': pushups.map((f) => (f && f.t >= 9000 && f.t < 10000 ? null : f)),
    'motion:pushups:desk': upperBody(pushups),
    'jitter:demo': jitterDemo(),
  };
}

/** Landmark noise of the quality gate's measurements (cm), white and lasting 300 ms. */
export const SQUAT_NOISE = [2, 4] as const;

/**
 * The squat corpus (I042): every committed trace and the synthetic athlete in the shapes that
 * reach every branch of the squat machine: deep and shallow squats, lunges and push-ups that must
 * not count, the far leg guessed or hidden, lost frames past SQUAT_GAP, a desk camera, a slow
 * squat past SQUAT_MAX_MS, low frame rates, and the landmark noise at which squats lose reps.
 */
export function squatCorpus(): Record<string, Array<PoseFrame | null>> {
  const squats = frames('squats', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:squats': programme('squats'),
    'programme:faults': programme('faults'),
    'programme:body': programme('body'),
    'programme:squats@8fps': programme('squats', 8),
    'programme:squats@15fps': programme('squats', 15),
    'motion:squatsShallow': frames('squatsShallow', 20000),
    'motion:lunges': frames('lunges', 20000),
    'motion:lungesShallow': frames('lungesShallow', 20000),
    'motion:pushups': frames('pushups', 20000),
    'motion:squats:farLegGuessed': edit(squats, (g) => {
      for (const k of [24, 26, 28]) g.world[k].visibility = 0.6;
      g.world[26].z -= 0.3;
    }),
    'motion:squats:farLegHidden': edit(squats, (g) => {
      for (const k of [24, 26, 28]) g.world[k].visibility = 0.1;
    }),
    'motion:squats:legsOccluded': squats.map((f) => {
      if (!f || Math.floor(f.t / 1700) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [23, 24, 25, 26, 27, 28]) g.world[id].visibility = 0.2;
      return g;
    }),
    'motion:squats:lost': squats.map((f) => (f && f.t >= 9000 && f.t < 10500 ? null : f)),
    'motion:squats:desk': upperBody(squats),
    // Four times slower still counts; six times is longer than SQUAT_MAX_MS: sitting.
    ...Object.fromEntries([4, 6].map((k) => [`motion:squats:${k}xSlower`, slowed('squats', k)])),
    ...Object.fromEntries(SQUAT_NOISE.flatMap((cm) => [
      [`noise:squats:${cm}cm`, shaken(squats, cm, 0)],
      [`noise:squats:${cm}cm:300ms`, shaken(squats, cm, 300)],
      [`noise:programme:squats:${cm}cm`, shaken(programme('squats'), cm, 300)],
    ])),
    'jitter:demo': jitterDemo(),
  };
}

/** Every frame turned by `deg` about the vertical, as a camera further round the body sees it. */
const yawed = (fs: Array<PoseFrame | null>, deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return edit(fs, (g) => {
    for (const l of g.world) [l.x, l.z] = [c * l.x + s * l.z, c * l.z - s * l.x];
  });
};

/** One motion `slower` times slower, 60 s at 30 fps. */
const slowed = (m: Motion, slower: number) =>
  Array.from({ length: 1800 }, (_, i) => (i * 1000) / 30).map((t) => pose(m, t / slower, t));

/** Landmark noise, white or lasting `lasts` ms, the same seed every run. */
const shaken = (fs: Array<PoseFrame | null>, cm: number, lasts: number) => {
  const shake = noisy({ cm, lasts }, 7);
  return fs.map((f) => f && shake(f));
};

/**
 * The arm-circle corpus (I043): every committed trace and the synthetic athlete in the shapes
 * that reach every branch of the arm-circle machine: forward, backward, alternating, sideways,
 * bent and small circles; a turn back mid-set; punches, jacks and a plank that must not count;
 * the camera turned 45 and 90 degrees; one arm hidden, arms occluded, lost frames and a desk
 * camera; circles slow enough to rest; low frame rates and landmark noise.
 */
export function armCircleCorpus(): Record<string, Array<PoseFrame | null>> {
  const forward = frames('circlesForward', 20000);
  const backward = frames('circlesBackward', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:circles': programme('circles'),
    'programme:shadowbox': programme('shadowbox'),
    'programme:body': programme('body'),
    'programme:circles@8fps': programme('circles', 8),
    'programme:circles@15fps': programme('circles', 15),
    ...Object.fromEntries((['circlesForward', 'circlesBackward', 'circlesBent', 'circlesSide',
      'circlesAlternate', 'circlesFlat', 'shadowbox', 'shadowboxGuardDown', 'jacks', 'pushups',
      'idle'] as const).map((m) => [`motion:${m}`, frames(m, 20000)])),
    'motion:circles:turnBack': [...forward.slice(0, 200), ...backward.slice(200, 400)],
    ...Object.fromEntries([45, 90].map((deg) => [`motion:circlesForward:yaw${deg}`,
      yawed(forward, deg)])),
    'motion:circlesSide:yaw90': yawed(frames('circlesSide', 20000), 90),
    'motion:circlesForward:leftArmHidden': edit(forward, (g) => {
      for (const k of [11, 13, 15]) g.world[k].visibility = 0.1;
    }),
    'motion:circlesForward:armsOccluded': forward.map((f) => {
      if (!f || Math.floor(f.t / 1300) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [13, 14, 15, 16]) g.world[id].visibility = 0.2;
      return g;
    }),
    // Straight arms swung out to the side: the circle in front of the body is small.
    'motion:circlesForward:armsWide': edit(forward, (g) => {
      const w = g.world;
      const across = { x: w[12].x - w[11].x, z: w[12].z - w[11].z };
      const len = Math.hypot(across.x, across.z) || 1;
      for (const [side, ids] of [[-1, [11, 13, 15]], [1, [12, 14, 16]]] as const) {
        const s = w[ids[0]];
        for (const id of ids.slice(1)) {
          const r = { x: w[id].x - s.x, y: w[id].y - s.y, z: w[id].z - s.z };
          const out = 0.89 * Math.hypot(r.x, r.y, r.z) * side / len;
          w[id].x = s.x + 0.45 * r.x + out * across.x;
          w[id].y = s.y + 0.45 * r.y;
          w[id].z = s.z + 0.45 * r.z + out * across.z;
        }
      }
    }),
    'motion:circlesForward:lost': forward.map((f) => (f && f.t >= 6000 && f.t < 6300 ? null : f)),
    'motion:circlesBackward:desk': upperBody(backward),
    ...Object.fromEntries([2, 4, 8].map((k) => [`motion:circlesForward:${k}xSlower`,
      slowed('circlesForward', k)])),
    ...Object.fromEntries(SQUAT_NOISE.flatMap((cm) => [
      [`noise:circlesForward:${cm}cm`, shaken(forward, cm, 0)],
      [`noise:circlesBackward:${cm}cm:300ms`, shaken(backward, cm, 300)],
      [`noise:programme:circles:${cm}cm`, shaken(programme('circles'), cm, 300)],
    ])),
    'jitter:demo': jitterDemo(),
  };
}

/**
 * The lunge corpus (I044): every committed trace and the synthetic athlete in the shapes that
 * reach every branch of the lunge machine: deep and shallow lunges by either leg, the knee ahead
 * of the ankle or caving in, the torso leaning; squats, jacks and a plank that must not count;
 * the camera turned 45 and 90 degrees (the knee's caving in is judged facing the camera only);
 * legs occluded, lost frames past POSE_GAP, a desk camera; lunges twice as slow, and three times, kneeling; low
 * frame rates and landmark noise.
 */
export function lungeCorpus(): Record<string, Array<PoseFrame | null>> {
  const lunges = frames('lunges', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:lunges': programme('lunges'),
    'programme:body': programme('body'),
    'programme:legFaults': programme('legFaults'),
    'programme:squats': programme('squats'),
    'programme:lunges@8fps': programme('lunges', 8),
    'programme:lunges@15fps': programme('lunges', 15),
    ...Object.fromEntries((['lunges', 'lungesShallow', 'lungesKneeForward', 'lungesValgus',
      'lungesLean', 'squats', 'squatsShallow', 'jacks', 'plank', 'pushups', 'idle'] as const)
      .map((m) => [`motion:${m}`, frames(m, 20000)])),
    ...Object.fromEntries([45, 90].map((deg) => [`motion:lunges:yaw${deg}`, yawed(lunges, deg)])),
    'motion:lungesValgus:yaw90': yawed(frames('lungesValgus', 20000), 90),
    'motion:lunges:legsOccluded': lunges.map((f) => {
      if (!f || Math.floor(f.t / 1700) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [23, 24, 25, 26, 27, 28]) g.world[id].visibility = 0.2;
      return g;
    }),
    'motion:lunges:lost': lunges.map((f) => (f && f.t >= 9000 && f.t < 9600 ? null : f)),
    'motion:lunges:desk': upperBody(lunges),
    ...Object.fromEntries([2, 3].map((k) => [`motion:lunges:${k}xSlower`, slowed('lunges', k)])),
    ...Object.fromEntries(SQUAT_NOISE.flatMap((cm) => [
      [`noise:lunges:${cm}cm`, shaken(lunges, cm, 0)],
      [`noise:lunges:${cm}cm:300ms`, shaken(lunges, cm, 300)],
      [`noise:programme:legFaults:${cm}cm`, shaken(programme('legFaults'), cm, 300)],
    ])),
    'jitter:demo': jitterDemo(),
  };
}

/**
 * The jumping-jack corpus (I045): every committed trace and the synthetic athlete in the shapes
 * that reach every branch of the jack machine: full jacks, low arms, narrow feet; arm circles
 * (arms up, feet together), shadowboxing (feet apart, arms low), squats, lunges and a plank that
 * must not count; the camera turned 45 and 90 degrees; an arm hidden, legs occluded, lost frames
 * past POSE_GAP, a desk camera; jacks slower than JACK_MAX_MS; low frame rates and landmark noise.
 */
export function jackCorpus(): Record<string, Array<PoseFrame | null>> {
  const jacks = frames('jacks', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:jacks': programme('jacks'),
    'programme:body': programme('body'),
    'programme:legFaults': programme('legFaults'),
    'programme:circles': programme('circles'),
    'programme:jacks@8fps': programme('jacks', 8),
    'programme:jacks@15fps': programme('jacks', 15),
    ...Object.fromEntries((['jacks', 'jacksLowArms', 'jacksNarrow', 'circlesForward',
      'circlesSide', 'shadowbox', 'squats', 'lunges', 'plank', 'idle'] as const)
      .map((m) => [`motion:${m}`, frames(m, 20000)])),
    ...Object.fromEntries([45, 90].map((deg) => [`motion:jacks:yaw${deg}`, yawed(jacks, deg)])),
    'motion:jacks:leftArmHidden': edit(jacks, (g) => {
      for (const k of [11, 13, 15]) g.world[k].visibility = 0.1;
    }),
    'motion:jacks:legsOccluded': jacks.map((f) => {
      if (!f || Math.floor(f.t / 1300) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [23, 24, 27, 28]) g.world[id].visibility = 0.2;
      return g;
    }),
    'motion:jacks:lost': jacks.map((f) => (f && f.t >= 9000 && f.t < 9600 ? null : f)),
    'motion:jacks:desk': upperBody(jacks),
    ...Object.fromEntries([2, 3].map((k) => [`motion:jacks:${k}xSlower`, slowed('jacks', k)])),
    ...Object.fromEntries(SQUAT_NOISE.flatMap((cm) => [
      [`noise:jacks:${cm}cm`, shaken(jacks, cm, 0)],
      [`noise:jacks:${cm}cm:300ms`, shaken(jacks, cm, 300)],
      [`noise:programme:legFaults:${cm}cm`, shaken(programme('legFaults'), cm, 300)],
    ])),
    'jitter:demo': jitterDemo(),
  };
}

/**
 * The plank corpus (I046): every committed trace and the synthetic athlete in the shapes that
 * reach every branch of the hold: a plank on straight arms and on the forearms, sagging and piked
 * hips; push-ups, whose elbows move, and standing exercises that are no plank; the knees down on
 * the floor; the camera turned 45 and 90 degrees; an arm hidden, legs occluded, a short dropout
 * and frames lost past POSE_GAP, a desk camera; low frame rates and landmark noise.
 */
export function plankCorpus(): Record<string, Array<PoseFrame | null>> {
  const plank = frames('plank', 20000);
  return {
    ...traces(),
    'programme:demo': programme('demo'),
    'programme:plank': programme('plank'),
    'programme:body': programme('body'),
    'programme:faults': programme('faults'),
    'programme:pushups': programme('pushups'),
    'programme:plank@8fps': programme('plank', 8),
    'programme:plank@15fps': programme('plank', 15),
    ...Object.fromEntries((['plank', 'plankHigh', 'plankSag', 'plankPike', 'pushups',
      'pushupsSag', 'pushupsShallow', 'squats', 'jacks', 'idle'] as const)
      .map((m) => [`motion:${m}`, frames(m, 20000)])),
    ...Object.fromEntries([45, 90].map((deg) => [`motion:plank:yaw${deg}`, yawed(plank, deg)])),
    ...Object.fromEntries((['plankSag', 'plankPike'] as const).map((m) =>
      [`motion:${m}:yaw45`, yawed(frames(m, 20000), 45)])),
    // The knees lowered to the floor, as low as the ankles: a rest, not a plank.
    'motion:plank:knees': edit(plank, (g) => {
      g.world[25].y = g.world[27].y;
      g.world[26].y = g.world[28].y;
    }),
    'motion:plank:leftArmHidden': edit(plank, (g) => {
      for (const k of [11, 13, 15]) g.world[k].visibility = 0.1;
    }),
    'motion:plank:legsOccluded': plank.map((f) => {
      if (!f || Math.floor(f.t / 1300) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [23, 24, 25, 26, 27, 28]) g.world[id].visibility = 0.2;
      return g;
    }),
    'motion:plank:dropout': plank.map((f) => (f && f.t >= 6000 && f.t < 6200 ? null : f)),
    'motion:plank:lost': plank.map((f) => (f && f.t >= 9000 && f.t < 9800 ? null : f)),
    'motion:plank:desk': upperBody(plank),
    ...Object.fromEntries(SQUAT_NOISE.flatMap((cm) => [
      [`noise:plank:${cm}cm`, shaken(plank, cm, 0)],
      [`noise:plankSag:${cm}cm:300ms`, shaken(frames('plankSag', 20000), cm, 300)],
      [`noise:programme:body:${cm}cm`, shaken(programme('body'), cm, 300)],
    ])),
    'jitter:demo': jitterDemo(),
  };
}

/** Every committed landmark trace, by name. */
function traces(): Record<string, Array<PoseFrame | null>> {
  const dir = 'tests/fixtures/traces';
  return Object.fromEntries(readdirSync(dir).filter((n) => n.endsWith('.trace.json')).sort()
    .map((n) => [`trace:${n.replace('.trace.json', '')}`,
      readTrace(JSON.parse(readFileSync(`${dir}/${n}`, 'utf8'))).frames.map(decodeFrame)]));
}

/** Every motion that is not a drill: one added to the athlete does not compile until it is here. */
const MOTIONS: Record<Exclude<Motion, Drill>, true> = {
  absent: true, idle: true, pushups: true, pushupsSag: true, pushupsShallow: true, squats: true,
  squatsShallow: true, circlesForward: true, circlesBackward: true, circlesBent: true,
  circlesSide: true, circlesAlternate: true, circlesFlat: true, shadowbox: true,
  shadowboxGuardDown: true, lunges: true, lungesShallow: true, lungesKneeForward: true,
  lungesValgus: true, lungesLean: true, jacks: true, jacksLowArms: true, jacksNarrow: true,
  plank: true, plankHigh: true, plankSag: true, plankPike: true,
};

/** The frame rates every trace and motion is judged at. */
export const RATES = [10, 30, 60] as const;

/** A 30 fps trace at another rate: every third frame, or the poses halfway between two. */
function atRate(fs: Array<PoseFrame | null>, fps: (typeof RATES)[number]) {
  if (fps === 10) return fs.filter((_, i) => i % 3 === 0);
  if (fps === 30) return fs;
  const mid = (a: PoseFrame, b: PoseFrame): PoseFrame => {
    const half = (k: 'image' | 'world') => a[k].map((l, i) => ({
      x: (l.x + b[k][i].x) / 2, y: (l.y + b[k][i].y) / 2, z: (l.z + b[k][i].z) / 2,
      visibility: ((l.visibility ?? 0) + (b[k][i].visibility ?? 0)) / 2,
    }));
    return { ...a, t: (a.t + b.t) / 2, image: half('image'), world: half('world') };
  };
  return fs.flatMap((f, i) => {
    const next = fs[i + 1];
    return [f, f && next ? mid(f, next) : null];
  });
}

/** Every committed trace, every programme and every motion and drill, at every rate. */
export function* matrix(): Generator<[string, Array<PoseFrame | null>]> {
  const recorded = Object.entries(traces());
  for (const fps of RATES) {
    const run = (ms: number, at: (t: number) => PoseFrame | null) =>
      Array.from({ length: Math.ceil((ms * fps) / 1000) }, (_, i) => at((i * 1000) / fps));
    for (const [name, fs] of recorded) yield [`${name}@${fps}`, atRate(fs, fps)];
    for (const [name, p] of Object.entries(PROGRAMMES)) {
      yield [`programme:${name}@${fps}`, run(programmeLength(p), (t) => programmeAt(p, t))];
    }
    for (const m of [...Object.keys(MOTIONS), ...Object.keys(DRILLS)] as Motion[]) {
      yield [`motion:${m}@${fps}`, run(8000, (t) => pose(m, t))];
    }
  }
}

/** Frames summed into one value of `Outcome.gauges`. */
const WINDOW = 30;

/**
 * What an analyser of a script reports: reps with their time (and depth, where it has one),
 * circles with their direction, the whole seconds of a hold, and faults.
 */
export type CorpusEvent =
  | { type: 'rep'; t: number; depth?: number; durationMs: number }
  | { type: 'circle'; t: number; direction: string }
  | { type: 'second'; t: number; heldMs: number }
  | { type: 'fault'; t: number; fault: string };

/** The counts a repetition analyser keeps; an arm-circle analyser keeps its own. */
export interface CorpusSnapshot {
  reps: number;
  partials: number;
  faults: Record<string, number>;
}

export interface CorpusAnalyser {
  update(f: PoseFrame | null): CorpusEvent[];
  /** Every count the analyser keeps, `faults` among them. */
  snapshot(): object;
}

/** One event as the golden files write it. */
const line = (e: CorpusEvent) => e.type === 'rep'
  ? `rep@${Math.round(e.t)}${e.depth === undefined ? '' : ` depth ${e.depth}`} `
    + `${Math.round(e.durationMs)} ms`
  : e.type === 'circle' ? `circle@${Math.round(e.t)} ${e.direction}`
    : e.type === 'second' ? `second@${Math.round(e.t)} ${Math.round(e.heldMs)} ms`
      : `${e.fault}@${Math.round(e.t)}`;

/**
 * What a run of an analyser said on every frame. The digest covers what is discrete: the events,
 * the counts, the phase and whether each gauge is shown. The gauges themselves are angles, whose
 * last bits differ between processors (arm64, x64), so they are kept as sums over WINDOW frames,
 * one per gauge (a push-up's elbow and body line, a squat's knee), compared with a tolerance.
 */
export interface Outcome {
  frames: number;
  digest: string;
  gauges: number[][];
  events: string[];
  final: Record<string, unknown>;
}

/** The gauges of the push-up analyser's snapshot, in its golden files' order. */
export const PUSHUP_GAUGES = ['elbowAngle', 'bodyLine'] as const;

/** Feeds an analyser a corpus entry and records what it said on every frame. */
export function outcome(analyser: CorpusAnalyser, fs: Array<PoseFrame | null>,
  names: readonly string[] = PUSHUP_GAUGES): Outcome {
  const hash = createHash('sha256');
  const events: string[] = [];
  const gauges: number[][] = [];
  for (const [i, f] of fs.entries()) {
    const ev = analyser.update(f);
    for (const e of ev) events.push(line(e));
    const counts: Record<string, unknown> = { ...analyser.snapshot() as object };
    const values = names.map((n) => counts[n] as number | null);
    for (const n of names) delete counts[n];
    const shown = values.map((v) => v !== null);
    hash.update(`${JSON.stringify([f?.t ?? null, ev, counts, shown])}\n`);
    if (i % WINDOW === 0) gauges.push(names.map(() => 0));
    const sum = gauges[gauges.length - 1];
    values.forEach((v, k) => {
      sum[k] += v ?? 0;
    });
  }
  return { frames: fs.length, digest: hash.digest('hex'), events,
    final: { ...analyser.snapshot() as object } as Record<string, unknown>,
    gauges: gauges.map((g) => g.map((v) => Number(v.toFixed(4)))) };
}
