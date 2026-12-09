import { ArmCircleAnalyzer } from '../analysis/armCircles';
import {
  armElevation, feetApart, JACK_ARMS_DOWN, JACK_ARMS_UP, JACK_FEET_CLOSED, JACK_FEET_OPEN,
  JumpingJackAnalyzer,
} from '../analysis/jumpingJacks';
import { leg, LUNGE_DOWN, LUNGE_UP, LungeAnalyzer } from '../analysis/lunges';
import { PlankAnalyzer } from '../analysis/plank';
import { PushupAnalyzer, signals } from '../analysis/pushups';
import { ShadowboxAnalyzer } from '../analysis/shadowbox';
import { kneeAngle, SQUAT_DOWN, SQUAT_UP, SquatAnalyzer } from '../analysis/squats';
import { threshold } from '../content';
import { CIRCLE_MS, PROGRAMMES, truthEvents } from '../demo/synth';
import { createTsBiomech, OUT, S } from '../kernel/biomech';
import { createTsKernel } from '../kernel/index';
import { LM, type Exercise, type PoseFrame } from '../vision/types';
import { noisy } from './lens';
import { paced, PACES, type Pace } from './rates';

/**
 * How accurately each measured quantity is read at each pose rate (I007): every gauge of every
 * exercise is measured on the synthetic athlete through the camera's path (the filter, the rate,
 * noise) and compared with the truth, the same reading of the exact poses at TRUTH_FPS with no
 * filter and no noise. The lowest rate a quantity stays within its budget at, and at every rate
 * above, is the rate it may be shown from. No real person has been measured.
 */

/** The pose rates (a second) a quantity is measured at. */
export const ACCURACY_RATES = [5, 8, 10, 12, 15, 20, 24, 30, 45, 60] as const;
/** How densely (samples a second) the exact poses are read for the truth of an extreme or a
 *  peak, and the coarser reading it must agree with (CONVERGED). Counts and moments are exact. */
export const TRUTH_FPS = 1000;
export const CHECK_FPS = 500;
/** The share of a budget the truth at CHECK_FPS may differ from the truth at TRUTH_FPS. */
export const CONVERGED = 0.1;
/** Camera noise (cm, standard deviation per axis, white) each rate is measured with. */
export const NOISE_CM = [0, 1, 2, 3] as const;
/** Where in the first interval (share of it) the camera starts. */
export const START_PHASES = [0, 0.5] as const;
/** A cell (one pace, noise and start) that reads fewer than this share of the truth's events has
 *  no accuracy at all: what it does read cannot stand for what it lost. */
export const PAIRED_MIN = 0.5;

export type Quantity = 'count' | 'repTime' | 'repDuration' | 'holdTime' | 'extremeAngle'
  | 'angularVelocity' | 'linearSpeed' | 'acceleration' | 'force' | 'power' | 'energy'
  | 'punchDuration' | 'defenceWindow';
/** What a quantity drives: the count, the cues (corrections), or a biomechanical readout. */
export type Tier = 'count' | 'cues' | 'biomech';

/** Which tier of the product each quantity belongs to. */
export const TIER_OF: Record<Quantity, Tier> = {
  count: 'count', holdTime: 'count',
  extremeAngle: 'cues',
  repTime: 'biomech', repDuration: 'biomech',
  angularVelocity: 'biomech', linearSpeed: 'biomech', acceleration: 'biomech', force: 'biomech',
  power: 'biomech', energy: 'biomech', punchDuration: 'biomech', defenceWindow: 'biomech',
};
/** The biomechanical quantities that are the tempo of a set: when a rep ends, how long it took. */
export const TEMPO: readonly Quantity[] = ['repTime', 'repDuration'];
/** Quantities whose budget binds the lag too: the moment is what they measure. */
export const LAG_BINDS: readonly Quantity[] = ['repTime', 'punchDuration', 'defenceWindow'];

/** One measured gauge of an exercise; its id is `<exercise>.<name>`. */
export interface Gauge {
  exercise: Exercise;
  name: string;
  quantity: Quantity;
  unit: string;
  /** The budget it is held to: content/budgets/<budget>.json, sourced from the literature. */
  budget: string;
  /** One reading a run (a count, a hold), else one a rep or punch. */
  total?: boolean;
}

const g = (exercise: Exercise, name: string, quantity: Quantity, unit: string, budget: string,
  extra: Partial<Gauge> = {}): Gauge => ({ exercise, name, quantity, unit, budget, ...extra });
const reps = (ex: Exercise, count: string, depth: string | null) => [
  g(ex, 'count', 'count', 'reps', count, { total: true }),
  g(ex, 'rep.time', 'repTime', 'ms', 'BUDGET_EVENT_TIME'),
  g(ex, 'rep.durationMs', 'repDuration', 'ms', 'BUDGET_REP_DURATION'),
  ...(depth ? [g(ex, 'rep.depth', 'extremeAngle', 'deg', depth)] : []),
];

/** Every measured gauge. */
export const GAUGES: readonly Gauge[] = [
  ...reps('squats', 'BUDGET_REP_COUNT', 'BUDGET_KNEE_DEPTH'),
  ...reps('lunges', 'BUDGET_REP_COUNT', 'BUDGET_KNEE_DEPTH'),
  ...reps('jumpingJacks', 'BUDGET_CYCLE_COUNT', null),
  ...reps('pushups', 'BUDGET_REP_COUNT', 'BUDGET_ELBOW_DEPTH'),
  g('armCircles', 'count', 'count', 'reps', 'BUDGET_CYCLE_COUNT', { total: true }),
  g('armCircles', 'circle.time', 'repTime', 'ms', 'BUDGET_EVENT_TIME'),
  g('armCircles', 'circle.speed', 'angularVelocity', 'rad/s', 'BUDGET_CYCLE_SPEED'),
  g('plank', 'count', 'count', 's', 'BUDGET_HOLD_SECONDS', { total: true }),
  g('plank', 'heldMs', 'holdTime', 'ms', 'BUDGET_HOLD_TIME', { total: true }),
  g('shadowbox', 'count', 'count', 'punches', 'BUDGET_PUNCH_COUNT', { total: true }),
  g('shadowbox', 'punch.time', 'repTime', 'ms', 'BUDGET_EVENT_TIME'),
  g('shadowbox', 'punch.peakSpeed', 'linearSpeed', 'm/s', 'BUDGET_PEAK_SPEED'),
];

/** What the kernel shows without a truth to hold it to yet: estimates from a body model, which
 *  the synthetic athlete does not have, so their error cannot be computed. */
export const UNVERIFIED: Readonly<Record<string, string>> = {
  'shadowbox.punch.force': 'PUNCH_FORCE is 2·E/stroke from a segment-mass model',
  'shadowbox.punch.energy': 'PUNCH_ENERGY is the kinetic energy of a segment-mass model',
  'shadowbox.punch.retractMs': 'RETRACT_MS has no counterpart in the synthetic punch',
  'pushups.rep.power': 'REP_POWER divides a model work by the kernel\'s own rep timing',
  'pushups.rep.work': 'REP_WORK is m·g·Δh of a centre-of-mass model',
  'shadowbox.punch.peakAccel': 'the synthetic punch starts at full speed (its path is sin(π·p)), '
    + 'so its acceleration has no finite peak to hold the kernel to',
};
export const gaugeId = (x: Gauge) => `${x.exercise}.${x.name}`;

/** The programme each exercise is measured on: its own demo, idle first. */
export const PROGRAMME_OF: Record<Exercise, string> = {
  squats: 'squats', lunges: 'lunges', jumpingJacks: 'jacks', pushups: 'pushups',
  armCircles: 'circles', plank: 'plank', shadowbox: 'shadowbox',
};

/** A reading: when (ms) and what (in the gauge's unit); `side` for the punches' own wrist. */
export interface Reading { t: number; value: number; side?: 0 | 1 }
export type Readings = Record<string, Reading[]>;

/** How one run is filmed. */
export interface Film { pace: Pace; fps: number; phase: number; cm: number; ideal: boolean }

const analyserOf = (ex: Exercise) => ({
  squats: () => new SquatAnalyzer(), lunges: () => new LungeAnalyzer(),
  jumpingJacks: () => new JumpingJackAnalyzer(), pushups: () => new PushupAnalyzer(),
  armCircles: () => new ArmCircleAnalyzer(), plank: () => new PlankAnalyzer(),
  shadowbox: () => new ShadowboxAnalyzer(),
})[ex]();

/** A seed for each run, so the same run gets the same noise. */
const seedOf = (ex: Exercise, f: Film) =>
  [...`${ex} ${f.pace} ${f.fps} ${f.phase} ${f.cm}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0,
    7);

/** Plays an exercise's programme to its analyser and the kernel, as the app does: the filter
 *  first (none when `ideal`), the punches from the pose before it. */
export function play(ex: Exercise, film: Film): { readings: Readings; end: number } {
  const p = paced(PROGRAMMES[PROGRAMME_OF[ex]], PACES[film.pace]);
  const kernel = createTsKernel();
  const bio = createTsBiomech();
  const shake = film.cm > 0 ? noisy({ cm: film.cm, lasts: 0 }, seedOf(ex, film)) : null;
  const analyser = analyserOf(ex);
  const readings: Readings = {};
  const add = (name: string, r: Reading) => (readings[name] ??= []).push(r);
  const sc = (s: number) => OUT.SCALARS + s;
  const punches = [0, 0];
  let count = 0;
  for (let t = (film.phase * 1000) / film.fps; t < p.end; t += 1000 / film.fps) {
    const exact = p.at(t);
    if (!exact) continue;
    const raw = shake ? shake(exact) : exact;
    const f = film.ideal ? raw : kernel.smooth(raw);
    const events = ex === 'shadowbox'
      ? (analyser as ShadowboxAnalyzer).update(f, raw)
      : (analyser as { update(x: PoseFrame): Array<{ type: string; t: number }> }).update(f);
    for (const e of events as Array<Record<string, unknown> & { type: string; t: number }>) {
      if (!['rep', 'circle', 'second', 'punch'].includes(e.type)) continue;
      count++;
      const at = e.t;
      if (e.type === 'rep') {
        add('rep.time', { t: at, value: at });
        add('rep.durationMs', { t: at, value: e.durationMs as number });
        if (typeof e.depth === 'number') add('rep.depth', { t: at, value: e.depth });
      }
      if (e.type === 'circle') {
        add('circle.time', { t: at, value: at });
        const speed = (analyser as ArmCircleAnalyzer).snapshot().speed;
        add('circle.speed', { t: at, value: Math.abs(speed ?? 0) });
      }
      if (e.type === 'punch') {
        add('punch.time', { t: at, value: at, side: e.hand === 'right' ? 1 : 0 });
      }
    }
    const o = bio.step(f);
    for (const side of [0, 1] as const) {
      const n = o[sc(S.PUNCH_COUNT_L) + side];
      if (n > punches[side]) {
        punches[side] = n;
        const at = (s: number) => o[sc(s) + side];
        add('punch.peakSpeed', { t, value: at(S.PUNCH_SPEED_L), side });
      }
    }
  }
  add('count', { t: p.end, value: count });
  if (ex === 'plank') {
    add('heldMs', { t: p.end, value: (analyser as PlankAnalyzer).snapshot().heldMs });
  }
  return { readings, end: p.end };
}

type At = (t: number) => PoseFrame | null;

/** The exact wrist's peak speed (m/s) between `from` and `to` (ms), from the synthetic
 *  athlete's own positions `step` ms apart, each difference inside the stretch: a punch that
 *  starts at full speed has its peak at its first instant. */
export function exactPeak(at: At, side: 0 | 1, from: number, to: number,
  step = 1000 / TRUTH_FPS): number {
  const wrist = side ? LM.rWrist : LM.lWrist;
  let peak = 0;
  for (let x = from; x + step <= to; x += step) {
    const [a, b] = [at(x)?.world[wrist], at(x + step)?.world[wrist]];
    if (!a || !b) continue;
    peak = Math.max(peak, Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / (step / 1000));
  }
  return peak;
}

/** The angle (degrees) at `b` between `a` and `c` of the exact world landmarks: anatomy in three
 *  dimensions, whatever the camera sees of it. */
export function exactAngle(f: PoseFrame, a: number, b: number, c: number): number {
  const [p, q, r] = [f.world[a], f.world[b], f.world[c]];
  const u = [p.x - q.x, p.y - q.y, p.z - q.z];
  const w = [r.x - q.x, r.y - q.y, r.z - q.z];
  const dot = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const cos = dot / (Math.hypot(...u) * Math.hypot(...w));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

/** The joint whose smallest angle is a rep's depth: the knees, the front knee of a lunge (the
 *  ankle further forward, -z), the elbows. */
const DEPTH: Partial<Record<Exercise, (f: PoseFrame) => number>> = {
  squats: (f) => Math.min(exactAngle(f, LM.lHip, LM.lKnee, LM.lAnkle),
    exactAngle(f, LM.rHip, LM.rKnee, LM.rAnkle)),
  lunges: (f) => (f.world[LM.lAnkle].z < f.world[LM.rAnkle].z
    ? exactAngle(f, LM.lHip, LM.lKnee, LM.lAnkle) : exactAngle(f, LM.rHip, LM.rKnee, LM.rAnkle)),
  pushups: (f) => Math.min(exactAngle(f, LM.lShoulder, LM.lElbow, LM.lWrist),
    exactAngle(f, LM.rShoulder, LM.rElbow, LM.rWrist)),
};

/** When a counting analyser calls a rep done, read from the exact poses: its own signal, armed
 *  past one of its thresholds (`low`), done at the first instant the other holds (`high`). */
export interface Criterion { low: (f: PoseFrame) => boolean; high: (f: PoseFrame) => boolean }

export const CRITERIA: Partial<Record<Exercise, Criterion>> = {
  squats: {
    low: (f) => (kneeAngle(f) ?? 180) <= SQUAT_DOWN, high: (f) => (kneeAngle(f) ?? 0) >= SQUAT_UP,
  },
  pushups: {
    low: (f) => signals(f).elbow <= threshold('PUSHUP_DOWN'),
    high: (f) => signals(f).elbow >= threshold('PUSHUP_UP'),
  },
  lunges: {
    low: (f) => Math.min(leg(f, 'left').angle, leg(f, 'right').angle) <= LUNGE_DOWN,
    high: (f) => leg(f, 'left').angle >= LUNGE_UP && leg(f, 'right').angle >= LUNGE_UP,
  },
  jumpingJacks: {
    low: (f) => (armElevation(f) ?? 0) >= JACK_ARMS_UP && (feetApart(f) ?? 0) >= JACK_FEET_OPEN,
    high: (f) => (armElevation(f) ?? 180) <= JACK_ARMS_DOWN
      && (feetApart(f) ?? Infinity) <= JACK_FEET_CLOSED,
  },
};

/** How finely (ms) the first instant a criterion holds is sought inside a scan step: the exact
 *  signal may touch a threshold more than once within a few milliseconds. */
export const FIRST_STEP = 0.05;

/** One rep on the exact poses: when it left the top (the last instant `high` held before it was
 *  armed, where every analyser starts timing it) and when it was done (`t`). */
export interface Cycle { left: number; t: number }

/** The exact reps between `from` and `to`: scanned every `step` ms, each instant found inside its
 *  step every FIRST_STEP ms, then refined by bisection on the exact poses to a microsecond. */
export function cycles(at: At, c: Criterion, from: number, to: number, step: number): Cycle[] {
  const out: Cycle[] = [];
  let armed = false;
  let prev = from;
  let top: number | null = null;
  const holds = (x: number) => {
    const g = at(x);
    return g !== null && c.high(g);
  };
  /** The boundary between `a` (holds === want) and `b` (it does not), to a microsecond. */
  const bisect = (a: number, b: number, want: boolean) => {
    while (Math.abs(b - a) > 1e-3) {
      const m = (a + b) / 2;
      if (holds(m) === want) a = m;
      else b = m;
    }
    return want ? a : b;
  };
  for (let x = from; x <= to; x += step) {
    const f = at(x);
    if (f && !armed && c.high(f)) top = x;
    if (f && !armed && c.low(f)) {
      armed = true;
      if (top !== null) {
        // The last instant the top held: scanned forward from the last step it held at.
        let a = top;
        while (a + FIRST_STEP <= x && holds(a + FIRST_STEP)) a += FIRST_STEP;
        top = bisect(a, Math.min(a + FIRST_STEP, x), true);
      }
    } else if (f && armed && c.high(f)) {
      let b = prev;
      while (!holds(b)) b += FIRST_STEP;
      out.push({ left: top ?? from, t: bisect(b - FIRST_STEP, b, false) });
      armed = false;
      top = x;
    }
    prev = x;
  }
  return out;
}

/** The exact instants (ms) each rep is done between `from` and `to` (cycles). */
export const crossings = (at: At, c: Criterion, from: number, to: number, step: number): number[] =>
  cycles(at, c, from, to, step).map((x) => x.t);

/** The truth of every gauge of an exercise at a pace, from the synthetic athlete itself: counts
 *  from its labels, moments from the analysers' own criteria (CRITERIA) or its schedule
 *  (truthEvents), depths and speeds from its exact poses, without the few millimetres of noise
 *  every other pose of it carries, read every 1000 / `fps` ms. */
export function truthOf(ex: Exercise, pace: Pace, fps = TRUTH_FPS): Readings {
  const programme = PROGRAMMES[PROGRAMME_OF[ex]];
  const p = paced(programme, PACES[pace], true);
  const out: Readings = {};
  const add = (name: string, r: Reading) => (out[name] ??= []).push(r);
  const step = 1000 / fps;
  let held = 0;
  p.labels.forEach((l, i) => {
    if (l.exercise !== ex) return;
    const scale = (l.to - l.from) / programme[i].ms;
    if (ex === 'plank') held += l.to - l.from;
    const criterion = CRITERIA[ex];
    // A rep is done when the analyser's own criterion is met on the exact poses; a circle or a
    // punch when the athlete's schedule says (its definition lag is reported, not hidden).
    const events = criterion
      ? cycles(p.at, criterion, l.from, l.to, step).map(({ left, t }, k, all) =>
        ({ t, from: k ? all[k - 1].t : l.from, left, side: undefined as 0 | 1 | undefined }))
      : truthEvents(programme[i].motion, programme[i].ms).map((e) =>
        ({ t: l.from + e.t * scale, from: l.from + e.from * scale, left: NaN, side: e.side }));
    for (const { t, from, left, side } of events) {
      const time = ex === 'armCircles' ? 'circle.time' : ex === 'shadowbox' ? 'punch.time'
        : 'rep.time';
      add(time, { t, value: t, side });
      // A rep lasts from leaving the top to being done, as every analyser times it.
      if (time === 'rep.time') add('rep.durationMs', { t, value: t - left });
      const depth = DEPTH[ex];
      if (depth) {
        // The least angle on the grid, then a hundred times finer around it.
        let [least, when] = [Infinity, from];
        for (let x = from; x <= t; x += step) {
          const a = depth(p.at(x)!);
          if (a < least) [least, when] = [a, x];
        }
        for (let x = when - step; x <= when + step; x += step / 100) {
          if (x >= from && x <= t) least = Math.min(least, depth(p.at(x)!));
        }
        add('rep.depth', { t, value: least });
      }
      if (ex === 'armCircles') {
        add('circle.speed', { t, value: (2 * Math.PI * 1000) / (CIRCLE_MS * scale) });
      }
      if (ex === 'shadowbox') {
        const end = from + 2 * (t - from);
        add('punch.peakSpeed', { t, value: exactPeak(p.at, side!, from, end, step), side });
      }
    }
  });
  const labelled = p.labels.filter((l) => l.exercise === ex).reduce((n, l) => n + l.count, 0);
  out.count = [{ t: p.end, value: labelled }];
  if (ex === 'plank') out.heldMs = [{ t: p.end, value: held }];
  return out;
}

/** A measured reading against the truth: the error (in the unit, or a share of the truth for a
 *  relative budget) and the time it came late (ms). */
export interface Paired { error: number; late: number }

/** Pairs each true reading with the nearest measured one of the same wrist, within half the
 *  shortest time between true readings; null when fewer than PAIRED_MIN of them are read. */
export function pair(truth: Reading[], seen: Reading[], relative: boolean, total = false,
): Paired[] | null {
  if (total) {
    if (!truth.length || !seen.length) return null;
    const [a, b] = [seen[0].value, truth[0].value];
    return [{ error: relative ? (a - b) / Math.abs(b || 1) : a - b, late: 0 }];
  }
  if (!truth.length) return [];
  const gaps = truth.slice(1).map((r, i) => r.t - truth[i].t).filter((d) => d > 0);
  const near = gaps.length ? Math.min(...gaps) / 2 : Infinity;
  const used = new Set<number>();
  const out: Paired[] = [];
  for (const r of truth) {
    let best = -1;
    seen.forEach((s, i) => {
      if (used.has(i) || s.side !== r.side || Math.abs(s.t - r.t) > near) return;
      if (best < 0 || Math.abs(s.t - r.t) < Math.abs(seen[best].t - r.t)) best = i;
    });
    if (best < 0) continue;
    used.add(best);
    const s = seen[best];
    const error = relative ? (s.value - r.value) / Math.abs(r.value || 1) : s.value - r.value;
    out.push({ error, late: s.t - r.t });
  }
  return out.length >= PAIRED_MIN * truth.length ? out : null;
}

/** Accuracy at one rate, over every pace, noise and start: Bland–Altman bias and 95 % limits of
 *  agreement, RMS and 95th-percentile error of the worst cell, the largest error of all, and the
 *  median lateness. `max` is null when some cell read too few events to be judged. */
export interface Cell {
  lagMs: number;
  bias: number;
  loa95: [number, number];
  rmse: number;
  p95abs: number;
  max: number | null;
  runs: number;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const round = (x: number) => Number(x.toPrecision(4));

/** The statistics of one rate from the paired errors of each of its cells. A moment's error
 *  (LAG_BINDS) is its lateness, so the lag stays in it; any other value's error has no lag in it,
 *  which lagMs reports apart. */
export function cellOf(cells: Array<Paired[] | null>): Cell {
  const all = cells.flatMap((c) => c ?? []);
  const lagMs = median(all.map((p) => p.late));
  const err = (p: Paired) => p.error;
  let worst = { bias: 0, loa95: [0, 0] as [number, number], rmse: 0, p95abs: 0, score: -1 };
  for (const c of cells) {
    if (!c || !c.length) continue;
    const e = c.map(err);
    const bias = e.reduce((a, b) => a + b, 0) / e.length;
    const sd = Math.sqrt(e.reduce((a, b) => a + (b - bias) ** 2, 0) / Math.max(1, e.length - 1));
    const abs = e.map(Math.abs).sort((a, b) => a - b);
    const p95abs = abs[Math.min(abs.length - 1, Math.ceil(0.95 * abs.length) - 1)];
    const rmse = Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length);
    if (abs.at(-1)! > worst.score) {
      worst = { bias, loa95: [bias - 1.96 * sd, bias + 1.96 * sd], rmse, p95abs, score: abs.at(-1)! };
    }
  }
  const max = cells.some((c) => c === null) ? null
    : Math.max(0, ...all.map((p) => Math.abs(err(p))));
  return {
    lagMs: round(lagMs), bias: round(worst.bias), loa95: [round(worst.loa95[0]), round(worst.loa95[1])],
    rmse: round(worst.rmse), p95abs: round(worst.p95abs), max: max === null ? null : round(max),
    runs: cells.length,
  };
}

/** The lowest rate whose largest error is within the budget, at it and at every rate above;
 *  null when none is. */
export function minFps(byFps: Record<number, Cell>, budget: number): number | null {
  let limit: number | null = null;
  for (const fps of [...ACCURACY_RATES].reverse()) {
    const max = byFps[fps]?.max;
    if (max === null || max === undefined || max > budget) break;
    limit = fps;
  }
  return limit;
}

/** A budget: the largest error a quantity may have, absolute (in its unit) or relative. */
export interface Budget { value: number; mode: 'absolute' | 'relative' }

export interface Accuracy {
  gauge: Gauge;
  byFps: Record<number, Cell>;
  minFps: number | null;
  /** The largest difference between the truth at CHECK_FPS and at TRUTH_FPS. */
  truthSpread: number;
}

/** Measures every gauge of an exercise against its budget. Throws when the truth itself has not
 *  converged: then no rate can be judged against it. */
export function measureExercise(ex: Exercise, budgets: (x: Gauge) => Budget): Accuracy[] {
  const gauges = GAUGES.filter((x) => x.exercise === ex);
  const paces = Object.keys(PACES) as Pace[];
  const truth = Object.fromEntries(paces.map((pace) => [pace, truthOf(ex, pace)])) as
    Record<Pace, Readings>;
  const check = Object.fromEntries(paces.map((pace) => [pace, truthOf(ex, pace, CHECK_FPS)])) as
    Record<Pace, Readings>;
  const cells: Record<number, Record<string, Array<Paired[] | null>>> = {};
  for (const fps of ACCURACY_RATES) {
    cells[fps] = {};
    for (const pace of paces) {
      for (const cm of NOISE_CM) {
        for (const phase of START_PHASES) {
          const { readings } = play(ex, { pace, fps, phase, cm, ideal: false });
          for (const x of gauges) {
            const rel = budgets(x).mode === 'relative';
            (cells[fps][x.name] ??= []).push(pair(truth[pace][x.name] ?? [],
              readings[x.name] ?? [], rel, x.total));
          }
        }
      }
    }
  }
  return gauges.map((x) => {
    const budget = budgets(x);
    const rel = budget.mode === 'relative';
    const spread = Math.max(0, ...paces.flatMap((pace) =>
      (pair(truth[pace][x.name] ?? [], check[pace][x.name] ?? [], rel, x.total) ?? [])
        .map((p) => Math.abs(p.error))));
    if (spread > CONVERGED * budget.value) {
      throw new Error(`${gaugeId(x)}: the truth at ${CHECK_FPS} and ${TRUTH_FPS} fps differ by `
        + `${spread}, over ${CONVERGED} of the budget ${budget.value}`);
    }
    const byFps = Object.fromEntries(ACCURACY_RATES.map((fps) =>
      [fps, cellOf(cells[fps][x.name])])) as Record<number, Cell>;
    return { gauge: x, byFps, minFps: minFps(byFps, budget.value), truthSpread: round(spread) };
  });
}
