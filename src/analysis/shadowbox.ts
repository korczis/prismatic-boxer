import { LM, type PoseFrame } from '../vision/types';
import { arm, present, torsoTilt, type Side } from './body';
import { UPRIGHT_TILT } from './armCircles';
import { DefenceReader, type DefenceEvent } from './defence';
import { CHECK_HOOK_GAP, FootworkReader, type FootworkEvent } from './footwork';
import { dist, visibility } from './geometry';
import { scorePunch, type PunchScore, RETURN_SLOW } from './grading';
import { shoulderYaw, StanceReader, turnBetween } from './stance';
import {
  COMBOS, DEFENCE_KINDS, FOOTWORK_KINDS, matchCombo, PUNCH_KINDS, punchNumber, roleOf,
  type ComboId, type ComboStep, type DefenceKind, type FootworkKind, type PunchKind, type Role,
  type Stance,
} from './techniques';

export type { PunchKind } from './techniques';
export type ShadowboxFault = 'guardDown' | 'bentPunch';

export type ShadowboxEvent =
  | { type: 'punch'; t: number; hand: Side; kind: PunchKind; role: Role; number: number }
  | { type: 'fault'; t: number; fault: ShadowboxFault }
  | DefenceEvent
  | FootworkEvent
  | { type: 'combo'; t: number; combo: ComboId }
  | ({ type: 'grade'; t: number; hand: Side; kind: PunchKind } & PunchScore)
  | { type: 'stance'; t: number; stance: Stance | null };

export interface ShadowboxSnapshot {
  punches: number;
  byHand: Record<Side, number>;
  byKind: Record<PunchKind, number>;
  byRole: Record<Role, number>;
  defences: Record<DefenceKind, number>;
  /** Footwork and pivots, read only while the feet are in view. */
  footwork: Record<FootworkKind, number>;
  combos: Record<ComboId, number>;
  /** The recognised stance, null while square or unknown. */
  stance: Stance | null;
  /** Sum of the technique scores of the graded punches, and how many were graded. */
  formPoints: number;
  graded: number;
  /** The last punch's technique score. */
  lastScore: number | null;
  /** Punches per minute over the last ten punches. */
  ppm: number | null;
  /** Share of the time between punches spent with both hands up, 0..1. */
  guard: number | null;
  guardUp: boolean | null;
  faults: Record<ShadowboxFault, number>;
}

/** Reach (share of arm length) of a retracted hand and of a thrown straight punch. */
export const RETRACTED = 0.6;
export const EXTENDED = 0.85;
/** A straight punch counts only with the fist at most this far (m) below the shoulder at full
 *  reach: dropping the hands straightens the arm too. */
export const STRAIGHT_LEVEL = 0.25;
/** A straight punch whose fist ends at least this far (m) below the shoulder goes to the body. */
export const BODY_STRAIGHT_DROP = 0.15;
/** Elbow angle a straight punch must open to. */
export const STRAIGHT_ELBOW = 150;
/** Distance (m) the wrist must travel within PUNCH_WINDOW for a hook or an uppercut. */
export const SWING = 0.25;
export const PUNCH_WINDOW = 350; // ms
/** Pause after a punch before the same hand can throw again (ms). */
export const REFRACTORY = 300;
/** How long a dropped guard may last before it is a fault (ms). */
export const GUARD_GRACE = 1500;
/** A hand is up in guard within this distance (m) of its shoulder, at the chin or higher. */
export const GUARD_REACH = 0.45;
/** An uppercut ends with the fist at least this high (m) above the shoulder: above the guard. */
export const UPPERCUT_TOP = 0.16;
/** One hand throws an uppercut: the other fist rising this far (m) with it is a block, the guard
 *  coming up or an arm circle. */
export const BOTH_RISE = 0.15;
/** A body shot lands between these depths (m) below the shoulder: the trunk. */
export const BODY_TOP = 0.15;
export const BODY_LOW = 0.45;
/** A body uppercut rises at least BODY_RISE (m) and drives forward at least BODY_DRIVE (m). */
export const BODY_RISE = 0.15;
export const BODY_DRIVE = 0.2;
/** An overhand's fist climbs at least this high (m) above the shoulder before it lands. */
export const OVERHAND_RISE = 0.22;
/** A straight punch extends the reach (share of the arm) by this much after the filter too. */
export const REACH_GROWTH = 0.24;
/** An arm coming home from a punch folds its reach (share of the arm) by at least this much. */
export const FOLDING = 0.15;
/** A hand counts as home in guard below this wrist speed (m/s): passing the chin is not home. */
export const HOME_SPEED = 1;
/** Punches less than this apart (ms) are one run, read as a combination. */
export const COMBO_GAP = 800;

/**
 * Below this share of the arm's length in guard, the arm at a punch is foreshortened: it points
 * at the camera and the pose model lost its depth. The punch counts; its form is not judged.
 */
export const FORESHORTENED = 0.7;

/**
 * A body shot starts from the guard at most this long (ms) before it lands: circling arms and
 * arms folded over the belly pass the trunk the same way, but not from the chin.
 */
export const FROM_GUARD = 700;

/** What one punch measured, from leaving the guard to being thrown. */
interface Track {
  /** When the hand was last home (ms). */
  t: number;
  /** The arm's length in guard (m). */
  length: number;
  yaw0: number;
  turn: number;
  speed: number;
  frames: number;
  covered: number;
}

/** A thrown punch waiting for its fist to come home before it is graded. */
interface Pending {
  t: number;
  kind: PunchKind;
  elbow: number;
  /** Null when the form could not be measured: the punch is counted and not graded. */
  track: Track | null;
}

interface HandState {
  retractedAt: number | null;
  last: number;
  /** The last PUNCH_WINDOW of the wrist and the reach, and of the filtered pose's reach. */
  trail: Array<{ t: number; x: number; y: number; z: number; reach: number; calm: number }>;
  /** The straightest the arm got during the current extension, judged when it turns back. */
  peak: {
    reach: number; elbow: number; level: boolean; looped: boolean; length: number; drop: number;
  } | null;
  reach: number;
  prev: { t: number; x: number; y: number; z: number } | null;
  track: Track | null;
  pending: Pending | null;
}

const hand = (): HandState => ({
  retractedAt: null, last: -Infinity, trail: [], peak: null, reach: 0, prev: null, track: null,
  pending: null,
});
const zeros = <K extends string>(keys: readonly K[]): Record<K, number> =>
  Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;

/** The shadowbox analyser's thresholds: the constants above, or a laboratory's own values. */
export const SHADOWBOX_TUNING = { RETRACTED, EXTENDED, STRAIGHT_ELBOW, GUARD_REACH };
export type ShadowboxTuning = typeof SHADOWBOX_TUNING;

/**
 * Recognises punches per hand (straight, hook, uppercut, to the body, overhand), defensive
 * moves, footwork and pivots (footwork.ts), combinations and the stance, grades every punch, and
 * watches the guard. The techniques and their numbers come from TECHNIQUES
 * (src/analysis/techniques.ts).
 */
export class ShadowboxAnalyzer {
  constructor(readonly tuning: ShadowboxTuning = SHADOWBOX_TUNING) {}

  /** Whether punches are graded now: the caller clears it when the signal is too poor (R09). */
  scoring = true;
  /** The picture's width over its height, for distances across it (footwork); the synthetic
   *  athlete's picture is square in its units. */
  aspect = 1;
  private hands: Record<Side, HandState> = { left: hand(), right: hand() };
  private byHand: Record<Side, number> = { left: 0, right: 0 };
  private byKind = zeros(PUNCH_KINDS);
  private byRole: Record<Role, number> = { lead: 0, rear: 0 };
  private defences = zeros(DEFENCE_KINDS);
  private combos = zeros(COMBOS.map((c) => c.id));
  private times: number[] = [];
  private faults: Record<ShadowboxFault, number> = { guardDown: 0, bentPunch: 0 };
  private guardUpMs = 0;
  private idleMs = 0;
  private guardUp: boolean | null = null;
  private downSince: number | null = null;
  private faulted = false;
  private prevT: number | null = null;
  private formPoints = 0;
  private graded = 0;
  private lastScore: number | null = null;
  private run: { numbers: ComboStep[]; last: number } | null = null;
  private readonly feet = new FootworkReader();
  private footwork = zeros(FOOTWORK_KINDS);
  private lastLeadHook = -Infinity;
  private readonly stance = new StanceReader();
  private shownStance: Stance | null = null;
  private readonly defence = new DefenceReader();

  /**
   * `hands` is the same moment as the pose model saw it, before any filter: a filter flattens a
   * punch thrown at the lens (docs/recognition.md), so punches are read there. Everything slower
   * (guard, stance, defence, feet) and a punch's grade read `f`, which a filter keeps calm.
   */
  update(f: PoseFrame | null, hands: PoseFrame | null = f): ShadowboxEvent[] {
    if (!present(f) || torsoTilt(f) > UPRIGHT_TILT) {
      // Nobody boxing: forget half-thrown punches, so getting up is never a punch.
      this.prevT = null;
      this.run = null;
      this.guardUp = null;
      this.defence.reset();
      this.feet.reset();
      for (const h of Object.values(this.hands)) {
        h.retractedAt = null;
        h.trail = [];
        h.peak = null;
        h.prev = null;
        h.track = null;
        h.pending = null;
      }
      return [];
    }
    const events: ShadowboxEvent[] = [];
    for (const side of ['left', 'right'] as const) {
      events.push(...this.hand(hands ?? f, f, side));
    }
    events.push(...this.guard(f));
    const { left, right } = this.hands;
    const back = this.tuning.RETRACTED;
    this.stance.update(f, left.reach < back && right.reach < back);
    if (this.stance.stance !== this.shownStance) {
      this.shownStance = this.stance.stance;
      events.push({ type: 'stance', t: f.t, stance: this.shownStance });
    }
    events.push(...this.defence.update(f, this.guardUp === true));
    for (const e of events) if (e.type === 'defence') this.defences[e.defence]++;
    events.push(...this.steps(f));
    events.push(...this.closeRun(f.t));
    this.prevT = f.t;
    return events;
  }

  private hand(f: PoseFrame, calm: PoseFrame, side: Side): ShadowboxEvent[] {
    const a = arm(f, side);
    if (a.visibility < 0.5) return [];
    const h = this.hands[side];
    const reach = dist(a.wrist, a.shoulder) / (a.length || 1);
    h.reach = reach;
    const home = arm(calm, side);
    const steady = dist(home.wrist, home.shoulder) / (home.length || 1);
    h.trail.push({ t: f.t, x: a.wrist.x, y: a.wrist.y, z: a.wrist.z, reach, calm: steady });
    while (h.trail.length && f.t - h.trail[0].t > PUNCH_WINDOW) h.trail.shift();
    const events = this.measure(calm, side, h, home.wrist, home.length);
    if (reach < this.tuning.RETRACTED) h.retractedAt = f.t;
    if (f.t - h.last < REFRACTORY || h.retractedAt === null) return events;

    // A straight punch is judged at full extension: once the fist starts coming back.
    // Dropping the hands also straightens the arm: a punch travels out level with the shoulder,
    // or, for an overhand, comes down onto that level from high above it.
    const drop = a.wrist.y - a.shoulder.y;
    const level = Math.abs(drop) < STRAIGHT_LEVEL;
    if (reach >= this.tuning.EXTENDED && f.t - h.retractedAt <= PUNCH_WINDOW + 150) {
      if (!h.peak || reach >= h.peak.reach) {
        const looped = Math.min(...h.trail.map((p) => p.y)) <= a.shoulder.y - OVERHAND_RISE;
        h.peak = {
          reach,
          elbow: Math.max(a.elbowAngle, h.peak?.elbow ?? 0),
          level,
          looped: looped || Boolean(h.peak?.looped),
          length: a.length,
          drop,
        };
        return events;
      }
    }
    if (h.peak) {
      const { elbow, level: thrown, looped, length, drop: low } = h.peak;
      h.peak = null;
      // The filter flattens a punch, yet its reach still grows; jitter around a guard does not.
      const grown = Math.max(...h.trail.slice(-2).map((p) => p.calm))
        - Math.min(...h.trail.map((p) => p.calm));
      if (!thrown || grown < REACH_GROWTH) return events;
      const blind = h.track !== null && length < FORESHORTENED * h.track.length;
      if (blind) h.track = null;
      const kind = looped ? 'overhand' : low >= BODY_STRAIGHT_DROP ? 'bodyStraight' : 'straight';
      events.push(...this.count(f.t, side, kind, elbow));
      if (!looped && !blind && elbow < this.tuning.STRAIGHT_ELBOW) {
        this.faults.bentPunch++;
        events.push({ type: 'fault', t: f.t, fault: 'bentPunch' });
      }
      return events;
    }

    const first = h.trail[0];
    // A hook sweeps the fist in towards the body's midline from the widest it got; winding up
    // outwards is not one. Rise and drive are measured from the lowest and the deepest point.
    const cx = (f.world[LM.lShoulder].x + f.world[LM.rShoulder].x) / 2;
    const inward = Math.max(...h.trail.map((p) => Math.abs(p.x - cx))) - Math.abs(a.wrist.x - cx);
    const rise = Math.max(...h.trail.map((p) => p.y)) - a.wrist.y;
    const drive = Math.max(...h.trail.map((p) => p.z)) - a.wrist.z;
    const below = a.wrist.y - a.shoulder.y;
    const shoulderLevel = Math.abs(below) < 0.15;
    const trunk = below >= BODY_TOP && below <= BODY_LOW;
    // Hooks and uppercuts start from a bent arm near the body; raising the guard from hanging
    // arms rises just as fast, but from a straight arm.
    const bent = a.elbowAngle > 50 && a.elbowAngle < 130 && first.reach < 0.8;
    const at = (kind: PunchKind) => [...events, ...this.count(f.t, side, kind, a.elbowAngle)];
    // On its way home from a punch the fist stops at the chin, where the model's jitter alone can
    // lift it over the bar: there the filtered height must clear it too.
    const returning = f.t - h.last <= FROM_GUARD;
    const top = returning ? Math.max(below, home.wrist.y - home.shoulder.y) : below;
    if (bent && rise >= SWING && top <= -UPPERCUT_TOP && !this.bothRise(f.t, side)) {
      return at('uppercut');
    }
    // Seen from the side, a straight coming home sweeps in like a hook, with the arm folding.
    const folding = returning && first.reach - reach >= FOLDING;
    if (bent && shoulderLevel && inward >= SWING && !folding) return at('hook');
    if (h.track === null || f.t - h.track.t > FROM_GUARD) return events;
    const before = h.trail[Math.max(0, h.trail.length - 2)];
    const turned = Math.abs(a.wrist.x - cx) > Math.abs(before.x - cx);
    if (a.elbowAngle <= 50 && turned && shoulderLevel && inward >= SWING) {
      // Facing the lens, lost depth folds the elbow of a hook, so it is read only once its sweep
      // has ended: it counts, its form is not judged.
      h.track = null;
      return at('hook');
    }
    if (bent && trunk && inward >= SWING) return at('bodyHook');
    if (bent && trunk && rise >= BODY_RISE && drive >= BODY_DRIVE) return at('bodyUppercut');
    return events;
  }

  /** Whether the other fist goes up together with this one, not home from a punch of its own. */
  private bothRise(t: number, side: Side): boolean {
    const other = this.hands[side === 'left' ? 'right' : 'left'];
    if (t - other.last <= FROM_GUARD) return false;
    // A hand out of view keeps its old trail: only what it did just now counts.
    const ys = other.trail.filter((p) => t - p.t <= PUNCH_WINDOW).map((p) => p.y);
    return ys.length > 0 && Math.max(...ys) - ys[ys.length - 1] >= BOTH_RISE;
  }

  /** Follows a hand's punch for its grade: turn, speed and cover, then the way home. */
  private measure(
    f: PoseFrame, side: Side, h: HandState, w: { x: number; y: number; z: number }, length: number,
  ): ShadowboxEvent[] {
    const yaw = shoulderYaw(f);
    const other = this.handUp(f, side === 'left' ? 'right' : 'left');
    const speed = h.prev && f.t > h.prev.t
      ? (1000 * dist(w, h.prev)) / (f.t - h.prev.t)
      : 0;
    h.prev = { t: f.t, x: w.x, y: w.y, z: w.z };
    if (h.reach < this.tuning.RETRACTED && this.handUp(f, side) && speed < HOME_SPEED
      && !h.pending) {
      // Home in guard: the punch, when it comes, is measured from here.
      h.track = { t: f.t, length, yaw0: yaw, turn: 0, speed: 0, frames: 0, covered: 0 };
    } else if (h.track && !h.pending) {
      h.track.turn = Math.max(h.track.turn, turnBetween(yaw, h.track.yaw0));
      h.track.speed = Math.max(h.track.speed, speed);
      h.track.frames++;
      if (other) h.track.covered++;
    }
    const p = h.pending;
    if (!p) return [];
    const home = h.reach < this.tuning.RETRACTED && this.handUp(f, side);
    if (!home && f.t - p.t <= RETURN_SLOW) return [];
    h.pending = null;
    if (!p.track || !this.scoring) return [];
    return [this.grade(f.t, side, p, p.track, home ? f.t - p.t : null)];
  }

  private grade(
    t: number, side: Side, p: Pending, track: Track, returnMs: number | null,
  ): ShadowboxEvent {
    const s = scorePunch({
      kind: p.kind,
      elbow: p.elbow,
      returnMs,
      rotation: track.turn,
      cover: track.frames ? track.covered / track.frames : 1,
      speed: track.speed,
    });
    this.formPoints += s.score;
    this.graded++;
    this.lastScore = s.score;
    return { type: 'grade', t, hand: side, kind: p.kind, ...s };
  }

  private count(t: number, side: Side, kind: PunchKind, elbow: number): ShadowboxEvent[] {
    const h = this.hands[side];
    h.last = t;
    h.retractedAt = null;
    h.trail = [];
    h.pending = { t, kind, elbow, track: h.track };
    h.track = null;
    this.byHand[side]++;
    this.byKind[kind]++;
    const role = roleOf(side, this.stance.stance);
    this.byRole[role]++;
    this.times.push(t);
    if (this.times.length > 10) this.times.shift();
    const number = punchNumber(kind, role);
    if (kind === 'hook' && role === 'lead') this.lastLeadHook = t;
    const closed = this.closeRun(t);
    this.run ??= { numbers: [], last: t };
    // Footwork between punches (a step in, then the cross) belongs to no combination: only a
    // move that ends the run is part of its name.
    this.run.numbers = this.run.numbers.filter((n) => typeof n === 'number');
    this.run.numbers.push(number);
    this.run.last = t;
    return [...closed, { type: 'punch', t, hand: side, kind, role, number }];
  }

  /**
   * Footwork from the feet: a lead-foot pivot right after a lead hook is a check hook, and a move
   * that sets off within COMBO_GAP of the last punch closes that punch's run.
   */
  private steps(f: PoseFrame): ShadowboxEvent[] {
    return this.feet.update(f, this.stance.stance, this.aspect).map((e) => {
      const move = e.move === 'leadPivot' && e.since - this.lastLeadHook <= CHECK_HOOK_GAP
        ? 'checkHook' : e.move;
      this.footwork[move]++;
      if (this.run && e.since - this.run.last <= COMBO_GAP) {
        this.run.numbers.push(move);
        this.run.last = e.t;
      }
      return { ...e, move };
    });
  }

  /** Ends the run of punches once the next one is too late, naming its combination. Feet that
   *  set off in time hold it open: the footwork that closes a combination is read on landing. */
  private closeRun(t: number): ShadowboxEvent[] {
    const r = this.run;
    const moving = this.feet.movingSince;
    if (!r || t - r.last <= COMBO_GAP) return [];
    if (moving !== null && moving - r.last <= COMBO_GAP) return [];
    this.run = null;
    const combo = matchCombo(r.numbers);
    if (!combo) return [];
    this.combos[combo]++;
    return [{ type: 'combo', t, combo }];
  }

  /** Whether a hand is in guard: the fist seen, at chin height and within GUARD_REACH. */
  handUp(f: PoseFrame, side: Side): boolean {
    const w = f.world;
    const [wristId, shoulderId] = side === 'left'
      ? [LM.lWrist, LM.lShoulder]
      : [LM.rWrist, LM.rShoulder];
    if ([LM.nose, wristId, shoulderId].some((id) => visibility(w[id]) < 0.5)) return false;
    const chin = w[LM.nose].y + 0.12;
    const [wrist, shoulder] = side === 'left'
      ? [w[LM.lWrist], w[LM.lShoulder]]
      : [w[LM.rWrist], w[LM.rShoulder]];
    return wrist.y <= chin + 0.05 && dist(wrist, shoulder) < this.tuning.GUARD_REACH;
  }

  private guard(f: PoseFrame): ShadowboxEvent[] {
    // The guard is judged only between punches: both fists home, none thrown in the last 300 ms.
    const { left, right } = this.hands;
    const punching = Math.max(left.last, right.last) > f.t - 300
      || left.reach >= this.tuning.RETRACTED || right.reach >= this.tuning.RETRACTED;
    const required = [LM.nose, LM.lWrist, LM.rWrist, LM.lShoulder, LM.rShoulder];
    if (required.some((id) => visibility(f.world[id]) < 0.5)) {
      // Occlusion is not evidence that the athlete dropped their guard.
      this.guardUp = null;
      this.downSince = null;
      return [];
    }
    this.guardUp = this.handUp(f, 'left') && this.handUp(f, 'right');
    const dt = this.prevT === null ? 0 : f.t - this.prevT;
    if (punching) return [];
    this.idleMs += dt;
    if (this.guardUp) {
      this.guardUpMs += dt;
      this.downSince = null;
      this.faulted = false;
      return [];
    }
    this.downSince ??= f.t;
    if (!this.faulted && f.t - this.downSince >= GUARD_GRACE) {
      this.faulted = true;
      this.faults.guardDown++;
      return [{ type: 'fault', t: f.t, fault: 'guardDown' }];
    }
    return [];
  }

  snapshot(): ShadowboxSnapshot {
    const n = this.times.length;
    return {
      punches: this.byHand.left + this.byHand.right,
      byHand: { ...this.byHand },
      byKind: { ...this.byKind },
      byRole: { ...this.byRole },
      defences: { ...this.defences },
      footwork: { ...this.footwork },
      combos: { ...this.combos },
      stance: this.stance.stance,
      formPoints: this.formPoints,
      graded: this.graded,
      lastScore: this.lastScore,
      ppm: n >= 2 ? Math.round((60000 * (n - 1)) / (this.times[n - 1] - this.times[0])) : null,
      guard: this.idleMs > 0 ? this.guardUpMs / this.idleMs : null,
      guardUp: this.guardUp,
      faults: { ...this.faults },
    };
  }
}
