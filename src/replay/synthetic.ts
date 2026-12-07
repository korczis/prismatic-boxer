// Synthetic evaluation: a scenario of the Synthetic Athlete Engine run through the virtual
// observer into the coach the app ships, compared action by action with the ground truth the
// engine knows by construction. It extends the replay harness (a scenario becomes a trace the
// same scorer reads) and never stands for real-world accuracy: every report says `synthetic`.
import { Coach, type CoachEvent } from '../analysis/coach';
import {
  observe, sample, toPoseFrame, type CompiledScenario, type ObserverSpec, type TruthAction,
} from '../athlete';
import type { Exercise, PoseFrame } from '../vision/types';
import { replay, type ReplaySession } from './score';
import { record, type Trace, type TraceLabel } from './trace';

/** How long after a true action ends a recognised one may still be it (ms): the analysers
 *  confirm a rep at the top and a punch on its way back. */
export const MATCH_SLACK_MS = 600;

/** The recogniser's word for a true action (a jab and a cross are both straights). */
export const RECOGNISED_AS: Readonly<Record<string, readonly string[]>> = {
  jab: ['straight'], cross: ['straight'], hook: ['hook'], uppercut: ['uppercut'],
  bodyHook: ['bodyHook'], bodyUppercut: ['bodyUppercut'], overhand: ['overhand'],
  bodyJab: ['bodyStraight'], bodyCross: ['bodyStraight'],
  lungeLeft: ['left'], lungeRight: ['right'], heldS: ['heldS'],
  rep: ['rep'], circle: ['forward', 'backward'],
};

export interface SyntheticFrame {
  t: number;
  frame: PoseFrame | null;
  dropped: boolean;
  hidden: number;
}

/** Every frame of a scenario at `fps`, observed. A dropped one is kept, marked, with no frame:
 *  the consumer skips it, as the app never hears of a frame the camera lost. */
export function observeScenario(
  c: CompiledScenario, observer: ObserverSpec = c.scenario.observer, fps = 30,
): SyntheticFrame[] {
  const out: SyntheticFrame[] = [];
  for (let i = 0; (i * 1000) / fps < c.duration; i++) {
    const t = (i * 1000) / fps;
    const o = observe(sample(c, t), observer, c.scenario.seed);
    out.push({ t, frame: toPoseFrame(o), dropped: o.quality.dropped,
      hidden: o.quality.hidden.length });
  }
  return out;
}

/** The truth as trace labels: a stretch per run of counted actions of one exercise, and
 *  negative stretches between them, so the replay scorer reads a scenario like a recording. */
export function truthLabels(c: CompiledScenario): TraceLabel[] {
  const counted = c.actions.filter((a) => a.countAt !== null && a.exercise !== null);
  const labels: TraceLabel[] = [];
  let at = 0;
  for (const a of counted) {
    const last = labels[labels.length - 1];
    if (last && last.exercise === a.exercise && a.at - last.to < 2000) {
      last.to = a.end;
      last.count += 1;
      at = a.end;
      continue;
    }
    if (a.at > at) labels.push({ exercise: null, from: at, to: a.at, count: 0 });
    labels.push({ exercise: a.exercise, from: a.at, to: a.end, count: 1 });
    at = a.end;
  }
  const end = labels[labels.length - 1]?.to ?? 0;
  if (c.duration > end) labels.push({ exercise: null, from: end, to: c.duration, count: 0 });
  return labels;
}

/** A scenario as a landmark trace, labelled with its truth: what scripts/replay.mjs scores. */
export function scenarioTrace(
  c: CompiledScenario, observer: ObserverSpec = c.scenario.observer, fps = 30,
): Trace {
  // A lost frame never reaches the app: it is missing from the trace, not a frame of nobody.
  return record({ source: 'synthetic', name: c.scenario.id, fps, labels: truthLabels(c) },
    observeScenario(c, observer, fps).filter((f) => !f.dropped));
}

export interface Recognised {
  t: number;
  exercise: Exercise;
  label: string;
  technique?: string;
}

export interface Comparison {
  synthetic: true;
  hash: string;
  /** The counted true actions. */
  generated: TruthAction[];
  recognised: Recognised[];
  matched: Array<{ truth: TruthAction; recognised: Recognised; agrees: boolean }>;
  missed: TruthAction[];
  extra: Recognised[];
  sessions: ReplaySession[];
  /** Sessions the coach opened where the truth has nothing of their exercise. */
  falseStarts: number;
  frames: { total: number; dropped: number; withHidden: number };
}

/** Runs a scenario through the coach and compares what it recognised with what was done. */
export function compareScenario(
  c: CompiledScenario, observer: ObserverSpec = c.scenario.observer, fps = 30,
): Comparison {
  const frames = observeScenario(c, observer, fps);
  const coach = new Coach();
  const recognised: Recognised[] = [];
  const take = (es: CoachEvent[]) => {
    for (const e of es) {
      if (e.type === 'action') {
        recognised.push({ t: e.t, exercise: e.exercise, label: e.label,
          ...(e.technique ? { technique: e.technique } : {}) });
      }
    }
  };
  for (const f of frames) if (!f.dropped) take(coach.update(f.frame, f.t));
  const generated = c.actions.filter((a) => a.countAt !== null);
  const { matched, missed, extra } = matchActions(generated, recognised);
  const sessions = replay(scenarioTrace(c, observer, fps));
  const falseStarts = sessions.filter((s) => !generated.some((a) => a.exercise === s.exercise
    && a.at < s.to && s.from < a.end + MATCH_SLACK_MS)).length;
  return {
    synthetic: true,
    hash: c.hash,
    generated,
    recognised,
    matched,
    missed,
    extra,
    sessions,
    falseStarts,
    frames: { total: frames.length, dropped: frames.filter((f) => f.dropped).length,
      withHidden: frames.filter((f) => f.hidden > 0).length },
  };
}

/**
 * Pairs each recognised action with the earliest unpaired true one of its exercise whose window
 * [at, end + MATCH_SLACK_MS] holds it; what is left on either side is missed or extra.
 */
export function matchActions(generated: readonly TruthAction[], recognised: readonly Recognised[]):
  Pick<Comparison, 'matched' | 'missed' | 'extra'> {
  const free = [...generated];
  const matched: Comparison['matched'] = [];
  const extra: Recognised[] = [];
  for (const r of recognised) {
    const i = free.findIndex((a) => a.exercise === r.exercise && r.t >= a.at
      && r.t <= a.end + MATCH_SLACK_MS);
    if (i < 0) {
      extra.push(r);
      continue;
    }
    const [truth] = free.splice(i, 1);
    matched.push({ truth, recognised: r,
      agrees: (RECOGNISED_AS[truth.action] ?? []).includes(r.label) });
  }
  return { matched, missed: free, extra };
}
