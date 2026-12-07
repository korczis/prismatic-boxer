import { arm, present, type Side } from '../analysis/body';
import { dist } from '../analysis/geometry';
import { PUNCH_WINDOW, ShadowboxAnalyzer } from '../analysis/shadowbox';
import type { PunchKind, Stance } from '../analysis/techniques';
import { DEFAULT_MASS_KG, SEGMENTS } from '../kernel/biomech';
import type { PoseFrame } from '../vision/types';
import {
  anchorOf, drillPlan, follow, handOf, LEAD_IN, LEVELS, PAD_KINDS, PADS, placePad, type Anchor,
  type DrillConfig, type PadKind, type PlannedPad,
} from './pads';

/**
 * The hit judge of the AR pads. Every frame goes through the shadowbox analyser the camera
 * training uses (src/analysis/shadowbox.ts): a pad is hit only by a punch that analyser
 * recognises, thrown by the pad's hand, of a kind the pad takes, whose wrist passed through the
 * pad in the picture and arrived fast enough. Nothing here reads a clock: frame times drive it,
 * so a recorded landmark sequence always scores the same.
 */

/** How far back (ms) a recognised punch's path is read: the analyser's own punch window plus
 *  the time it allows a straight punch to reach full extension. */
export const STRIKE_WINDOW = PUNCH_WINDOW + 150;
/** A wrist's drawn trail is this long (ms). */
export const TRAIL_MS = 400;
/** A hit or a missed pad stays on screen this long (ms), flashing its outcome. */
export const FLASH_MS = 450;

/** One wrist position: the picture's coordinates and the world's speeds (m/s). */
export interface WristSample {
  t: number;
  x: number;
  y: number;
  /** Speed towards the camera: world z shrinks as the fist comes at the lens. */
  forward: number;
  speed: number;
  /** The wrist in world metres (hips at the origin). */
  world: { x: number; y: number; z: number };
}

export type PadState = 'waiting' | 'live' | 'hit' | 'miss';

export interface Pad extends PlannedPad {
  state: PadState;
  /** When it went up and when it comes down, in frame time (ms). */
  spawn: number;
  expires: number;
  /** When it was hit or missed. */
  resolvedAt: number | null;
  reactionMs: number | null;
  /** The speed (m/s) the fist arrived with, for a hit. */
  speed: number | null;
  /** The estimated force (N) of a hit: twice the fist's kinetic energy over its stroke. */
  force: number | null;
  /** Where the wrist was when a hit was recognised: the picture (0..1) and the world (m). */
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
  durationMs: number;
  byKind: Partial<Record<PunchKind, number>>;
}

export type ArEvent =
  | { type: 'start'; t: number }
  | { type: 'spawn'; t: number; pad: Pad }
  | { type: 'hit'; t: number; pad: Pad }
  | { type: 'miss'; t: number; pad: Pad }
  | { type: 'stray'; t: number; hand: Side; kind: PunchKind }
  | { type: 'end'; t: number; summary: ArSummary };

/** Whether a recognised punch's path went through a pad fast enough, and how fast. */
export function judgeStrike(
  trail: readonly WristSample[], t: number, pad: { x: number; y: number; r: number },
  mode: 'forward' | 'swing', minSpeed: number,
): { inside: boolean; speed: number; stroke: number; hit: boolean } {
  const path = trail.filter((s) => s.t >= t - STRIKE_WINDOW && s.t <= t);
  const inside = path.some((s) => Math.hypot(s.x - pad.x, s.y - pad.y) <= pad.r);
  const speed = Math.max(0, ...path.map((s) => (mode === 'forward' ? s.forward : s.speed)));
  let stroke = 0;
  for (let i = 1; i < path.length; i++) stroke += dist(path[i].world, path[i - 1].world);
  return { inside, speed, stroke, hit: inside && speed >= minSpeed };
}

/** The share of body mass a punch moves at the wrist's speed: forearm and hand (de Leva). */
export const FIST_MASS_SHARE = SEGMENTS.filter((s) => s.name === 'forearmLeft'
  || s.name === 'handLeft').reduce((a, s) => a + s.massPct, 0) / 100;

/**
 * A punch's force estimate (N), as the biomechanics kernel estimates it: the fist's kinetic
 * energy, delivered and taken back along its stroke, F = 2E / stroke with E = m v^2 / 2. The
 * camera sees no force; this is an order of magnitude, never a measurement.
 */
export function forceEstimate(speed: number, stroke: number, massKg = DEFAULT_MASS_KG): number {
  if (!(stroke > 0)) return 0;
  return (FIST_MASS_SHARE * massKg * speed * speed) / stroke;
}

export class ArSession {
  readonly analyzer = new ShadowboxAnalyzer();
  readonly pads: Pad[];
  anchor: Anchor | null = null;
  /** Frame time the drill started at (the first pad's beat 0), null before anyone was seen. */
  start: number | null = null;
  done = false;
  /** Both fists up in guard, as the analyser reads it; null while it cannot tell. */
  guardUp: boolean | null = null;
  stance: Stance | null = null;
  readonly trails: Record<Side, WristSample[]> = { left: [], right: [] };
  private prev: Record<Side, { t: number; x: number; y: number; z: number } | null> = {
    left: null, right: null,
  };
  private stray = 0;
  private punches = 0;
  private byKind: Partial<Record<PunchKind, number>> = {};
  private endedAt: number | null = null;

  constructor(readonly config: DrillConfig, plan: PlannedPad[] = drillPlan(config)) {
    this.pads = plan.map((p) => ({ ...p, state: 'waiting', spawn: 0, expires: 0, resolvedAt: null,
      reactionMs: null, speed: null, force: null, point: null, world: null }));
  }

  /** Feeds one frame (null: nobody in view) at frame time t. */
  update(f: PoseFrame | null, t: number = f?.t ?? 0): ArEvent[] {
    if (this.done) return [];
    const recognised = this.analyzer.update(f);
    const snap = this.analyzer.snapshot();
    this.stance = snap.stance;
    this.guardUp = present(f) ? snap.guardUp : null;
    const events: ArEvent[] = [];
    const seen = anchorOf(f, this.stance);
    if (seen) this.anchor = follow(this.anchor, seen);
    if (f) for (const side of ['left', 'right'] as const) this.track(f, side, t);
    if (this.start === null && this.anchor) {
      this.start = t + LEAD_IN;
      events.push({ type: 'start', t });
    }
    if (this.start === null) return events;
    const ttl = LEVELS[this.config.level].ttl;
    for (const p of this.pads) {
      if (p.state !== 'waiting' || this.start + p.at > t) continue;
      p.state = 'live';
      p.spawn = this.start + p.at;
      p.expires = p.spawn + ttl;
      events.push({ type: 'spawn', t, pad: p });
    }
    for (const e of recognised) {
      if (e.type !== 'punch' || e.t < this.start) continue;
      events.push(this.punch(e.t, e.hand, e.kind));
    }
    for (const p of this.pads) {
      if (p.state !== 'live' || t <= p.expires) continue;
      p.state = 'miss';
      p.resolvedAt = t;
      events.push({ type: 'miss', t, pad: p });
    }
    if (this.pads.every((p) => p.state === 'hit' || p.state === 'miss')) {
      events.push(this.end(t));
    }
    return events;
  }

  /** Ends the drill now: a pad still up counts as missed, one not yet up as never shown. */
  stop(t: number): ArEvent[] {
    if (this.done) return [];
    const events: ArEvent[] = [];
    for (const p of this.pads) {
      if (p.state !== 'live') continue;
      p.state = 'miss';
      p.resolvedAt = t;
      events.push({ type: 'miss', t, pad: p });
    }
    return [...events, this.end(t)];
  }

  /** The pad's place in the picture now, null before the body is seen. */
  where(p: Pad): { x: number; y: number; r: number } | null {
    return this.anchor ? placePad(this.anchor, p.kind, this.config.level) : null;
  }

  /** Pads to draw at t: those up, and those hit or missed a moment ago. */
  visible(t: number): Pad[] {
    return this.pads.filter((p) => p.state === 'live'
      || (p.resolvedAt !== null && t - p.resolvedAt <= FLASH_MS));
  }

  summary(): ArSummary {
    const shown = this.pads.filter((p) => p.state === 'hit' || p.state === 'miss');
    const hits = shown.filter((p) => p.state === 'hit');
    const times = hits.map((p) => p.reactionMs!);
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
      reactions: shown.map((p) => ({ index: p.index, kind: p.kind, ms: p.reactionMs })),
      durationMs: Math.max(0, (this.endedAt ?? 0) - (this.start ?? 0)),
      byKind: { ...this.byKind },
    };
  }

  private end(t: number): ArEvent {
    this.done = true;
    this.endedAt = t;
    return { type: 'end', t, summary: this.summary() };
  }

  /** A recognised punch: the earliest pad it lands on is hit, else it went astray. */
  private punch(t: number, hand: Side, kind: PunchKind): ArEvent {
    this.punches++;
    this.byKind[kind] = (this.byKind[kind] ?? 0) + 1;
    const level = LEVELS[this.config.level];
    for (const p of this.pads) {
      if (p.state !== 'live' || handOf(p.kind, this.stance) !== hand) continue;
      const spec = PADS[p.kind];
      if (!spec.accepts.includes(kind)) continue;
      const at = this.where(p)!;
      const j = judgeStrike(this.trails[hand], t, at, spec.speed, level.speed);
      if (!j.hit) continue;
      p.state = 'hit';
      p.resolvedAt = t;
      p.reactionMs = Math.round(t - p.spawn);
      p.speed = Math.round(j.speed * 100) / 100;
      p.force = Math.round(forceEstimate(j.speed, j.stroke));
      const last = this.trails[hand].at(-1)!;
      p.point = { x: last.x, y: last.y };
      p.world = { ...last.world };
      return { type: 'hit', t, pad: p };
    }
    this.stray++;
    return { type: 'stray', t, hand, kind };
  }

  /** Adds a wrist's position and speeds to its trail; an unseen wrist breaks the trail. */
  private track(f: PoseFrame, side: Side, t: number): void {
    const a = arm(f, side);
    const trail = this.trails[side];
    while (trail.length && t - trail[0].t > Math.max(STRIKE_WINDOW, TRAIL_MS)) trail.shift();
    if (a.visibility < 0.5) {
      this.prev[side] = null;
      return;
    }
    const img = f.image[side === 'left' ? 15 : 16];
    const w = a.wrist;
    const p = this.prev[side];
    const dt = p ? (t - p.t) / 1000 : 0;
    trail.push({
      t,
      x: img.x,
      y: img.y,
      forward: dt > 0 ? (p!.z - w.z) / dt : 0,
      speed: dt > 0 ? dist(w, p!) / dt : 0,
      world: { x: w.x, y: w.y, z: w.z },
    });
    this.prev[side] = { t, x: w.x, y: w.y, z: w.z };
  }
}

/**
 * One outcome of a pad as plain data, for any consumer that should not import the AR view (a
 * 3D skeleton, an analysis page): which wrist, which pad, where, how fast and how hard.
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
  /** A hit: the wrist in the picture (0..1, not mirrored); a miss: the pad's centre. */
  point: { x: number; y: number } | null;
  /** A hit: the wrist in world metres around the hips; a miss: null. */
  world: { x: number; y: number; z: number } | null;
  /** Arrival speed (m/s), the estimated force (N) and the reaction time (ms) of a hit. */
  velocity: number | null;
  forceEstimate: number | null;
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
    joint: hand === 'left' ? 15 : 16,
    target: p.kind,
    number: PADS[p.kind].number,
    index: p.index,
    point: p.point ?? (centre && { x: centre.x, y: centre.y }),
    world: p.world,
    velocity: p.speed,
    forceEstimate: p.force,
    reactionMs: p.reactionMs,
  };
}

/**
 * The pure form of the judge: a sequence of frames in, the outcome of every pad out. The same
 * frames always give the same events (tests/unit/ar.test.ts replays recorded traces through it).
 */
export function padHitEvents(
  frames: Iterable<{ t: number; frame: PoseFrame | null }>, config: DrillConfig,
): PadHitEvent[] {
  const s = new ArSession(config);
  const out: PadHitEvent[] = [];
  let last = 0;
  for (const { t, frame } of frames) {
    last = t;
    for (const e of s.update(frame, t)) {
      const h = toPadHitEvent(e, s);
      if (h) out.push(h);
    }
  }
  for (const e of s.stop(last)) {
    const h = toPadHitEvent(e, s);
    if (h) out.push(h);
  }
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
