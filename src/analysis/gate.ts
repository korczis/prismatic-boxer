import {
  GROUPS, JOINT_GROUPS, missingIn, NEEDS, SEEN_VISIBILITY, uncountable, type JointGroup,
} from '../vision/framing';
import { BUDGET_FILES, QUALITY_FILES, shownFrom, type Tier } from '../content';
import { BONES, EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { POSE_GAP } from './body';
import type { Fault } from './coach';
import { dist, visibility } from './geometry';

/**
 * The quality gate in front of the analysers (roadmap R04): whether the input is good enough to
 * count an exercise and to correct it. Reps pause only where the count would be wrong; where only
 * the advice would be, the cues pause and counting goes on. It scores the visibility and the
 * jitter of the joints the exercise needs (framing.ts NEEDS, the only list of them) and the rate
 * the poses come at.
 */

/** The gauges of each exercise in a tier, by the tier of the budget each quality file names. */
export function gaugesIn(ex: Exercise, tier: Tier): string[] {
  return Object.keys(QUALITY_FILES).filter((id) => id.startsWith(`${ex}.`)
    && BUDGET_FILES[QUALITY_FILES[id].budget]?.tier === tier);
}

/** The rate (poses per second) a gauge is shown from; Infinity when no rate gives it. */
const fromFps = (id: string) => shownFrom(QUALITY_FILES[id]).fps ?? Infinity;

/** The slowest rate (poses per second) an exercise is counted at: the highest rate any gauge of
 *  its count tier (the count, a hold) needs to stay within its error budget, measured against
 *  the synthetic truth (content/quality/, I007). Below it the count is off by more than the
 *  literature allows, so counting pauses. */
export const COUNT_MIN_FPS: Record<Exercise, number> = Object.fromEntries(EXERCISES.map((ex) =>
  [ex, Math.max(...gaugesIn(ex, 'count').map(fromFps))])) as Record<Exercise, number>;

/** The slowest rate an exercise is corrected at: never below its count, and as high as any gauge
 *  of its cue tier (a depth, an extreme angle) needs. An exercise with no measured cue quantity
 *  is corrected from its count's rate; docs/recognition.md lists which. */
export const CUES_MIN_FPS: Record<Exercise, number> = Object.fromEntries(EXERCISES.map((ex) =>
  [ex, Math.max(COUNT_MIN_FPS[ex], ...gaugesIn(ex, 'cues').map(fromFps))])) as
  Record<Exercise, number>;
/** The stretch (ms) the pose rate is averaged over, and the fewest intervals in it. */
export const RATE_MS = 2000;
export const RATE_INTERVALS = 4; // frames
/** A pause between two frames (ms) that is a break, no rate: the model starting, a hidden tab. */
export const RATE_BREAK = 2000;
/** How long (ms) the input must be good again before counting goes on. Reps finished meanwhile
 *  wait, and count once it has. */
export const RESUME_MS = 1000;
/** Jitter (m) from which a joint is unsteady and its exercise is no longer corrected: how far the
 *  length of its bones, which no movement changes, jumps from one picture to the next (median). */
export const JITTER_MAX = 0.05;
/** Jitter (m) from which punches are no longer counted: there the analyser invents them. Every
 *  other exercise only loses reps to jitter, slowly, and pausing would lose the rest too. */
export const JITTER_PUNCH = 0.1;
/** The stretch (ms) jitter is judged over, and the fewest pictures in it: a slower camera sees
 *  the model's own error change with the pose, not jitter. */
export const JITTER_MS = 3000;
export const JITTER_FRAMES = 30; // frames
/** How long (ms) a pause lasts before the person is told, and the least time between prompts. */
export const PAUSE_SHOWN = 1000;
export const PROMPT_EVERY = 10000;

/** What happens to what an analyser adds: it counts, it waits for the input to prove good, or it
 *  is dropped. */
export type Flow = 'open' | 'wait' | 'shut';

export interface Verdict {
  reps: Flow;
  cues: Flow;
  /** The cues that read joints the count does not (the fourth column of NEEDS). */
  extra: Flow;
  /** The first frame, or the first after a break: the next one is measured from it. */
  first: boolean;
}

/** The cues of an exercise that read joints its count does not. */
export const extraCues = (ex: Exercise): Fault[] => NEEDS[ex].flatMap(([, , , cues]) => cues ?? []);

/** Why an exercise is not counted (`unseen`, `jumpy`, `slow`), or counted and not corrected, or
 *  not for every fault (`fewer` pictures, `unsteady` joints, `unjudged` ones). */
export interface Pause {
  exercise: Exercise;
  why: 'unseen' | 'jumpy' | 'slow' | 'fewer' | 'unsteady' | 'unjudged';
  /** Whether counting goes on. */
  counting: boolean;
  /** The unreliable joints; empty when the camera is slow. */
  groups: JointGroup[];
  /** Poses per second. */
  fps: number;
}

const worst = (...flows: Flow[]): Flow =>
  flows.includes('shut') ? 'shut' : flows.includes('wait') ? 'wait' : 'open';

/** The poses' rate, rounded to two digits as the limits are: a 15 fps camera delivers 14.9. */
class Rate {
  private times: number[] = [];

  /** Poses per second, or 0 when the last frame stands alone. */
  push(t: number): number {
    if (t - (this.times.at(-1) ?? t) > RATE_BREAK) this.times = [];
    this.times.push(t);
    while (this.times.length > RATE_INTERVALS + 1 && this.times[0] < t - RATE_MS) {
      this.times.shift();
    }
    const n = this.times.length - 1;
    return n === 0 ? 0 : Number(((1000 * n) / (t - this.times[0])).toPrecision(2));
  }
}

/** Shuts at once when the input turns bad, and opens after it has been good for RESUME_MS. */
class Latch {
  private bad = false;
  private since: number | null = null;

  flow(good: boolean, t: number): Flow {
    if (!good) {
      this.bad = true;
      this.since = null;
      return 'shut';
    }
    if (!this.bad) return 'open';
    this.since ??= t;
    if (t - this.since < RESUME_MS) return 'wait';
    this.bad = false;
    return 'open';
  }
}

/** Shuts when joints have been out of sight for POSE_GAP: the model loses one for a picture or
 *  two all the time, and what is finished then waits. */
class Sight {
  private lostAt: number | null = null;

  flow(seen: boolean, t: number): Flow {
    if (seen) this.lostAt = null;
    else this.lostAt ??= t;
    return this.lostAt === null ? 'open' : t - this.lostAt < POSE_GAP ? 'wait' : 'shut';
  }
}

/** Follows every bone's length. A bone is off by a limit when most of its pictures are (their
 *  median is), and a joint when all the bones that meet in it are. */
class Jitter {
  private bones = BONES.map(([a, b]) => ({ a, b, first: NaN, middle: NaN,
    jumps: [] as Array<{ t: number; by: number }> }));

  push(f: PoseFrame | null, t: number): void {
    for (const bone of this.bones) {
      while (bone.jumps.length > 0 && bone.jumps[0].t <= t - JITTER_MS) bone.jumps.shift();
      const [a, b] = [f?.world[bone.a], f?.world[bone.b]];
      const seen = a && b && Math.min(visibility(a), visibility(b)) >= SEEN_VISIBILITY;
      const now = seen ? dist(a, b) : NaN;
      const by = Math.abs(bone.middle - (bone.first + now) / 2);
      [bone.first, bone.middle] = [bone.middle, now];
      // Three pictures in a row: one unseen joint leaves NaN behind.
      if (!Number.isNaN(by)) bone.jumps.push({ t, by });
    }
  }

  /** The joint groups that jump by `limit` metres. */
  groups(limit: number): Set<JointGroup> {
    const steady = new Set<number>();
    const jumpy = new Set<number>();
    for (const { a, b, jumps } of this.bones) {
      if (jumps.length < JITTER_FRAMES) continue;
      let far = 0;
      for (const j of jumps) if (j.by >= limit) far++;
      for (const joint of [a, b]) (far * 2 > jumps.length ? jumpy : steady).add(joint);
    }
    if (jumpy.size === 0) return new Set();
    return new Set(GROUPS.filter((g) =>
      JOINT_GROUPS[g].some((j) => jumpy.has(j) && !steady.has(j))));
  }
}

interface Lane {
  sight: Sight;
  extra: Sight;
  punch: Latch;
  steady: Latch;
  reps: Latch;
  cues: Latch;
  pause: Pause | null;
}
const fresh = () => Object.fromEntries(EXERCISES.map((ex) => [ex, {
  sight: new Sight(), extra: new Sight(), punch: new Latch(), steady: new Latch(),
  reps: new Latch(), cues: new Latch(), pause: null,
}])) as unknown as Record<Exercise, Lane>;

/** Judges the input of every exercise, frame by frame, and limits the recovery prompts. */
export class QualityGate {
  private rate = new Rate();
  private jitter = new Jitter();
  private lanes = fresh();
  private last = -Infinity;
  /** The pause being shown or about to be, and since when it holds. */
  private current: { key: string; since: number } | null = null;
  private lastPrompt = -Infinity;

  /** `limits: false` leaves the pose rate out: how the accuracy behind the limits is measured. */
  constructor(private readonly limits = true) {}

  /**
   * `f` is the pose as the model returned it, before the filter. The verdicts are those of
   * `only`: the lanes are independent, so a coach that runs one exercise judges only its lane.
   */
  update(f: PoseFrame | null, t: number, only: readonly Exercise[] = EXERCISES):
    Record<Exercise, Verdict> {
    if (t < this.last) {
      // Another source, whose clock starts again.
      this.rate = new Rate();
      this.jitter = new Jitter();
      this.lanes = fresh();
      this.current = null;
      this.lastPrompt = -Infinity;
    }
    this.last = t;
    const fps = this.rate.push(t);
    this.jitter.push(f, t);
    const unsteady = this.jitter.groups(JITTER_MAX);
    // Groups that jump further are among those that jump at all.
    const wild = unsteady.size > 0 ? this.jitter.groups(JITTER_PUNCH) : unsteady;
    const world = f?.world ?? [];
    return Object.fromEntries(only.map((ex) => {
      const lane = this.lanes[ex];
      const among = (groups: Set<JointGroup>) => NEEDS[ex].map(([g]) => g)
        .filter((g) => groups.has(g));
      const unseen = uncountable(world, ex);
      const read = NEEDS[ex].filter(([, , , cues]) => cues).map(([g]) => g);
      const unjudged = read.length ? missingIn(world, ex).filter((g) => read.includes(g)) : [];
      const jumpy = ex === 'shadowbox' ? among(wild) : [];
      const shaky = among(unsteady);
      const enough = (min: Record<Exercise, number>) => !this.limits || fps >= min[ex];
      // A frame on its own says nothing about the rate, so it is no reason to wait afterwards.
      const limit = (latch: Latch, min: Record<Exercise, number>): Flow =>
        this.limits && fps === 0 ? 'shut' : latch.flow(enough(min), t);
      const reps = worst(lane.sight.flow(unseen.length === 0, t),
        lane.punch.flow(jumpy.length === 0, t), limit(lane.reps, COUNT_MIN_FPS));
      const cues = worst(reps, lane.steady.flow(shaky.length === 0, t),
        limit(lane.cues, CUES_MIN_FPS));
      const extra = worst(cues, lane.extra.flow(unjudged.length === 0, t));
      const reasons: Array<readonly [Pause['why'], boolean, JointGroup[]]> = [
        ['unseen', unseen.length > 0, unseen], ['jumpy', jumpy.length > 0, jumpy],
        ['slow', !enough(COUNT_MIN_FPS), []], ['fewer', !enough(CUES_MIN_FPS), []],
        ['unsteady', shaky.length > 0, shaky], ['unjudged', unjudged.length > 0, unjudged],
      ];
      const i = reasons.findIndex(([, holds]) => holds);
      lane.pause = i < 0 ? null
        : { exercise: ex, why: reasons[i][0], counting: i > 2, groups: reasons[i][2], fps };
      return [ex, { reps, cues, extra, first: fps === 0 }];
    })) as Record<Exercise, Verdict>;
  }

  /** Why the exercise is paused, once that has lasted PAUSE_SHOWN; null while it is not. */
  pause(ex: Exercise | null, t: number): Pause | null {
    const p = ex && this.lanes[ex].pause;
    if (!p) {
      this.current = null;
      return null;
    }
    const key = `${p.exercise} ${p.why}`;
    if (this.current?.key !== key) this.current = { key, since: t };
    return t - this.current.since >= PAUSE_SHOWN ? p : null;
  }

  /** Whether a recovery prompt may play now; it then counts as played. */
  prompt(t: number): boolean {
    if (t - this.lastPrompt < PROMPT_EVERY) return false;
    this.lastPrompt = t;
    return true;
  }
}

/** What one analyser added while its input was not good: taken off its totals, with the events
 *  that still wait to be counted. */
export class Ledger<E> {
  private off: Record<string, number> = {};
  private waiting: Array<{ events: E[]; gained: Record<string, number> }> = [];

  /** Passes the events that count now. `gained` is what the totals grew by in this frame. */
  take(flow: Flow, events: E[], gained: () => Record<string, number>): E[] {
    if (flow === 'open') {
      const late = this.waiting.flatMap((w) => w.events);
      for (const w of this.waiting) this.add(w.gained, -1);
      this.waiting = [];
      return [...late, ...events];
    }
    const more = gained();
    this.add(more, 1);
    if (flow === 'shut') this.waiting = [];
    else this.waiting.push({ events, gained: more });
    return [];
  }

  /** The totals without what was dropped or still waits. */
  net<T extends Record<string, number>>(totals: T): T {
    return Object.fromEntries(Object.entries(totals).map(([k, v]) =>
      [k, v - (this.off[k] ?? 0)])) as T;
  }

  private add(gained: Record<string, number>, sign: number): void {
    for (const [k, v] of Object.entries(gained)) this.off[k] = (this.off[k] ?? 0) + sign * v;
  }
}
