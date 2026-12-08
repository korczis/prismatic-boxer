import { EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { ArmCircleAnalyzer, CIRCLE_TUNING, type ArmCircleEvent } from './armCircles';
import { present, torsoTilt } from './body';
import { extraCues, Ledger, QualityGate, type Pause } from './gate';
import { HIGH_KNEE_TUNING, HighKneeAnalyzer, type HighKneeEvent } from './highKnees';
import { JACK_TUNING, JumpingJackAnalyzer, type JackEvent } from './jumpingJacks';
import { LUNGE_TUNING, LungeAnalyzer, type LungeEvent } from './lunges';
import { PLANK_TUNING, PlankAnalyzer, type PlankEvent } from './plank';
import { PLANK_TILT, PUSHUP_TUNING, PushupAnalyzer, type PushupEvent } from './pushups';
import { SHADOWBOX_TUNING, ShadowboxAnalyzer, type ShadowboxEvent } from './shadowbox';
import { SQUAT_TUNING, SquatAnalyzer, type SquatEvent } from './squats';
import { techniqueOf, type PunchKind, type Stance } from './techniques';

/** How long evidence for an exercise must hold before it counts as detected (ms). */
export const DETECT_HOLD = 800;
/** How long after a squat the squats stay recognised (ms): longer than one slow rep. */
export const SQUAT_HOLD = 3500;
/** How close (ms) two squats must be to open a session: one alone is a bend to the floor. */
export const SQUAT_PAIR = 10000;
/** How long without the exercise ends an automatic session (ms). */
export const END_IDLE = 6000;
/** How long (ms) after a push-up a rest at the top, on straight arms, still belongs to the set. */
export const PUSHUP_REST = 6000;
/** How recent (ms) a lunge, a jumping jack or a high knee must be to keep its exercise detected. */
export const REP_RECENT = 3000;

export type Fault =
  | 'shallow' | 'hipsSag' | 'hipsPike'
  | 'bentArms' | 'smallCircles'
  | 'guardDown' | 'bentPunch'
  | 'shallowSquat'
  | 'lungeShallow' | 'kneeForward' | 'kneeValgus' | 'torsoLean'
  | 'armsLow' | 'feetNarrow'
  | 'kneesLow' | 'leanBack'
  | 'plankSag' | 'plankPike';

export interface SessionSummary {
  exercise: Exercise;
  startT: number;
  durationMs: number;
  /** Reps, circles or punches; seconds held for a plank. */
  count: number;
  detail: Record<string, number>;
  faults: Partial<Record<Fault, number>>;
}

export type CoachEvent =
  | { type: 'presence'; t: number; present: boolean }
  | { type: 'detected'; t: number; exercise: Exercise | null }
  | { type: 'start'; t: number; exercise: Exercise }
  | { type: 'action'; t: number; exercise: Exercise; label: string; technique?: string }
  | { type: 'fault'; t: number; exercise: Exercise; fault: Fault }
  /** A defensive move, a footwork move or a combination: recognised, never counted as a
   *  punch. */
  | { type: 'technique'; t: number; exercise: Exercise; label: string }
  /** A punch's technique score, once its fist is back in guard. */
  | { type: 'grade'; t: number; exercise: Exercise; kind: PunchKind; score: number }
  | { type: 'stance'; t: number; stance: Stance | null }
  /** Counting is paused: what to tell the person, at most once in PROMPT_EVERY. */
  | { type: 'prompt'; t: number; pause: Pause }
  | { type: 'end'; t: number; summary: SessionSummary };

/**
 * Every analyser's tunable thresholds by their constant's name, as in the source: the defaults
 * are the constants, and a laboratory may change any of them for one coach.
 */
export const TUNING = {
  ...PUSHUP_TUNING, ...CIRCLE_TUNING, ...SHADOWBOX_TUNING, ...SQUAT_TUNING,
  ...LUNGE_TUNING, ...JACK_TUNING, ...HIGH_KNEE_TUNING, ...PLANK_TUNING,
};
export type Tuning = typeof TUNING;
export type TunableName = keyof Tuning;

/** The defaults' keys with the values a tuning gives them. */
const pick = <T extends object>(defaults: T, tuning: Partial<Tuning>): T =>
  Object.fromEntries(Object.entries(defaults).map(([k, v]) =>
    [k, (tuning as Record<string, number | undefined>)[k] ?? v])) as T;

interface Counts {
  count: number;
  detail: Record<string, number>;
  faults: Partial<Record<Fault, number>>;
}

type Tally = Record<string, number>;
/** The count and its details as one record. */
const tally = (c: Counts): Tally & { count: number } => ({ ...c.detail, count: c.count });

/** An event of one analyser. */
interface Added {
  exercise: Exercise;
  e: PushupEvent | ArmCircleEvent | ShadowboxEvent | SquatEvent | LungeEvent | JackEvent
    | HighKneeEvent | PlankEvent;
}

/**
 * Runs every analyser on every frame, recognises which exercise is being done, and in automatic
 * mode opens and closes a session around it. In fixed mode the caller names the exercise and
 * ends the session with stop().
 */
export class Coach {
  readonly pushups: PushupAnalyzer;
  readonly armCircles: ArmCircleAnalyzer;
  readonly shadowbox: ShadowboxAnalyzer;
  readonly squats: SquatAnalyzer;
  readonly lunges: LungeAnalyzer;
  readonly jumpingJacks: JumpingJackAnalyzer;
  readonly highKnees: HighKneeAnalyzer;
  readonly plank: PlankAnalyzer;
  private seen = false;
  private candidate: {
    exercise: Exercise | null;
    since: number;
    base: Record<Exercise, Counts>;
  } | null = null;
  private detected: Exercise | null = null;
  private lastPunch = -Infinity;
  private lastCircle = -Infinity;
  private lastPushup = -Infinity;
  /** The last squat that belongs to a set, the last one at all, and the counts before a set. */
  private lastSquat = -Infinity;
  private lastLunge = -Infinity;
  private lastJack = -Infinity;
  private lastKnee = -Infinity;
  private anySquat = -Infinity;
  private squatBase: Counts | null = null;
  private session: {
    exercise: Exercise;
    startT: number;
    lastT: number;
    /** The last rep, circle or punch: an automatic session ends there, not when noticed. */
    lastAction: number | null;
    base: Counts;
    /** The time held before this session, and its longest unbroken hold (a plank's). */
    heldBase: number;
    bestMs: number;
    /** The time held while the elbows were last still: push-ups after a plank add nothing. */
    stillMs: number;
  } | null = null;

  /** Why the current exercise is not counted, or not corrected, right now; null when it is. */
  paused: Pause | null = null;
  /** Whether a recovery prompt may play now: not in the rest between two sets. */
  prompting = true;
  private ledgers = Object.fromEntries(EXERCISES.map((ex) => [ex, { reps: new Ledger<Added>(),
    cues: new Ledger<Added>(), extra: new Ledger<Added>(), apart: new Set<string>(extraCues(ex)),
  }])) as unknown as Record<Exercise,
    Record<'reps' | 'cues' | 'extra', Ledger<Added>> & { apart: Set<string> }>;
  /** The last exercise done while the camera was too slow to count it. */
  private tried: { exercise: Exercise; t: number } | null = null;

  /** `gate` may be a previous coach's: it knows the camera already. */
  constructor(private readonly fixed: Exercise | null = null, tuning: Partial<Tuning> = {},
    readonly gate = new QualityGate()) {
    this.pushups = new PushupAnalyzer(pick(PUSHUP_TUNING, tuning));
    this.armCircles = new ArmCircleAnalyzer(pick(CIRCLE_TUNING, tuning));
    this.shadowbox = new ShadowboxAnalyzer(pick(SHADOWBOX_TUNING, tuning));
    this.squats = new SquatAnalyzer(pick(SQUAT_TUNING, tuning));
    this.lunges = new LungeAnalyzer(pick(LUNGE_TUNING, tuning));
    this.jumpingJacks = new JumpingJackAnalyzer(pick(JACK_TUNING, tuning));
    this.highKnees = new HighKneeAnalyzer(pick(HIGH_KNEE_TUNING, tuning));
    this.plank = new PlankAnalyzer(pick(PLANK_TUNING, tuning));
  }

  get exercise(): Exercise | null {
    return this.session?.exercise ?? null;
  }

  get detectedExercise(): Exercise | null {
    return this.detected;
  }

  /** The open session's count so far: reps, circles, punches or seconds held. */
  get count(): number {
    return this.session ? this.summarise(this.session).count : 0;
  }

  /** The time held in line in the open plank session, ms. */
  get heldMs(): number {
    const s = this.session;
    return s?.exercise === 'plank' ? Math.max(0, this.plank.snapshot().heldMs - s.heldBase) : 0;
  }

  /** Opens a fixed-mode session now. */
  begin(t: number): CoachEvent[] {
    if (!this.fixed || this.session) return [];
    this.session = {
      exercise: this.fixed, startT: t, lastT: t, lastAction: null, base: this.counts(this.fixed),
      heldBase: this.plank.snapshot().heldMs, bestMs: 0, stillMs: 0,
    };
    return [{ type: 'start', t, exercise: this.fixed }];
  }

  /** `hands` is the pose before the filter, for the punches only (ShadowboxAnalyzer.update). */
  update(f: PoseFrame | null, t: number = f?.t ?? 0, hands: PoseFrame | null = f): CoachEvent[] {
    const events: CoachEvent[] = [];
    const isHere = present(f);
    if (isHere !== this.seen) {
      this.seen = isHere;
      events.push({ type: 'presence', t, present: isHere });
    }
    const raw = this.analyse(f, t, hands);
    for (const { exercise, e } of raw) {
      if (e.type === 'punch') this.lastPunch = e.t;
      if (e.type === 'circle') this.lastCircle = e.t;
      if (exercise === 'squats' && e.type === 'rep') {
        const inSet = this.session?.exercise === 'squats' || e.t - this.anySquat <= SQUAT_PAIR;
        if (inSet) this.lastSquat = e.t;
        this.anySquat = e.t;
      }
      if (exercise === 'pushups') this.lastPushup = e.t;
      // Only a whole lunge, jack or high knee opens a session: steps and raised arms look like unfinished
      // ones. In a session, an unfinished one is the exercise done badly, and keeps it open.
      const opens = (x: Exercise) => exercise === x && (e.type === 'rep' || this.detected === x);
      if (opens('lunges')) this.lastLunge = e.t;
      if (opens('jumpingJacks')) this.lastJack = e.t;
      if (opens('highKnees')) this.lastKnee = e.t;
    }
    // A lone squat is forgotten; the first of a set waits here for the second.
    if (t - this.anySquat > SQUAT_PAIR) this.squatBase = this.counts('squats');

    const evidence = isHere ? this.evidence(f, t) : null;
    if (!this.candidate || this.candidate.exercise !== evidence) {
      // Counts are measured from where the previous stretch began, so the reps or circles that
      // proved the exercise (before it was recognised) still count.
      const base = this.candidate?.base ?? this.allCounts();
      this.candidate = { exercise: evidence, since: t, base };
    } else if (this.candidate.exercise === null) {
      this.candidate.base = this.allCounts();
    }
    if (this.candidate.exercise !== this.detected && t - this.candidate.since >= DETECT_HOLD) {
      this.detected = this.candidate.exercise;
      events.push({ type: 'detected', t, exercise: this.detected });
      // The open session's own exercise, recognised again after a pause, continues it.
      if (!this.fixed && this.detected && this.detected !== this.session?.exercise) {
        if (this.session) {
          this.session.lastT = this.session.lastAction ?? this.session.lastT;
          events.push(this.close());
        }
        const exercise = this.detected;
        // A plank is proved by its own still stretch, so it counts from where that began; the
        // push-ups before it held the line too.
        const { from } = this.plank.snapshot();
        const base = exercise === 'plank' ? { count: 0, detail: {},
          faults: this.ledgers.plank.cues.net(from.faults) }
          : exercise === 'squats' && this.squatBase ? this.squatBase
            : this.candidate.base[exercise];
        this.session = { exercise, startT: this.candidate.since, lastT: t, lastAction: null, base,
          heldBase: from.heldMs, bestMs: 0, stillMs: 0 };
        // What was done until now belongs to this session or the last one, never to the next.
        this.candidate.base = this.allCounts();
        events.push({ type: 'start', t, exercise });
      }
    }

    const active = this.session?.exercise;
    for (const { exercise, e } of raw) {
      // The stance is read in guard, before the first punch has opened a session.
      if (e.type === 'stance') {
        events.push({ type: 'stance', t: e.t, stance: e.stance });
        continue;
      }
      if (exercise !== active) continue;
      if (e.type === 'fault') {
        events.push({ type: 'fault', t: e.t, exercise, fault: e.fault });
        continue;
      }
      if (e.type === 'defence' || e.type === 'combo' || e.type === 'footwork') {
        const label = e.type === 'defence' ? e.defence : e.type === 'combo' ? e.combo : e.move;
        events.push({ type: 'technique', t: e.t, exercise, label });
        continue;
      }
      if (e.type === 'grade') {
        events.push({ type: 'grade', t: e.t, exercise, kind: e.kind, score: e.score });
        continue;
      }
      const label = e.type === 'punch' ? e.kind : e.type === 'circle' ? e.direction
        : e.type === 'second' ? 'heldS' : 'side' in e ? e.side : 'rep';
      events.push({
        type: 'action', t: e.t, exercise, label,
        ...(e.type === 'punch' ? { technique: techniqueOf(e.kind, e.role).id } : {}),
      });
      this.session!.lastAction = e.t;
    }
    if (this.session?.exercise === 'plank') {
      const { runMs, still } = this.plank.snapshot();
      this.session.bestMs = Math.max(this.session.bestMs, Math.min(runMs, this.heldMs));
      if (still) this.session.stillMs = this.heldMs;
    }
    const ongoing = this.fixed || this.detected === this.session?.exercise;
    if (this.session && ongoing) this.session.lastT = t;
    const idle = this.session && t - this.session.lastT >= END_IDLE;
    if (!this.fixed && this.session && idle && !this.resumed()) {
      this.session.lastT = this.session.lastAction ?? this.session.lastT;
      events.push(this.close());
    }
    const tried = this.tried && t - this.tried.t <= REP_RECENT ? this.tried.exercise : null;
    this.paused = this.gate.pause(this.session?.exercise ?? this.detected ?? tried, t);
    if (this.paused && !this.paused.counting && this.prompting && this.gate.prompt(t)) {
      events.push({ type: 'prompt', t, pause: this.paused });
    }
    return events;
  }

  /** What the analysers add in this frame, as far as the quality gate lets it count. */
  private analyse(f: PoseFrame | null, t: number, hands: PoseFrame | null): Added[] {
    const verdicts = this.gate.update(hands, t);
    const run: Record<Exercise, () => Added['e'][]> = {
      pushups: () => this.pushups.update(f),
      armCircles: () => this.armCircles.update(f),
      shadowbox: () => this.shadowbox.update(f, hands),
      squats: () => this.squats.update(f),
      lunges: () => this.lunges.update(f),
      jumpingJacks: () => this.jumpingJacks.update(f),
      highKnees: () => this.highKnees.update(f),
      // A hold is time, not a rep under way: it stops with the input.
      plank: () => this.plank.update(
        verdicts.plank.reps === 'open' || verdicts.plank.first ? f : null),
    };
    return (Object.keys(run) as Exercise[]).flatMap((exercise) => {
      const { reps, cues, extra } = verdicts[exercise];
      const ledger = this.ledgers[exercise];
      // Only a frame that may not count needs the totals from before it.
      const before = extra === 'open' ? null : this.totals(exercise);
      const added = run[exercise]().map((e) => ({ exercise, e }));
      const gained = (of: (c: Counts) => Record<string, number>) => () => {
        const was = of(before!);
        return Object.fromEntries(Object.entries(of(this.totals(exercise)))
          .map(([k, v]) => [k, v - was[k]]));
      };
      const isCue = (x: Added, apart: boolean) =>
        x.e.type === 'fault' && ledger.apart.has(x.e.fault) === apart;
      const faults = (apart: boolean) => gained((c) => Object.fromEntries(
        Object.entries(c.faults).filter(([k]) => ledger.apart.has(k) === apart)));
      const isStance = (x: Added) => x.e.type === 'stance';
      const done = added.filter((x) => x.e.type !== 'fault' && !isStance(x));
      if (reps === 'shut' && done.length > 0) this.tried = { exercise, t };
      return [
        ...added.filter(isStance),
        ...ledger.reps.take(reps, done, gained(tally)),
        ...ledger.cues.take(cues, added.filter((x) => isCue(x, false)), faults(false)),
        ...ledger.extra.take(extra, added.filter((x) => isCue(x, true)), faults(true)),
      ];
    });
  }

  /** Ends the open session, if any. */
  stop(t: number): CoachEvent[] {
    if (!this.session) return [];
    this.session.lastT = Math.max(this.session.lastT, t);
    return [this.close()];
  }

  /**
   * Whether the open session's exercise is back after a pause, proved by new reps, circles or
   * punches. They continue the session: closing it would count them here and in the next one.
   */
  private resumed(): boolean {
    const e = this.session?.exercise;
    return !!e && this.candidate?.exercise === e
      && this.counts(e).count > this.candidate.base[e].count;
  }

  private close(): CoachEvent {
    const s = this.session!;
    const { count, detail, faults } = this.summarise(s);
    this.session = null;
    // Counted once: the same exercise again starts from here.
    if (this.candidate) this.candidate.base[s.exercise] = this.counts(s.exercise);
    // After a set, the next one again needs two squats.
    if (s.exercise === 'squats') this.lastSquat = this.anySquat = -Infinity;
    return {
      type: 'end',
      t: s.lastT,
      summary: {
        exercise: s.exercise, startT: s.startT, durationMs: s.lastT - s.startT, count, detail,
        faults,
      },
    };
  }

  /** What a session has added to its base. */
  private summarise(s: NonNullable<Coach['session']>): Counts {
    const now = this.counts(s.exercise);
    const faults: Partial<Record<Fault, number>> = {};
    for (const [k, v] of Object.entries(now.faults) as Array<[Fault, number]>) {
      const d = v - (s.base.faults[k] ?? 0);
      if (d > 0) faults[k] = d;
    }
    if (s.exercise === 'plank') {
      const ms = !this.fixed && this.detected === 'pushups' ? s.stillMs : this.heldMs;
      const [heldS, bestS] = [ms, Math.min(ms, s.bestMs)].map((x) => Math.floor(x / 1000));
      return { count: heldS, detail: { heldS, bestS }, faults };
    }
    const detail: Record<string, number> = {};
    for (const [k, v] of Object.entries(now.detail)) detail[k] = v - (s.base.detail[k] ?? 0);
    return { count: now.count - s.base.count, detail, faults };
  }

  /**
   * Lying: a push-up is a whole bend of the elbows, a plank is elbows held still with the body
   * carried and in line. Anything else (the set-up, a rest on the floor) is what it was before.
   */
  private lying(t: number): Exercise | null {
    const { still, forearm } = this.plank.snapshot();
    if (still && forearm) return 'plank';
    if (t - this.lastPushup <= PUSHUP_REST) return 'pushups';
    if (still) return 'plank';
    return this.detected === 'pushups' || this.detected === 'plank' ? this.detected : null;
  }

  private evidence(f: PoseFrame, t: number): Exercise | null {
    if (torsoTilt(f) >= PLANK_TILT) return this.lying(t);
    // The legs first: lunges, jacks and high knees move the arms too, never the other way round. A slow
    // lunge still at its bottom keeps the lunges recognised, and never starts them.
    const lunging = this.detected === 'lunges' && this.lunges.snapshot().phase === 'down';
    if (t - this.lastLunge <= REP_RECENT || lunging) return 'lunges';
    if (t - this.lastJack <= REP_RECENT) return 'jumpingJacks';
    if (t - this.lastKnee <= REP_RECENT) return 'highKnees';
    // Punches swing the arms fast too; only whole circles, still turning, are arm circles.
    const turning = Math.abs(this.armCircles.snapshot().speed)
      >= this.armCircles.tuning.CIRCLING_SPEED;
    if (turning && t - this.lastCircle <= 2000) return 'armCircles';
    // A squat is slow: a rep every two or three seconds keeps it recognised.
    if (t - this.lastSquat <= SQUAT_HOLD) return 'squats';
    if (t - this.lastPunch <= 2500 || this.shadowbox.snapshot().guardUp) return 'shadowbox';
    return null;
  }

  private allCounts(): Record<Exercise, Counts> {
    return {
      pushups: this.counts('pushups'),
      armCircles: this.counts('armCircles'),
      shadowbox: this.counts('shadowbox'),
      squats: this.counts('squats'),
      lunges: this.counts('lunges'),
      jumpingJacks: this.counts('jumpingJacks'),
      highKnees: this.counts('highKnees'),
      plank: this.counts('plank'),
    };
  }

  /** What counts of an exercise so far: the analyser's totals without what the gate held back. */
  counts(exercise: Exercise): Counts {
    const all = this.totals(exercise);
    const { reps, cues, extra } = this.ledgers[exercise];
    const { count, ...detail } = reps.net(tally(all));
    return { count, detail, faults: extra.net(cues.net(all.faults as Tally)) };
  }

  private totals(exercise: Exercise): Counts {
    if (exercise === 'pushups') {
      const s = this.pushups.snapshot();
      return { count: s.reps, detail: { reps: s.reps, partials: s.partials }, faults: s.faults };
    }
    if (exercise === 'squats') {
      const s = this.squats.snapshot();
      return { count: s.reps, detail: { reps: s.reps, partials: s.partials }, faults: s.faults };
    }
    if (exercise === 'armCircles') {
      const s = this.armCircles.snapshot();
      const detail = { forward: s.forward, backward: s.backward };
      return { count: s.forward + s.backward, detail, faults: s.faults };
    }
    if (exercise === 'lunges' || exercise === 'highKnees') {
      const s = this[exercise].snapshot();
      const detail = { left: s.left, right: s.right, partials: s.partials };
      return { count: s.reps, detail, faults: s.faults };
    }
    if (exercise === 'jumpingJacks') {
      const s = this.jumpingJacks.snapshot();
      return { count: s.reps, detail: { reps: s.reps, partials: s.partials }, faults: s.faults };
    }
    if (exercise === 'plank') {
      const s = this.plank.snapshot();
      const heldS = Math.floor(s.heldMs / 1000);
      return { count: heldS, detail: { heldS }, faults: s.faults };
    }
    const s = this.shadowbox.snapshot();
    return {
      count: s.punches,
      detail: {
        ...s.byKind, left: s.byHand.left, right: s.byHand.right, ...s.byRole, ...s.defences,
        ...s.footwork, ...s.combos, formPoints: s.formPoints, graded: s.graded,
      },
      faults: s.faults,
    };
  }
}
