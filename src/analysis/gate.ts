import {
  GROUPS, JOINT_GROUPS, missingIn, NEEDS, SEEN_VISIBILITY, type JointGroup,
} from '../vision/framing';
import { BONES, EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { POSE_GAP } from './body';
import { dist, visibility } from './geometry';

/**
 * The quality gate in front of the analysers (roadmap R04): whether the input is good enough to
 * count an exercise and to correct it. It scores the visibility and the jitter of the joints the
 * exercise needs (framing.ts NEEDS, the only list of them) and the rate the poses come at.
 */

/** The slowest rate (poses per second) an exercise is corrected at: below it, cues are invented.
 *  Measured on the replay corpus (src/replay/rates.ts), and a test holds them to it. */
export const CUE_MIN_FPS: Record<Exercise, number> = {
  armCircles: 1.5, pushups: 15, shadowbox: 15, squats: 8, lunges: 8, jumpingJacks: 8, plank: 2,
};
/** The slowest rate (poses per second) an exercise is counted at. A low rate loses reps long
 *  before it invents them, so counting goes on below the cue limit. */
export const REP_MIN_FPS: Record<Exercise, number> = {
  armCircles: 1.5, pushups: 10, shadowbox: 8, squats: 8, lunges: 8, jumpingJacks: 8, plank: 2,
};
/** The stretch (ms) the pose rate is averaged over, and the fewest intervals in it. */
export const RATE_MS = 2000;
export const RATE_INTERVALS = 4; // frames
/** A pause between two frames (ms) that is a break, no rate: the model starting, a hidden tab. */
export const RATE_BREAK = 2000;
/** How long (ms) the input must be good again before counting goes on. Reps finished meanwhile
 *  wait, and count once it has. */
export const RESUME_MS = 1000;
/** Jitter (m) from which a joint is unreliable: how far the length of its bones, which no
 *  movement changes, jumps from one picture to the next (median). */
export const JITTER_MAX = 0.06;
/** The stretch (ms) jitter is judged over, and the fewest pictures in it: a slower camera sees
 *  the model's own error change with the pose, not jitter. */
export const JITTER_MS = 2000;
export const JITTER_FRAMES = 15; // frames
/** How long (ms) a pause lasts before the person is told, and the least time between prompts. */
export const PAUSE_SHOWN = 1000;
export const PROMPT_EVERY = 10000;

/** What happens to what an analyser adds: it counts, it waits for the input to prove good, or it
 *  is dropped. */
export type Flow = 'open' | 'wait' | 'shut';

export interface Verdict {
  reps: Flow;
  cues: Flow;
}

/** Why counting (or, for `fewer`, only correcting) an exercise is paused. */
export interface Pause {
  exercise: Exercise;
  why: 'unseen' | 'jumpy' | 'slow' | 'fewer';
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

/** Follows every bone's length; a joint jumps when all the bones that meet in it do. A bone does
 *  when most of its pictures are off by JITTER_MAX: their median is. */
class Jitter {
  private bones = BONES.map(([a, b]) => ({ a, b, first: NaN, middle: NaN, far: 0,
    seen: [] as Array<{ t: number; far: boolean }> }));

  push(f: PoseFrame | null, t: number): void {
    for (const bone of this.bones) {
      while (bone.seen.length > 0 && bone.seen[0].t <= t - JITTER_MS) {
        if (bone.seen.shift()!.far) bone.far--;
      }
      const [a, b] = [f?.world[bone.a], f?.world[bone.b]];
      const sure = a && b && Math.min(visibility(a), visibility(b)) >= SEEN_VISIBILITY;
      const now = sure ? dist(a, b) : NaN;
      const by = Math.abs(bone.middle - (bone.first + now) / 2);
      [bone.first, bone.middle] = [bone.middle, now];
      // Three pictures in a row: one unseen joint leaves NaN behind.
      if (Number.isNaN(by)) continue;
      const far = by >= JITTER_MAX;
      bone.seen.push({ t, far });
      if (far) bone.far++;
    }
  }

  /** The joint groups that jump. */
  groups(): Set<JointGroup> {
    const steady = new Set<number>();
    const jumpy = new Set<number>();
    for (const { a, b, seen, far } of this.bones) {
      if (seen.length < JITTER_FRAMES) continue;
      for (const joint of [a, b]) (far * 2 > seen.length ? jumpy : steady).add(joint);
    }
    if (jumpy.size === 0) return new Set();
    return new Set(GROUPS.filter((g) =>
      JOINT_GROUPS[g].some((j) => jumpy.has(j) && !steady.has(j))));
  }
}

const fresh = () => Object.fromEntries(EXERCISES.map((ex) => [ex, {
  reps: new Latch(), cues: new Latch(), steady: new Latch(), lostAt: null, pause: null,
}])) as Record<Exercise, {
  reps: Latch; cues: Latch; steady: Latch; lostAt: number | null; pause: Pause | null;
}>;

/** Judges the input of every exercise, frame by frame, and limits the recovery prompts. */
export class QualityGate {
  private rate = new Rate();
  private jitter = new Jitter();
  private lanes = fresh();
  private last = -Infinity;
  /** The pause being shown or about to be, and since when it holds. */
  private current: { key: string; since: number } | null = null;
  private lastPrompt = -Infinity;

  /** `limits: false` leaves the pose rate out: how the rate limits themselves are measured. */
  constructor(private readonly limits = true) {}

  /** `f` is the pose as the model returned it, before the filter. */
  update(f: PoseFrame | null, t: number): Record<Exercise, Verdict> {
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
    const jumping = this.jitter.groups();
    return Object.fromEntries(EXERCISES.map((ex) => {
      const lane = this.lanes[ex];
      const unseen = missingIn(f?.world ?? [], ex);
      const jumpy = NEEDS[ex].map(([g]) => g).filter((g) => jumping.has(g));
      if (unseen.length === 0) lane.lostAt = null;
      else lane.lostAt ??= t;
      // The model loses a joint for a picture or two all the time: such a rep waits.
      const seen: Flow = lane.lostAt === null ? 'open'
        : t - lane.lostAt < POSE_GAP ? 'wait' : 'shut';
      const body = worst(seen, lane.steady.flow(jumpy.length === 0, t));
      const enough = (min: Record<Exercise, number>) => !this.limits || fps >= min[ex];
      // A frame on its own says nothing about the rate, so it is no reason to wait afterwards.
      const limit = (latch: Latch, min: Record<Exercise, number>): Flow =>
        this.limits && fps === 0 ? 'shut' : latch.flow(enough(min), t);
      const reps = worst(body, limit(lane.reps, REP_MIN_FPS));
      const cues = worst(reps, limit(lane.cues, CUE_MIN_FPS));
      const why = unseen.length ? 'unseen' : jumpy.length ? 'jumpy'
        : !enough(REP_MIN_FPS) ? 'slow' : !enough(CUE_MIN_FPS) ? 'fewer' : null;
      lane.pause = why && { exercise: ex, why, fps,
        groups: why === 'unseen' ? unseen : why === 'jumpy' ? jumpy : [] };
      return [ex, { reps, cues }];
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
