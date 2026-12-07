import type { Exercise } from '../vision/types';
import { totalsOf } from './totals';
import { COUNTS_REPS, type Block, type Cue, type Phase, type Totals } from './types';

export type RunStatus = 'running' | 'paused' | 'finished' | 'abandoned';

/** A phase that is over, with the time it took (clamped to its planned length). */
export interface PhaseLog {
  index: number;
  startedAt: number;
  endedAt: number;
  elapsedMs: number;
  reps?: number;
}

/** Everything a run needs to continue after a reload; plain JSON. */
export interface RunState {
  version: 1;
  runId: string;
  routineId?: string;
  phases: Phase[];
  /** Index of the current phase; phases.length once the last phase is over. */
  index: number;
  /** Wall-clock start of the run and of the current phase (epoch ms). */
  startedAt: number;
  phaseStartedAt: number;
  pausedAt: number | null;
  /** Time the current phase spent paused. */
  pausedMs: number;
  log: PhaseLog[];
  /** Reps counted per phase index. */
  reps: Record<number, number>;
  status: RunStatus;
  /** Open-ended phases already confirmed: a second confirmation of one is ignored. */
  confirmed: number[];
  /** Recognition details per exercise, merged into its block (camera counts, faults). */
  notes?: Partial<Record<Exercise, Note>>;
  /** The last moment the page that ran this was alive (each tick); see restoreState. */
  lastSeenAt?: number;
}

/** A draft not seen for longer than this was left: it comes back paused where it was left. */
export const RESTORE_GAP_MS = 120_000;

/**
 * A clock for one session: wall time where it starts, then measured by the monotonic clock, so
 * a wall clock set backwards (or forwards) mid-run neither freezes nor skips the timer. Wall
 * time anchors it, so the timestamps it gives are still comparable with a saved draft's.
 */
export function sessionClock(
  wall: () => number = Date.now,
  mono: () => number = () => performance.now(),
): () => number {
  const w0 = wall();
  const m0 = mono();
  return () => w0 + (mono() - m0);
}

/**
 * The state to continue a draft with. A tab reloaded a moment ago continues where the timer
 * is now; a draft left for longer than RESTORE_GAP_MS (the tab was closed, the phone slept)
 * does not credit the hours it lay there as work: it comes back paused at the moment it was
 * last seen, and the person resumes it explicitly.
 */
export function restoreState(state: RunState, now: number): RunState {
  const seen = state.lastSeenAt;
  if (state.status !== 'running' || seen === undefined || now - seen <= RESTORE_GAP_MS) {
    return state;
  }
  const r = new Runner(state.phases, { state, now: () => seen });
  r.tick(seen);
  r.pause(seen);
  return r.state;
}

export interface Note {
  detail?: Record<string, number>;
  faults?: Record<string, number>;
}

export interface RunnerOptions {
  now?: () => number;
  runId?: string;
  routineId?: string;
  state?: RunState;
}

export const cueOf = (p: Phase): Cue => {
  if (p.kind === 'work') return p.direction === 'backward' ? 'turn' : 'start';
  return p.kind;
};

const newId = (): string =>
  globalThis.crypto?.randomUUID?.()
  ?? `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/**
 * Walks a programme on the wall clock. Time is derived from timestamps, never from counting
 * ticks, so a hidden tab, a reload or a slow device lands in the right phase; a clock that
 * jumps backwards yields no negative time, and paused time is never work.
 */
export class Runner {
  private s: RunState;
  private readonly now: () => number;

  constructor(phases: Phase[], opts: RunnerOptions = {}) {
    this.now = opts.now ?? sessionClock();
    if (opts.state) {
      this.s = structuredClone(opts.state);
      return;
    }
    const t = this.now();
    this.s = {
      version: 1,
      runId: opts.runId ?? newId(),
      ...(opts.routineId ? { routineId: opts.routineId } : {}),
      phases,
      index: 0,
      startedAt: t,
      phaseStartedAt: t,
      pausedAt: null,
      pausedMs: 0,
      log: [],
      reps: {},
      status: phases.length ? 'running' : 'finished',
      confirmed: [],
    };
  }

  get state(): RunState {
    return structuredClone(this.s);
  }

  get done(): boolean {
    return this.s.status === 'finished' || this.s.status === 'abandoned';
  }

  /** Time spent in the current phase, never negative, never past its planned length. */
  private elapsed(now: number): number {
    const p = this.s.phases[this.s.index];
    if (!p || this.done) return 0;
    const until = this.s.pausedAt ?? now;
    const ms = Math.max(0, until - this.s.phaseStartedAt - this.s.pausedMs);
    return p.durationS === null ? ms : Math.min(ms, p.durationS * 1000);
  }

  current(now: number = this.now()): {
    phase: Phase;
    elapsedMs: number;
    remainingMs: number | null;
  } {
    const phase = this.s.phases[Math.min(this.s.index, this.s.phases.length - 1)];
    const elapsedMs = this.elapsed(now);
    const remainingMs = phase.durationS === null || this.done
      ? null
      : Math.max(0, phase.durationS * 1000 - elapsedMs);
    return { phase, elapsedMs, remainingMs };
  }

  /** Advances past every timed phase that is over; returns one cue for where it lands. */
  tick(now: number = this.now()): Cue | null {
    this.s.lastSeenAt = now;
    if (this.s.status !== 'running') return null;
    if (!this.catchUp(now)) return null;
    return this.done ? 'done' : cueOf(this.s.phases[this.s.index]);
  }

  /** Moves past every timed phase that ended by `until`; whether anything moved. */
  private catchUp(until: number): boolean {
    let moved = false;
    while (!this.done) {
      const p = this.s.phases[this.s.index];
      if (p.durationS === null) break;
      const end = this.s.phaseStartedAt + this.s.pausedMs + p.durationS * 1000;
      if (until < end) break;
      this.advance(p.durationS * 1000, end);
      moved = true;
    }
    return moved;
  }

  /**
   * Ends the current open-ended phase (a push-up set, the wait between exercises). Pass the
   * index the person saw, so a double tap cannot confirm the next phase as well.
   */
  confirm(now: number = this.now(), index: number = this.s.index): Cue | null {
    if (this.done || index !== this.s.index) return null;
    const p = this.s.phases[this.s.index];
    if (p.durationS !== null || this.s.confirmed.includes(p.index)) return null;
    this.s.confirmed.push(p.index);
    if (this.s.pausedAt !== null) this.resume(now);
    this.advance(this.elapsed(now), Math.max(now, this.s.phaseStartedAt));
    return this.done ? 'done' : cueOf(this.s.phases[this.s.index]);
  }

  private advance(elapsedMs: number, endedAt: number): void {
    const i = this.s.index;
    const reps = this.s.reps[i];
    this.s.log.push({
      index: i,
      startedAt: this.s.phaseStartedAt,
      endedAt,
      elapsedMs,
      ...(reps !== undefined ? { reps } : {}),
    });
    this.s.index = i + 1;
    this.s.phaseStartedAt = endedAt;
    this.s.pausedMs = 0;
    if (this.s.index >= this.s.phases.length) this.s.status = 'finished';
  }

  addRep(n = 1): void {
    if (this.done) return;
    this.setReps(this.s.index, (this.s.reps[this.s.index] ?? 0) + n);
  }

  setReps(phaseIndex: number, n: number): void {
    this.s.reps[phaseIndex] = Math.max(0, Math.round(n));
    const logged = this.s.log.find((l) => l.index === phaseIndex);
    if (logged) logged.reps = this.s.reps[phaseIndex];
  }

  /** Recognition details for an exercise's block (camera counts and form faults). */
  annotate(exercise: Exercise, note: Note): void {
    this.s.notes = { ...this.s.notes, [exercise]: note };
  }

  pause(now: number = this.now()): void {
    if (this.s.status !== 'running') return;
    // Phases that ended while nobody ticked (a hidden tab) are over before the pause begins.
    this.catchUp(now);
    if (this.done) return;
    this.s.pausedAt = now;
    this.s.status = 'paused';
  }

  resume(now: number = this.now()): void {
    if (this.s.status !== 'paused' || this.s.pausedAt === null) return;
    this.s.pausedMs += Math.max(0, now - this.s.pausedAt);
    this.s.pausedAt = null;
    this.s.status = 'running';
  }

  /** Ends the run now and keeps what was done, including a partly done timed phase. */
  finish(now: number = this.now()): Block[] {
    if (!this.done) {
      // A paused run's clock stopped at the pause: phases that ended before it are over.
      this.catchUp(this.s.pausedAt ?? now);
      if (!this.done) {
        const ms = this.elapsed(now);
        this.s.pausedAt = null;
        this.advance(ms, Math.max(now, this.s.phaseStartedAt));
        this.s.status = 'finished';
      }
    }
    return this.blocks(now);
  }

  /** Leaves the run without a record. */
  abandon(): void {
    this.s.status = 'abandoned';
  }

  /**
   * What each exercise contributed so far. Rest counts only when a later work phase of the
   * same exercise began (rest after the last round is no rest); countdowns and waits never.
   */
  blocks(now: number = this.now()): Block[] {
    const spans = new Map<number, number>();
    for (const l of this.s.log) spans.set(l.index, l.elapsedMs);
    if (!this.done) spans.set(this.s.index, this.elapsed(now));
    const blocks = new Map<Exercise, Block>();
    const pendingRest = new Map<Exercise, number>();
    // A set counts once it is complete: every timed work phase of it ran its full length (both
    // arm-circle directions make one set) and every open-ended one (a push-up set) was confirmed.
    const complete = (p: Phase) => (p.durationS === null
      ? this.s.confirmed.includes(p.index)
      : (spans.get(p.index) ?? 0) >= p.durationS * 1000);
    const setDone = (ex: Exercise, set: number) => this.s.phases
      .filter((q) => q.exercise === ex && q.kind === 'work' && q.set === set)
      .every(complete);
    const sets = new Map<Exercise, Set<number>>();
    for (const [index, ms] of [...spans].sort((a, b) => a[0] - b[0])) {
      const p = this.s.phases[index];
      if (p.kind === 'rest') {
        pendingRest.set(p.exercise, (pendingRest.get(p.exercise) ?? 0) + ms);
        continue;
      }
      if (p.kind !== 'work') continue;
      const reps = this.s.reps[index];
      const b = blocks.get(p.exercise) ?? {
        exercise: p.exercise,
        sets: 0,
        workMs: p.measured ? 0 : null,
        restMs: 0,
        reps: COUNTS_REPS.includes(p.exercise) ? 0 : null,
      };
      blocks.set(p.exercise, b);
      if (b.workMs !== null) b.workMs += ms;
      if (reps !== undefined) b.reps = (b.reps ?? 0) + reps;
      b.restMs += pendingRest.get(p.exercise) ?? 0;
      pendingRest.delete(p.exercise);
      const done = sets.get(p.exercise) ?? new Set<number>();
      if (setDone(p.exercise, p.set)) done.add(p.set);
      sets.set(p.exercise, done);
      b.sets = done.size;
    }
    return [...blocks.values()].map((b) => {
      const note = this.s.notes?.[b.exercise];
      return {
        ...b,
        ...(note?.detail ? { detail: note.detail } : {}),
        ...(note?.faults ? { faults: note.faults } : {}),
      };
    });
  }

  totals(now: number = this.now()): Totals {
    return totalsOf(this.blocks(now));
  }
}
