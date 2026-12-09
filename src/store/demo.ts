import { Coach, type Fault, type SessionSummary } from '../analysis/coach';
import { QualityGate } from '../analysis/gate';
import { METRICS } from '../biomech/metrics';
import { EMPTY } from '../biomech/telemetry';
import { pose, type Motion, type Segment } from '../demo/synth';
import { FAULT_GUIDES, faultsOf, GUIDES } from '../guides/catalogue';
import { createTsBiomech } from '../kernel/biomech';
import { scriptFailure } from '../kernel/scripts';
import { countsReps, EXERCISES, type Exercise } from '../vision/types';
import { totalsOf } from '../workout/totals';
import {
  COUNTS_REPS, DEFAULT_SETTINGS, type Block, type ExerciseSettings,
} from '../workout/types';
import { isSummary } from './analyses';
import { dayKey, hashSession, type NewSession } from './journal';
import type { Session } from './types';

/**
 * The demo journal: weeks of trainings of the synthetic athlete, for the analyses page to show
 * before a person has a journal of their own. Every block is what the coach and the
 * biomechanics kernel recorded while the athlete performed the exercise's guide motion (or the
 * motion of one of its faults), scaled from session to session by a seeded generator; the same
 * day and seed always give the same journal. It is labelled `demo` and is never written to the
 * journal unless the person asks for it.
 */

/** How long each template run of the athlete lasts (ms), and its frame rate. */
export const TEMPLATE_MS = 12000;
const FPS = 30;
/** Weeks of demo history, ending today. */
export const DEMO_WEEKS = 8;
export const DEMO_SEED = 20261207;

export interface Template {
  exercise: Exercise;
  /** The fault the motion shows, or null for the guide's good form. */
  fault: Fault | null;
  summary: SessionSummary;
  biomech: Record<string, number>;
}

/** Mulberry32: a small seeded generator, uniform in [0, 1). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One run of the athlete through `motion`, watched by a fixed-mode coach and the kernel. The
 * coach runs `alone` (only this exercise's analyser and gate lane), which counts the same and
 * keeps the demo's wait short; `alone: false` is the whole coach, which tests compare it with.
 */
export function runTemplate(exercise: Exercise, motion: Motion, fault: Fault | null,
  alone = true): Template {
  const coach = new Coach(exercise, {}, new QualityGate(), alone);
  const kernel = createTsBiomech();
  coach.begin(0);
  for (let t = 0; t < TEMPLATE_MS; t += 1000 / FPS) {
    const f = pose(motion, t, t);
    coach.update(f, t);
    if (f) kernel.step(f);
  }
  const end = coach.stop(TEMPLATE_MS).find((e) => e.type === 'end');
  // untested: a fixed-mode coach always closes the session it began
  if (!end || end.type !== 'end') throw new Error(`no session for ${exercise}`);
  const tel = { ...EMPTY, boxing: exercise === 'shadowbox' ? 1 : 0 };
  const biomech: Record<string, number> = {};
  for (const m of METRICS.filter(isSummary)) {
    const sides = (m.sided ? [0, 1] : [0]).map((s) => m.value(kernel.out, s, tel))
      .filter((v): v is number => v !== null && Number.isFinite(v) && v !== 0);
    if (sides.length) biomech[m.id] = sides.reduce((a, b) => a + b, 0) / sides.length;
  }
  return { exercise, fault, summary: end.summary, biomech };
}

let cache: Template[] | null = null;
let without: string | null = null;

/** The good-form run and one run per fault whose guide has a motion, of each of `exercises`. */
export function templatesOf(exercises: readonly Exercise[]): Template[] {
  return exercises.flatMap((ex) => [
    runTemplate(ex, GUIDES[ex].motion, null),
    ...faultsOf(ex).filter((f) => FAULT_GUIDES[f].motion)
      .map((f) => runTemplate(ex, FAULT_GUIDES[f].motion!, f)),
  ]);
}

/** Every exercise's templates, run once per state of the scripts. */
export function templates(): Template[] {
  // Push-ups counted while their script was off are counted again once it runs.
  if (without !== scriptFailure()) cache = null;
  cache ??= templatesOf(EXERCISES);
  without = scriptFailure();
  return cache;
}

const round = (x: number) => Math.max(0, Math.round(x));

/** A template scaled by `k`: counts and times grow with it, the form score with `form`. */
export function scaleBlock(t: Template, k: number, form: number, sets: number): Block {
  const s = t.summary;
  // Every count, time and fault of the block grows by the same factor, so its tempo is the
  // athlete's own.
  const f = k * sets;
  const detail: Record<string, number> = {};
  for (const [key, v] of Object.entries(s.detail)) {
    // The longest hold is one set's, however many sets there are.
    detail[key] = round(v * (key === 'bestS' ? k : f));
  }
  if (s.detail.graded) detail.formPoints = round(detail.graded * Math.min(100, (s.detail
    .formPoints / s.detail.graded) * form));
  const faults: Record<string, number> = {};
  for (const [key, v] of Object.entries(s.faults)) if (v) faults[key] = Math.max(1, round(v * f));
  const biomech: Record<string, number> = {};
  for (const [key, v] of Object.entries(t.biomech)) {
    biomech[key] = Math.round(v * (0.9 + 0.2 * form) * 1000) / 1000;
  }
  // As the camera's records are (src/ui/adapters.ts): sets to a target are counted, not timed;
  // timed sets of lunges and jumping jacks are both.
  const restS = DEFAULT_SETTINGS[t.exercise as keyof ExerciseSettings]?.restS ?? 0;
  return {
    exercise: t.exercise,
    sets,
    workMs: countsReps(t.exercise) ? null : round(s.durationMs * f),
    restMs: (sets - 1) * restS * 1000,
    reps: COUNTS_REPS.includes(t.exercise) ? round(s.count * f) : null,
    detail,
    ...(Object.keys(faults).length ? { faults } : {}),
    biomech,
  };
}

/**
 * The demo journal ending `today`: about three trainings a week over DEMO_WEEKS weeks, each a
 * few of the catalogue's exercises, growing in volume and form over the weeks. Newest first,
 * like Journal.list(). `all` are the templates, when they were run elsewhere (a worker,
 * src/store/demo-client.ts); the journal is the same for the same templates.
 */
export function demoJournal(today: Date, seed = DEMO_SEED, all = templates()): Session[] {
  const rnd = seeded(seed);
  const out: Session[] = [];
  const days = DEMO_WEEKS * 7;
  for (let i = days - 1; i >= 0; i--) {
    if (rnd() > 3 / 7) continue;
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i, 7 + (i % 12));
    const progress = 1 - i / days;
    const chosen = EXERCISES.filter(() => rnd() < 0.7);
    const exercises = chosen.length ? chosen : [EXERCISES[i % EXERCISES.length]];
    const blocks = exercises.map((ex) => {
      const own = all.filter((t) => t.exercise === ex);
      // Faults fade as the athlete improves.
      const faulty = own.filter((t) => t.fault);
      const t = faulty.length && rnd() < 0.6 - 0.4 * progress
        ? faulty[Math.floor(rnd() * faulty.length)] : own[0];
      const k = 0.7 + 0.6 * progress + 0.2 * (rnd() - 0.5);
      const form = 0.75 + 0.3 * progress + 0.1 * (rnd() - 0.5);
      return scaleBlock(t, k, form, 1 + Math.floor(rnd() * 3));
    });
    const s: NewSession = {
      id: `demo-${dayKey(d)}`,
      startedAt: d.toISOString(),
      day: dayKey(d),
      source: 'demo',
      blocks,
      totals: totalsOf(blocks),
    };
    out.push({ ...s, hash: hashSession(s) });
  }
  return out.reverse();
}

/**
 * A training as a programme of the synthetic athlete, one TEMPLATE_MS segment per block: the
 * motion of the block's most frequent fault when its guide has one, else the exercise's guide
 * motion. It is what the 3D skeleton component replays for a training (an illustration of what
 * was recorded, never the person's own poses, which the journal does not keep).
 */
export function replayOf(s: Session): Segment[] {
  return s.blocks.map((b) => {
    const worst = Object.entries(b.faults ?? {}).sort((x, y) => y[1] - x[1])
      .map(([f]) => FAULT_GUIDES[f as Fault]?.motion).find(Boolean);
    return { motion: worst ?? GUIDES[b.exercise].motion, ms: TEMPLATE_MS };
  });
}
