import { LM, type PoseFrame } from '../vision/types';
import { arm, armSupports, bestSide, onForearm, POSE_GAP, present, torsoTilt } from './body';
import { angleDeg, dist, quantile, TimedEma, visibility } from './geometry';
import { bodyLine, LINE_VISIBILITY, PLANK_TILT } from './pushups';

export type PlankFault = 'plankSag' | 'plankPike';

export type PlankEvent =
  /** One more whole second held with the body in line. */
  | { type: 'second'; t: number; heldMs: number }
  | { type: 'fault'; t: number; fault: PlankFault };

export interface PlankSnapshot {
  /** Time held with the body in line, ms; it grows only while the line holds. */
  heldMs: number;
  /** The unbroken hold in progress, ms; a wobble shorter than PLANK_GRACE does not break it. */
  runMs: number;
  /** Whether the body is carried and in line in the last picture. */
  holding: boolean;
  /** Shoulder-hip-ankle angle, degrees, null when not judged. */
  bodyLine: number | null;
  /** The elbows still over the last PLANK_STILL_MS, and the line held for PLANK_PROOF since they
   *  are: a plank, not a push-up's set-up and not lying down. */
  still: boolean;
  /** On the forearms, where no push-up rests. */
  forearm: boolean;
  /** The time held and the faults when the still stretch began: where a plank is counted from. */
  from: { heldMs: number; faults: Record<PlankFault, number> };
  faults: Record<PlankFault, number>;
}

/** Shoulder-hip-ankle angle (degrees) under which the plank is no longer a straight line. */
export const PLANK_LINE = 160;
/** How long (ms) the line may be broken before it is a fault: a wobble is not a sag. */
export const PLANK_GRACE = 600;
/** The window (ms) over which the elbows must stay still for a hold. */
export const PLANK_STILL_MS = 2500;
/** Elbow angle range (degrees) within the window, its extreme tenths left out, above which the
 *  arms move. */
export const PLANK_STILL_RANGE = 15;
/** How long (ms) the line must have held in the still stretch before it is a plank. */
export const PLANK_PROOF = 1000;
/** Knee angle (degrees) under which a knee no higher than its ankle rests on the floor. */
export const PLANK_KNEES = 170;

/** Whether the better-seen knee looks bent (degrees) and how high it is over its ankle, in shins;
 *  null when no leg is seen. */
function knee(f: PoseFrame): { angle: number; height: number } | null {
  const w = f.world;
  const legs = [[LM.lHip, LM.lKnee, LM.lAnkle], [LM.rHip, LM.rKnee, LM.rAnkle]];
  const seen = (ids: number[]) => Math.min(...ids.map((i) => visibility(w[i])));
  const ids = seen(legs[0]) >= seen(legs[1]) ? legs[0] : legs[1];
  if (seen(ids) < LINE_VISIBILITY) return null;
  const [h, k, a] = ids.map((i) => w[i]);
  return { angle: angleDeg(h, k, a), height: (a.y - k.y) / (dist(k, a) || 1) };
}

/** The plank analyser's thresholds: the constants above, or a laboratory's own values. */
export const PLANK_TUNING = {
  PLANK_LINE, PLANK_GRACE,
};
export type PlankTuning = typeof PLANK_TUNING;

/**
 * Times a plank: lying (torso tilt at least PLANK_TILT), carried by the arms and off the knees,
 * the time accumulates only while the shoulder-hip-ankle line holds at PLANK_LINE or straighter.
 * A line broken for longer than PLANK_GRACE is a fault, named once per break: sagging hips below
 * the line, piked hips above it. Getting into the plank and out of it, over the knees or the
 * floor, is no fault: the line must have held first. Elbows still over PLANK_STILL_MS tell a hold
 * from push-ups, on the forearms or on straight arms alike.
 */
export class PlankAnalyzer {
  constructor(readonly tuning: PlankTuning = PLANK_TUNING) {}

  private elbow = new TimedEma(0.3);
  private kneeAngle = new TimedEma(0.1);
  private kneeHeight = new TimedEma(0.1);
  private elbows: Array<{ t: number; a: number; from: PlankSnapshot['from'] }> = [];
  private since: number | null = null;
  private prevT = -Infinity;
  private heldMs = 0;
  private runMs = 0;
  private holding = false;
  private line: number | null = null;
  private quiet = false;
  private forearm = false;
  /** The body has been in line in this stretch, so a break is a fault and not the way in. */
  private settled = false;
  private offSince: number | null = null;
  private brokenSince: number | null = null;
  private named = false;
  private faults: Record<PlankFault, number> = { plankSag: 0, plankPike: 0 };
  private from = this.mark();

  update(f: PoseFrame | null): PlankEvent[] {
    const { PLANK_LINE, PLANK_GRACE } = this.tuning;
    if (!present(f)) {
      // A picture or two without the person is a dropout; a longer gap ends the hold below.
      this.holding = false;
      return [];
    }
    const t = f.t;
    if (torsoTilt(f) < PLANK_TILT || t - this.prevT > POSE_GAP) this.lose();
    if (torsoTilt(f) < PLANK_TILT) return [];
    const dt = this.since === null ? 0 : t - this.prevT;
    this.since ??= t;
    this.prevT = t;
    const a = arm(f, bestSide(f));
    this.forearm = onForearm(a);
    this.watchElbows(t, this.elbow.next(a.elbowAngle, t));

    const line = bodyLine(f);
    this.line = line?.angle ?? null;
    const carried = a.visibility >= LINE_VISIBILITY && armSupports(a) && !this.kneeling(f);
    if (line && carried && line.angle >= PLANK_LINE) {
      const before = Math.floor(this.heldMs / 1000);
      this.heldMs += dt;
      this.runMs += dt;
      this.settled ||= this.runMs >= PLANK_GRACE;
      this.holding = true;
      this.offSince = null;
      this.brokenSince = null;
      this.named = false;
      return Math.floor(this.heldMs / 1000) > before
        ? [{ type: 'second', t, heldMs: this.heldMs }] : [];
    }
    this.holding = false;
    this.offSince ??= t;
    if (t - this.offSince >= PLANK_GRACE) {
      this.runMs = 0;
      if (!carried) this.settled = false;
    }
    if (!line || !carried) {
      this.brokenSince = null;
      return [];
    }
    this.brokenSince ??= t;
    if (!this.settled || this.named || t - this.brokenSince < PLANK_GRACE) return [];
    this.named = true;
    const fault: PlankFault = line.sign > 0 ? 'plankSag' : 'plankPike';
    this.faults[fault]++;
    return [{ type: 'fault', t, fault }];
  }

  /** A new set: the unbroken hold and its whole seconds start from nothing. */
  restart(): void {
    this.heldMs = Math.floor(this.heldMs / 1000) * 1000;
    this.runMs = 0;
  }

  private mark(): PlankSnapshot['from'] {
    return { heldMs: this.heldMs, faults: { ...this.faults } };
  }

  /** Keeps the window of elbow angles; a stretch that turns still began with the window. */
  private watchElbows(t: number, a: number): void {
    this.elbows.push({ t, a, from: this.mark() });
    while (this.elbows[0].t < t - PLANK_STILL_MS) this.elbows.shift();
    const as = this.elbows.map((e) => e.a);
    const quiet = t - this.since! >= PLANK_STILL_MS
      && quantile(as, 0.9) - quantile(as, 0.1) <= PLANK_STILL_RANGE;
    if (quiet && !this.quiet) this.from = this.elbows[0].from;
    this.quiet = quiet;
  }

  /** On the knees, smoothed: the knee bent and as low as its ankle, so it rests on the floor. */
  private kneeling(f: PoseFrame): boolean {
    const k = knee(f);
    if (!k) return false;
    const angle = this.kneeAngle.next(k.angle, f.t);
    return this.kneeHeight.next(k.height, f.t) < 0.1 && angle < PLANK_KNEES;
  }

  /** Not lying, or nobody seen for a while: the hold stops and no gap is credited. */
  private lose(): void {
    this.elbow.reset();
    this.kneeAngle.reset();
    this.kneeHeight.reset();
    this.elbows = [];
    this.since = null;
    this.runMs = 0;
    this.holding = false;
    this.line = null;
    this.quiet = false;
    this.forearm = false;
    this.settled = false;
    this.offSince = null;
    this.brokenSince = null;
    this.named = false;
  }

  snapshot(): PlankSnapshot {
    return {
      heldMs: this.heldMs,
      runMs: this.runMs,
      holding: this.holding,
      bodyLine: this.line,
      still: this.quiet && this.heldMs - this.from.heldMs >= PLANK_PROOF,
      forearm: this.forearm,
      from: this.from,
      faults: { ...this.faults },
    };
  }
}
