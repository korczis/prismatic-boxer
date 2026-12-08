import { arm, present, type Side } from '../analysis/body';
import { dist } from '../analysis/geometry';
import {
  FORESHORTENED, HOME_SPEED, PUNCH_WINDOW, RETRACTED, ShadowboxAnalyzer,
} from '../analysis/shadowbox';
import type { PunchKind, Stance } from '../analysis/techniques';
import { assessFraming } from '../vision/framing';
import { LM, type PoseFrame } from '../vision/types';
import {
  anchorOf, drillPlan, FLAT, follow, GUARD_HOLD, handOf, LEAD_IN, LEVELS, PAD_KINDS, PADS,
  placePad, radiiOff, type Anchor, type DrillConfig, type Lens, type PadKind, type PlannedPad,
  type Spot,
} from './pads';

/**
 * The hit judge of the AR pads. Every frame goes through the shadowbox analyser the camera
 * training uses (src/analysis/shadowbox.ts): a pad is hit only by a punch that analyser
 * recognises, thrown by the pad's hand, of a kind the pad takes, whose fist landed on the pad
 * (full reach for a straight punch, the end of the sweep for a swing) after a fast enough way
 * there. A fist resting in guard in front of a pad lands nowhere.
 *
 * Nothing here reads a clock: frame times drive it, so a recorded landmark sequence always
 * scores the same. The drill runs on its own clock, which stands still while nobody is in view
 * and moves at most MAX_STEP per frame, so a hidden tab or a frozen camera never plays the
 * drill out on its own.
 */

/** How far back (ms) a recognised straight punch's path is read: the analyser's own punch window
 *  plus the time it allows a straight punch to reach full extension. */
export const STRIKE_WINDOW = PUNCH_WINDOW + 150;
/** A swing is recognised on its way: it lands when the fist turns back by SWEEP_BACK (m), at the
 *  latest SWEEP_MS after it was recognised. */
export const SWEEP_BACK = 0.02;
export const SWEEP_MS = 250;
/** A pad hit sooner than this (ms) after it went up was not a reaction to it: the hit counts,
 *  its time does not. */
export const MIN_REACTION = 150;
/** The drill's clock moves at most this far (ms) between two frames. */
export const MAX_STEP = 500;
/** Nobody in view for this long (ms): the drill waits for a guard again. */
export const AWAY = 1000;
/** The held guard may flicker this long (ms) before the hold starts again. */
const GUARD_SLACK = 250;
/** A wrist's drawn trail is this long (ms). */
export const TRAIL_MS = 400;
/** A hit or a missed pad stays on screen this long (ms), showing its outcome. */
export const FLASH_MS = 450;
const KEEP_MS = STRIKE_WINDOW + SWEEP_MS;

/** One wrist position: the picture's coordinates, the world's metres and speeds (m/s). */
export interface WristSample {
  t: number;
  /** The drill's clock at this frame (ms). */
  at: number;
  x: number;
  y: number;
  /** Speed towards the camera: world z shrinks as the fist comes at the lens. */
  forward: number;
  speed: number;
  /** The wrist in world metres (hips at the origin). */
  world: { x: number; y: number; z: number };
  /** Distance from the shoulder as a share of the arm's length, and that length (m). */
  reach: number;
  length: number;
  /** How far in towards the body's midline from this hand's side (m). */
  inward: number;
  /** The hand rests in guard. */
  home: boolean;
  /** The wrist was not seen just before: no line is drawn to here. */
  cut: boolean;
}

export type PadState = 'waiting' | 'live' | 'hit' | 'miss';

/** A pad of the running drill; its times are on the drill's clock (ms). */
export interface Pad extends PlannedPad {
  state: PadState;
  /** When it went up and when it comes down. */
  spawn: number;
  expires: number;
  /** When it was hit or missed. */
  resolvedAt: number | null;
  /** From going up to the fist landing. */
  reactionMs: number | null;
  /** Hit sooner than anyone reacts (MIN_REACTION): left out of the mean. */
  early: boolean;
  /** The fist's peak speed (m/s) on its way to a hit; null for a straight punch at the lens,
   *  whose depth the pose model lost. */
  speed: number | null;
  /** Where the fist landed: the picture (0..1) and the world (m). */
  point: { x: number; y: number } | null;
  world: { x: number; y: number; z: number } | null;
}

export interface ArSummary {
  targets: number;
  hits: number;
  misses: number;
  /** Punches thrown during the drill that landed on no pad. */
  stray: number;
  punches: number;
  /** hits / targets, and hits / punches: how many pads were hit, how many punches landed. */
  hitRate: number;
  accuracy: number;
  meanReactionMs: number | null;
  reactions: Array<{ index: number; kind: PadKind; ms: number | null }>;
  /** Time on the drill's clock: pauses and hidden tabs are not in it. */
  durationMs: number;
  byKind: Partial<Record<PunchKind, number>>;
}

export type ArEvent =
  | { type: 'count'; t: number; left: number }
  | { type: 'start'; t: number }
  | { type: 'pause'; t: number }
  | { type: 'spawn'; t: number; pad: Pad }
  | { type: 'hit'; t: number; pad: Pad }
  | { type: 'miss'; t: number; pad: Pad }
  | { type: 'stray'; t: number; hand: Side; kind: PunchKind }
  | { type: 'end'; t: number; summary: ArSummary };

/** Waiting for a held guard, counting down, or running. */
export type Phase = 'wait' | 'count' | 'run';
/** What the drill waits for: somebody, a picture that holds them, the guard. */
export type Waiting = 'nobody' | 'framing' | 'guard';

const best = (path: readonly WristSample[], by: (s: WristSample) => number): number =>
  path.reduce((k, s, i) => (by(s) > by(path[k]) ? i : k), 0);

/**
 * Where a punch recognised at `t` landed, as an index into its hand's trail: a straight one at
 * its full reach, a hook where its sweep inwards ended, an uppercut where its rise did. Null
 * while a swing is still under way (`last` ends the wait), or without a path.
 */
export function landing(
  trail: readonly WristSample[], t: number, kind: PunchKind, last = false,
): number | null {
  const from = trail.findIndex((s) => s.t >= t - STRIKE_WINDOW);
  const path = from < 0 ? [] : trail.slice(from);
  const known = path.filter((s) => s.t <= t);
  if (!known.length) return null;
  if (kind !== 'hook' && kind !== 'uppercut') return from + best(known, (s) => s.reach);
  const along = kind === 'hook' ? (s: WristSample) => s.inward : (s: WristSample) => -s.world.y;
  // The sweep starts at its widest (a hook) or lowest (an uppercut): the guard it left is no end.
  const start = best(known, (s) => -along(s));
  const sweep = path.slice(start);
  const end = best(sweep, along);
  const now = sweep[sweep.length - 1];
  if (!last && now.t - t < SWEEP_MS && along(now) > along(sweep[end]) - SWEEP_BACK) return null;
  return from + start + end;
}

/**
 * Whether the punch that landed at `trail[end]` hit a pad: on it, and fast enough on the way
 * from the guard. `guardLength` is the arm's length (m) seen in guard: an arm much shorter on
 * its way out points at the lens, the pose model lost its depth and with it the speed, so a
 * recognised straight punch counts without one (the analyser's own FORESHORTENED rule).
 */
export function judgeStrike(
  trail: readonly WristSample[], end: number, pad: Spot, opts: { mode: 'forward' | 'swing';
    minSpeed: number; aspect: number; guardLength: number | null },
): { off: number; speed: number | null; hit: boolean } {
  const fist = trail[end];
  const home = trail.slice(0, end).map((s) => s.home).lastIndexOf(true);
  const way = trail.slice(home + 1, end + 1);
  const off = radiiOff(fist, pad, opts.aspect);
  const { guardLength } = opts;
  const blind = opts.mode === 'forward' && guardLength !== null
    && way.some((s) => s.length < FORESHORTENED * guardLength);
  const speed = blind ? null
    : Math.max(0, ...way.map((s) => (opts.mode === 'forward' ? s.forward : s.speed)));
  return { off, speed, hit: off <= 1 && (speed === null || speed >= opts.minSpeed) };
}

interface Strike {
  t: number;
  hand: Side;
  kind: PunchKind;
}

export class ArSession {
  readonly analyzer = new ShadowboxAnalyzer();
  readonly pads: Pad[];
  anchor: Anchor | null = null;
  phase: Phase = 'wait';
  waiting: Waiting = 'nobody';
  /** Seconds of the countdown left. */
  left = 0;
  /** The drill's own time (ms): the first pad's beat is 0. */
  clock = 0;
  /** Frame time the drill first ran at, null before it did. */
  start: number | null = null;
  done = false;
  /** Both fists up in guard, as the analyser reads it; null while it cannot tell. */
  guardUp: boolean | null = null;
  stance: Stance | null = null;
  /** The picture the frames come from; the view sets it from the camera. */
  lens: Lens = FLAT;
  readonly trails: Record<Side, WristSample[]> = { left: [], right: [] };
  private prev: Record<Side, { t: number; x: number; y: number; z: number } | null> = {
    left: null, right: null,
  };
  private guardLength: Record<Side, number | null> = { left: null, right: null };
  private strikes: Strike[] = [];
  private last: number | null = null;
  private away = 0;
  private held = 0;
  private lapse = 0;
  private countdown = 0;
  private stray = 0;
  private punches = 0;
  private byKind: Partial<Record<PunchKind, number>> = {};

  constructor(readonly config: DrillConfig, plan: PlannedPad[] = drillPlan(config)) {
    this.pads = plan.map((p) => ({ ...p, state: 'waiting', spawn: 0, expires: 0, resolvedAt: null,
      reactionMs: null, early: false, speed: null, point: null, world: null }));
  }

  /**
   * Feeds one frame (null: nobody in view) at frame time t. `hands` is the same moment as the
   * pose model saw it, before any filter: a filter flattens a punch thrown at the lens
   * (docs/ar.md), so the punches and the fists are read there, the guard, the framing and the
   * pads' place from `f`.
   */
  update(f: PoseFrame | null, t: number = f?.t ?? 0, hands: PoseFrame | null = f): ArEvent[] {
    if (this.done) return [];
    const dt = this.last === null ? 0 : Math.max(0, t - this.last);
    const step = Math.min(dt, MAX_STEP);
    this.last = t;
    this.analyzer.aspect = this.lens.aspect;
    const recognised = this.analyzer.update(f, hands);
    const snap = this.analyzer.snapshot();
    const here = present(f);
    this.stance = this.config.stance === 'auto' ? snap.stance : this.config.stance;
    this.guardUp = here ? snap.guardUp : null;
    const seen = anchorOf(f, this.stance, this.lens.aspect);
    if (seen) this.anchor = follow(this.anchor, seen, dt);
    if (this.phase === 'run' && here) this.clock += step;
    // Nothing joins the two sides of a gap: a punch is never read across it.
    if (dt > MAX_STEP) this.forget();
    if (here) for (const side of ['left', 'right'] as const) this.track(hands ?? f, side, t);
    this.away = here ? 0 : this.away + step;
    if (this.phase !== 'run') return this.prepare(f, t, step);
    if (this.away >= AWAY) {
      this.phase = 'wait';
      this.forget();
      return [{ type: 'pause', t }];
    }
    const events: ArEvent[] = [];
    this.raise(t, events);
    for (const e of recognised) {
      if (e.type !== 'punch') continue;
      this.punches++;
      this.byKind[e.kind] = (this.byKind[e.kind] ?? 0) + 1;
      this.strikes.push({ t: e.t, hand: e.hand, kind: e.kind });
    }
    this.settle(t, events, !here);
    for (const p of this.pads) {
      // A swing on its way decides its pad first.
      if (p.state !== 'live' || this.clock <= p.expires || this.strikes.length) continue;
      this.miss(p, t, events);
    }
    if (this.pads.every((p) => p.state === 'hit' || p.state === 'miss')) this.end(t, events);
    return events;
  }

  /** Ends the drill now: a pad still up counts as missed, one not yet up as never shown. */
  stop(t: number): ArEvent[] {
    if (this.done) return [];
    const events: ArEvent[] = [];
    this.settle(t, events, true);
    for (const p of this.pads) if (p.state === 'live') this.miss(p, t, events);
    this.end(t, events);
    return events;
  }

  /** The drill's time a frame at t will have, null while it does not run: the sparring partner
   *  throws by it, so a pause stops them both. */
  clockAt(t: number): number | null {
    if (this.phase !== 'run') return null;
    return this.clock + Math.min(MAX_STEP, Math.max(0, t - this.last!));
  }

  /** The pad's place in the picture now, null before the body is seen. */
  where(p: Pad): Spot | null {
    return this.anchor ? placePad(this.anchor, p.kind, this.config.level, this.lens) : null;
  }

  /** The share of a pad's time left, 1 to 0. */
  timeLeft(p: Pad): number {
    return Math.max(0, (p.expires - this.clock) / (p.expires - p.spawn));
  }

  /** Pads to draw now: those up, and those hit or missed a moment ago. */
  visible(): Pad[] {
    return this.pads.filter((p) => p.state === 'live'
      || (p.resolvedAt !== null && this.clock - p.resolvedAt <= FLASH_MS));
  }

  summary(): ArSummary {
    const shown = this.pads.filter((p) => p.state === 'hit' || p.state === 'miss');
    const hits = shown.filter((p) => p.state === 'hit');
    const times = hits.filter((p) => !p.early).map((p) => p.reactionMs!);
    return {
      targets: shown.length,
      hits: hits.length,
      misses: shown.length - hits.length,
      stray: this.stray,
      punches: this.punches,
      hitRate: shown.length ? hits.length / shown.length : 0,
      accuracy: this.punches ? hits.length / this.punches : 0,
      meanReactionMs: times.length
        ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
      reactions: shown.map((p) => ({ index: p.index, kind: p.kind,
        ms: p.early ? null : p.reactionMs })),
      durationMs: this.clock,
      byKind: { ...this.byKind },
    };
  }

  /** Before the drill runs: the guard held in a good picture, then the countdown. */
  private prepare(f: PoseFrame | null, t: number, step: number): ArEvent[] {
    if (this.phase === 'count') {
      if (this.away >= AWAY) {
        this.phase = 'wait';
        return [{ type: 'pause', t }];
      }
      if (this.away > 0) return [];
      this.countdown -= step;
      if (this.countdown <= 0) {
        this.phase = 'run';
        this.start ??= t;
        this.forget();
        const events: ArEvent[] = [{ type: 'start', t }];
        this.raise(t, events);
        return events;
      }
      return this.beep(t);
    }
    const framing = assessFraming(f, this.lens.aspect);
    this.waiting = framing.advice === 'nobody' ? 'nobody'
      : framing.advice !== 'ok' || framing.missing.shadowbox.length ? 'framing' : 'guard';
    if (this.waiting === 'guard' && this.guardUp) {
      this.held += step;
      this.lapse = 0;
    } else {
      this.lapse += step;
      if (this.lapse > GUARD_SLACK) this.held = 0;
    }
    if (this.held < GUARD_HOLD) return [];
    this.held = 0;
    this.phase = 'count';
    this.countdown = LEAD_IN;
    this.left = 0;
    return this.beep(t);
  }

  /** One event for every second the countdown enters. */
  private beep(t: number): ArEvent[] {
    const left = Math.ceil(this.countdown / 1000);
    if (left === this.left) return [];
    this.left = left;
    return [{ type: 'count', t, left }];
  }

  private raise(t: number, events: ArEvent[]): void {
    for (const p of this.pads) {
      if (p.state !== 'waiting' || p.at > this.clock) continue;
      p.state = 'live';
      // It is up from the frame that shows it, not from the beat a slow camera slept through.
      p.spawn = this.clock;
      p.expires = p.spawn + LEVELS[this.config.level].ttl;
      events.push({ type: 'spawn', t, pad: p });
    }
  }

  private miss(p: Pad, t: number, events: ArEvent[]): void {
    p.state = 'miss';
    p.resolvedAt = this.clock;
    events.push({ type: 'miss', t, pad: p });
  }

  private end(t: number, events: ArEvent[]): void {
    this.done = true;
    events.push({ type: 'end', t, summary: this.summary() });
  }

  /** Judges the recognised punches that have landed; `last` does not wait for the rest. */
  private settle(t: number, events: ArEvent[], last: boolean): void {
    this.strikes = this.strikes.filter((s) => {
      const takers = this.pads.filter((p) => p.state === 'live'
        && handOf(p.kind, this.stance) === s.hand && PADS[p.kind].accepts.includes(s.kind));
      const end = takers.length ? landing(this.trails[s.hand], s.t, s.kind, last) : null;
      if (takers.length && end === null && !last) return true;
      const pad = end === null ? undefined : takers.find((p) => this.lands(p, s.hand, end));
      if (pad) {
        events.push({ type: 'hit', t, pad });
      } else {
        this.stray++;
        events.push({ type: 'stray', t, hand: s.hand, kind: s.kind });
      }
      return false;
    });
  }

  /** Whether a punch that landed at that sample hit the pad; a hit is written into it. */
  private lands(p: Pad, hand: Side, end: number): boolean {
    const trail = this.trails[hand];
    const fist = trail[end];
    if (fist.at < p.spawn || fist.at > p.expires) return false;
    const j = judgeStrike(trail, end, this.where(p)!, { mode: PADS[p.kind].speed,
      minSpeed: LEVELS[this.config.level].speed, aspect: this.lens.aspect,
      guardLength: this.guardLength[hand] });
    if (!j.hit) return false;
    p.state = 'hit';
    p.resolvedAt = this.clock;
    p.reactionMs = Math.round(fist.at - p.spawn);
    p.early = p.reactionMs < MIN_REACTION;
    p.speed = j.speed === null ? null : Math.round(j.speed * 100) / 100;
    p.point = { x: fist.x, y: fist.y };
    p.world = { ...fist.world };
    return true;
  }

  private forget(): void {
    this.strikes = [];
    for (const side of ['left', 'right'] as const) {
      this.trails[side].length = 0;
      this.prev[side] = null;
    }
  }

  /** Adds a wrist's position and speeds to its trail; an unseen wrist breaks the trail. */
  private track(f: PoseFrame, side: Side, t: number): void {
    const a = arm(f, side);
    const trail = this.trails[side];
    while (trail.length && t - trail[0].t > KEEP_MS) trail.shift();
    if (a.visibility < 0.5) {
      this.prev[side] = null;
      return;
    }
    const img = f.image[side === 'left' ? LM.lWrist : LM.rWrist];
    const w = a.wrist;
    const p = this.prev[side];
    const dt = p ? (t - p.t) / 1000 : 0;
    const speed = dt > 0 ? dist(w, p!) / dt : 0;
    const reach = dist(w, a.shoulder) / (a.length || 1);
    const mid = (f.world[LM.lShoulder].x + f.world[LM.rShoulder].x) / 2;
    const home = reach < RETRACTED && speed < HOME_SPEED;
    if (home) this.guardLength[side] = a.length;
    trail.push({
      t,
      at: this.clock,
      x: img.x,
      y: img.y,
      forward: dt > 0 ? (p!.z - w.z) / dt : 0,
      speed,
      world: { x: w.x, y: w.y, z: w.z },
      reach,
      length: a.length,
      inward: (side === 'left' ? -1 : 1) * (w.x - mid),
      home,
      cut: p === null,
    });
    this.prev[side] = { t, x: w.x, y: w.y, z: w.z };
  }
}

/**
 * One outcome of a pad as plain data, for any consumer that should not import the AR view (a
 * 3D skeleton, an analysis page): which wrist, which pad, where and how fast.
 */
export interface PadHitEvent {
  /** Frame time (ms). */
  t: number;
  result: 'hit' | 'miss';
  /** The pad's hand and its wrist landmark (MediaPipe index: 15 left, 16 right). */
  hand: Side;
  joint: 15 | 16;
  target: PadKind;
  /** Boxing number of the pad (1 jab, 2 cross, 3 lead hook, 6 rear uppercut). */
  number: number;
  /** The pad's place in the drill. */
  index: number;
  /** A hit: where the fist landed in the picture (0..1, not mirrored); a miss: the pad's
   *  centre. */
  point: { x: number; y: number } | null;
  /** A hit: where the fist landed in world metres around the hips; a miss: null. */
  world: { x: number; y: number; z: number } | null;
  /** Peak speed (m/s) of a hit, null when the arm pointed at the lens. */
  velocity: number | null;
  /** Reaction time (ms) of a hit, null for one too early to be a reaction. */
  reactionMs: number | null;
}

/** An event of the session as a PadHitEvent; null for everything but a hit or a miss. */
export function toPadHitEvent(e: ArEvent, session: ArSession): PadHitEvent | null {
  if (e.type !== 'hit' && e.type !== 'miss') return null;
  const p = e.pad;
  const hand = handOf(p.kind, session.stance);
  const centre = session.where(p);
  return {
    t: e.t,
    result: e.type,
    hand,
    joint: hand === 'left' ? LM.lWrist : LM.rWrist,
    target: p.kind,
    number: PADS[p.kind].number,
    index: p.index,
    point: p.point ?? (centre && { x: centre.x, y: centre.y }),
    world: p.world,
    velocity: p.speed,
    reactionMs: p.early ? null : p.reactionMs,
  };
}

/**
 * The pure form of the judge: a sequence of frames in, the outcome of every pad out. The same
 * frames always give the same events (tests/unit/ar.test.ts replays recorded traces through it).
 */
export function padHitEvents(
  frames: Iterable<{ t: number; frame: PoseFrame | null }>, config: DrillConfig,
  lens: Lens = FLAT,
): PadHitEvent[] {
  const s = new ArSession(config);
  s.lens = lens;
  const out: PadHitEvent[] = [];
  const keep = (events: ArEvent[]) => out.push(...events.map((e) => toPadHitEvent(e, s))
    .filter((h) => h !== null));
  let last = 0;
  for (const { t, frame } of frames) {
    last = t;
    keep(s.update(frame, t));
  }
  keep(s.stop(last));
  return out;
}

/** The bars of the reaction chart: one per pad that came down, its reaction or, missed, its
 *  whole time. */
export function reactionBars(pads: readonly Pad[]) {
  return pads.filter((p) => p.state === 'hit' || p.state === 'miss').map((p) => ({
    name: `${p.index + 1}·${PADS[p.kind].number}`,
    value: p.state === 'hit' ? p.reactionMs! : p.expires - p.spawn,
    hit: p.state === 'hit',
    index: p.index,
  }));
}

/** Hit rate (%) of each pad type of the drill so far, null before one came down. */
export function kindRates(pads: readonly Pad[]): Array<{ kind: PadKind; hits: number;
  shown: number; total: number; rate: number | null }> {
  return PAD_KINDS.filter((k) => pads.some((p) => p.kind === k)).map((kind) => {
    const all = pads.filter((p) => p.kind === kind);
    const shown = all.filter((p) => p.state === 'hit' || p.state === 'miss').length;
    const hits = all.filter((p) => p.state === 'hit').length;
    return { kind, hits, shown, total: all.length,
      rate: shown ? Math.round((100 * hits) / shown) : null };
  });
}
