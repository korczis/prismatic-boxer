import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { COMBOS, TECHNIQUES } from '../../src/analysis/techniques';
import {
  ArSession, AWAY, judgeStrike, kindRates, landing, MAX_STEP, MIN_REACTION, padHitEvents,
  reactionBars, STRIKE_WINDOW, SWEEP_MS, toPadHitEvent, type ArEvent, type WristSample,
} from '../../src/ar/judge';
import { detectionOf, drawPads } from '../../src/ar/overlay';
import {
  ANCHOR_TAU, anchorOf, DEFAULT_CONFIG, docTables, drillLength, drillPlan, FLAT, follow,
  GUARD_HOLD, handOf, LEAD_IN, LEVELS, PAD_KINDS, padName, padOfNumber, PADS, parseConfig,
  patternsFor, placePad, radiiOff, random, REST_BEATS, type DrillConfig, type Lens, type Level,
} from '../../src/ar/pads';
import { sessionFromPads } from '../../src/ar/record';
import { REACTIONS, sparringAt, throwsOf, type Partner } from '../../src/ar/sparring';
import {
  browserXr, padPosition, startXr, xrMode, type XrFrame, type XrSystem,
} from '../../src/ar/xr';
import { pose, type Motion } from '../../src/demo/synth';
import { createTsKernel } from '../../src/kernel';
import { shake } from '../../src/landing/lab';
import { decodeFrame, encodeFrame } from '../../src/replay/trace';
import { validateSession } from '../../src/store/journal';
import { HYPOTHETICAL_DEPTH } from '../../src/biomech/evidence';
import { arGuide } from '../../src/ui/ar-guide';
import { DemoSource } from '../../src/vision/demo';
import { drawDetection } from '../../src/vision/draw';
import { containFit, FULL } from '../../src/vision/fit';
import { LM, type PoseFrame } from '../../src/vision/types';

const FPS = 30;

/** The held guard and the countdown before the first pad, and the frame each of them costs. */
const BEFORE = GUARD_HOLD + LEAD_IN;
type Frames = Array<{ t: number; frame: PoseFrame | null }>;

interface Play {
  who?: Partner;
  lens?: Lens;
  fps?: number;
  map?: (f: PoseFrame, t: number, s: ArSession) => PoseFrame | null;
}

/** Plays the sparring partner against a session until it ends; the events and the frames. */
function play(s: ArSession, o: Play = {}): { events: ArEvent[]; frames: Frames } {
  s.lens = o.lens ?? FLAT;
  const at = sparringAt(s.pads, (t) => s.clockAt(t), o.who);
  const events: ArEvent[] = [];
  const frames: Frames = [];
  for (let t = 0; t < 90_000 && !s.done; t += 1000 / (o.fps ?? FPS)) {
    const f = at(t)!;
    const frame = o.map ? o.map(f, t, s) : f;
    frames.push({ t, frame });
    events.push(...s.update(frame, t));
  }
  return { events, frames };
}

/** The frames a drill on the partner plays. */
const sparring = (c: DrillConfig) => play(new ArSession(c)).frames;

/**
 * The athlete seen by a pinhole camera, from its world landmarks alone: `far` metres away at
 * chest height, `fov` degrees across the picture's longer side. Independent of placePad.
 */
function through(f: PoseFrame, o: { aspect: number; far: number; fov: number }): PoseFrame {
  const focal = (Math.max(1, o.aspect) / 2) / Math.tan((o.fov * Math.PI) / 360);
  return { ...f, image: f.world.map((w) => {
    const k = focal / (o.far + w.z);
    return { ...w, x: 0.5 + (w.x * k) / o.aspect, y: 0.5 + (w.y + 0.35) * k };
  }) };
}

/**
 * The pose with one arm swung about the vertical through its shoulder, the further the more it
 * reaches. `depth` is the share of true depth the pose carries: the arm swings in the room, then
 * loses its depth again.
 */
function aside(f: PoseFrame, side: 'left' | 'right', deg: number, depth = 1): PoseFrame {
  const [s, e, w] = side === 'left' ? [LM.lShoulder, LM.lElbow, LM.lWrist]
    : [LM.rShoulder, LM.rElbow, LM.rWrist];
  const c = f.world[s];
  const room = (l: { x: number; z: number }) => [l.x - c.x, (l.z - c.z) / depth];
  const [wx, wz] = room(f.world[w]);
  const reach = Math.hypot(wx, f.world[w].y - c.y, wz) / 0.55;
  const a = (Math.max(0, (reach - 0.5) * 2) * deg * Math.PI) / 180;
  const world = f.world.map((l, i) => {
    if (i !== e && i !== w) return l;
    const [x, z] = room(l);
    return { ...l, x: c.x + x * Math.cos(a) - z * Math.sin(a),
      z: c.z + (x * Math.sin(a) + z * Math.cos(a)) * depth };
  });
  return { ...f, world, image: f.image.map((l, i) => (i === e || i === w
    ? { ...l, x: 0.5 + world[i].x * 0.45 } : l)) };
}

/** A canvas context that records its calls. */
function canvas() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (o, k) => (k in o ? o[k as string] : (...a: unknown[]) => {
      calls.push(`${String(k)}(${a.length})`);
    }),
    set: (o, k, v) => {
      o[k as string] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('pads (data from TECHNIQUES and COMBOS)', () => {
  it('takes each pad\'s number and punch kind from the technique table', () => {
    for (const k of PAD_KINDS) {
      const t = TECHNIQUES.find((x) => x.id === PADS[k].technique)!;
      expect(PADS[k].number).toBe(t.numbers![PADS[k].role]);
      expect(PADS[k].accepts[0]).toBe(t.kind);
      expect(padName(k)).toBe(t.name);
      expect(padOfNumber(PADS[k].number)).toBe(k);
    }
    expect(PADS.cross.accepts).toEqual(['straight', 'overhand']);
    expect(padOfNumber(4)).toBeUndefined();
  });

  it('derives the combinations of every length from COMBOS', () => {
    expect(patternsFor(1)).toEqual(PAD_KINDS.map((k) => [k]));
    expect(patternsFor(2)[0]).toEqual(['jab', 'cross']);
    expect(patternsFor(3)[0]).toEqual(['jab', 'cross', 'hook']);
    expect(patternsFor(4)[0]).toEqual(['jab', 'cross', 'hook', 'uppercut']);
    for (const n of [2, 3, 4]) {
      for (const p of patternsFor(n)) {
        expect(p).toHaveLength(n);
        // Every combination opens with a known one: its numbers start a COMBOS sequence.
        const nums = p.map((k) => PADS[k].number);
        expect(COMBOS.some((c) => c.seq.slice(0, n).every((x, i) => nums[i] === x))).toBe(true);
      }
    }
  });

  it('reads a drill from the address, within its limits', () => {
    expect(parseConfig(new URLSearchParams())).toEqual(DEFAULT_CONFIG);
    expect(parseConfig(new URLSearchParams('level=hard&tempo=999&combo=0&rounds=x&seed=7')))
      .toEqual({ level: 'hard', tempo: 180, combo: 1, rounds: 6, seed: 7, stance: 'auto' });
    expect(parseConfig(new URLSearchParams('stance=southpaw')).stance).toBe('southpaw');
    expect(parseConfig(new URLSearchParams('stance=orthodox')).stance).toBe('orthodox');
    expect(parseConfig(new URLSearchParams('level=easy&tempo=10&rounds=50')).level).toBe('easy');
    expect(parseConfig(new URLSearchParams('level=nonsense')).level).toBe('normal');
  });

  it('plans combinations on the beat with rests, the same for the same seed', () => {
    const c = { ...DEFAULT_CONFIG, tempo: 60, combo: 2, rounds: 3 };
    const plan = drillPlan(c);
    expect(plan).toHaveLength(6);
    expect(plan.slice(0, 2).map((p) => [p.kind, p.at])).toEqual([['jab', 0], ['cross', 1000]]);
    expect(plan[2].at).toBe((2 + REST_BEATS) * 1000);
    expect(drillPlan(c)).toEqual(plan);
    expect(drillLength(plan, 'normal')).toBe(plan[5].at + LEVELS.normal.ttl);
    expect(drillLength([], 'easy')).toBe(LEVELS.easy.ttl);
    const r = random(5);
    const xs = [r(), r(), r()];
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(random(5)()).toBe(xs[0]);
  });

  it('places pads from the shoulders, on the lead side of the stance', () => {
    const f = pose('boxOrthodox', 2500)!;
    const a = anchorOf(f, 'orthodox')!;
    expect(a.lead).toBe(1);
    expect(anchorOf(f, 'southpaw')!.lead).toBe(-1);
    expect(anchorOf(f, null)!.lead).toBe(1);
    expect(a.unit).toBeCloseTo(0.152, 2);
    const jab = placePad(a, 'jab', 'normal');
    expect(jab.x).toBeGreaterThan(a.x);
    expect(jab.r).toBeCloseTo(LEVELS.normal.radius * a.unit);
    expect(placePad({ ...a, lead: -1 }, 'jab', 'normal').x).toBeLessThan(a.x);
    expect(anchorOf(null, null)).toBeNull();
    const hidden = { ...f, image: f.image.map((l, i) => (i === LM.lShoulder
      ? { ...l, visibility: 0.1 } : l)) };
    expect(anchorOf(hidden, null)).toBeNull();
    // A mirrored body (the left shoulder on the image's left) leads the other way.
    const flipped = { ...f, image: f.image.map((l) => ({ ...l, x: 1 - l.x })) };
    expect(anchorOf(flipped, 'orthodox')!.lead).toBe(-1);
    expect(anchorOf(flipped, 'southpaw')!.lead).toBe(1);
    expect(handOf('jab', 'orthodox')).toBe('left');
    expect(handOf('jab', 'southpaw')).toBe('right');
    expect(handOf('cross', null)).toBe('right');
  });

  it('follows the body slowly, and the lead side at once', () => {
    const a = { x: 0.5, y: 0.3, unit: 0.15, lead: 1 as const };
    expect(follow(null, a, 33)).toBe(a);
    const to = { x: 0.6, y: 0.3, unit: 0.15, lead: -1 as const };
    const b = follow(a, to, ANCHOR_TAU);
    expect(b.x).toBeCloseTo(0.6 - 0.1 / Math.E);
    expect(b.lead).toBe(-1);
    // The frame rate does not change how fast: two halves are one whole.
    expect(follow(follow(a, to, 50), to, 50).x).toBeCloseTo(follow(a, to, 100).x);
  });

  it('measures each pad where the demo athlete\'s fist lands', () => {
    // The calibration: at the peak of each punch the wrist lies inside its pad on hard.
    const a = anchorOf(pose('boxOrthodox', 2500)!, 'orthodox')!;
    const peaks = { jab: [150, 15], cross: [650, 16], hook: [1100 + 0.66 * 450, 15],
      uppercut: [1700 + 0.7 * 400, 16] } as const;
    for (const k of PAD_KINDS) {
      const [t, w] = peaks[k];
      const p = placePad(a, k, 'hard');
      const wr = pose('boxOrthodox', t)!.image[w];
      expect(radiiOff(wr, p, 1), k).toBeLessThan(0.5);
    }
  });

  it('is the same circle on the body in every picture shape', () => {
    const f = pose('boxOrthodox', 2500)!;
    for (const aspect of [4 / 3, 16 / 9, 9 / 16]) {
      // The same flat picture, cut to another shape: x is a share of another width.
      const cut = { ...f, image: f.image.map((l) => ({ ...l, x: 0.5 + (l.x - 0.5) / aspect })) };
      const a = anchorOf(cut, 'orthodox', aspect)!;
      const one = anchorOf(f, 'orthodox')!;
      expect(a.unit).toBeCloseTo(one.unit);
      for (const k of PAD_KINDS) {
        const p = placePad(a, k, 'normal', { aspect, perspective: false });
        const q = placePad(one, k, 'normal');
        expect((p.x - 0.5) * aspect).toBeCloseTo(q.x - 0.5);
        expect([p.y, p.r]).toEqual([expect.closeTo(q.y), expect.closeTo(q.r)]);
      }
    }
  });

  it('writes the tables docs/ar.md quotes', () => {
    const doc = readFileSync(new URL('../../docs/ar.md', import.meta.url), 'utf8');
    expect(doc, 'docs/ar.md: paste docTables() from src/ar/pads.ts').toContain(docTables());
    expect(docTables()).toContain(`| \`normal\` | ${LEVELS.normal.radius} |`);
  });
});

describe('hit judge', () => {
  const sample = (t: number, x: number, o: Partial<WristSample> = {}): WristSample => ({ t, at: t,
    x, y: 0.5, forward: 0, speed: 0, world: { x, y: 0, z: 0 }, reach: 0.5, length: 0.55,
    inward: 0, home: false, cut: false, ...o });
  const opts = { mode: 'forward' as const, minSpeed: 2, aspect: 1, guardLength: 0.55 };

  it('reads where a straight punch reached furthest, not where the guard rested', () => {
    const trail = [sample(0, 0.3, { home: true }), sample(33, 0.5, { forward: 3, speed: 1 }),
      sample(66, 0.8, { forward: 1, reach: 0.99 }), sample(99, 0.6)];
    expect(landing(trail, 99, 'straight')).toBe(2);
    expect(landing(trail, 99 + STRIKE_WINDOW + 100, 'straight')).toBeNull();
    expect(landing([], 0, 'straight')).toBeNull();
    const at = (x: number) => ({ x, y: 0.5, r: 0.05 });
    expect(judgeStrike(trail, 2, at(0.8), opts)).toMatchObject({ speed: 3, hit: true });
    // The guard rested in this pad and the punch landed far from it.
    expect(judgeStrike(trail, 2, at(0.3), opts).hit).toBe(false);
    expect(judgeStrike(trail, 2, at(0.3), opts).off).toBeCloseTo(10);
    expect(judgeStrike(trail, 2, at(0.8), { ...opts, mode: 'swing' }).hit).toBe(false);
    // Speed from before the hand was home again is another punch's.
    const rested = [sample(0, 0.3, { forward: 9 }), sample(33, 0.3, { home: true }),
      sample(66, 0.8, { forward: 1 })];
    expect(judgeStrike(rested, 2, at(0.8), opts)).toMatchObject({ speed: 1, hit: false });
    // An arm at the lens has no length and no speed: the landing point decides.
    const lens = [sample(0, 0.3, { home: true }), sample(33, 0.8, { length: 0.17 })];
    expect(judgeStrike(lens, 1, at(0.8), opts)).toMatchObject({ speed: null, hit: true });
    expect(judgeStrike(lens, 1, at(0.8), { ...opts, guardLength: null }).hit).toBe(false);
  });

  it('waits for a swing to end, but not for ever', () => {
    const hook = [0, -0.4, -0.2, 0].map((inward, i) => sample(i * 33, 0.5, { inward }));
    expect(landing(hook, 66, 'hook')).toBeNull();
    expect(landing(hook, 66, 'hook', true)).toBe(3);
    expect(landing([...hook, sample(132, 0.5, { inward: -0.1 })], 66, 'hook')).toBe(3);
    expect(landing([...hook, sample(66 + SWEEP_MS, 0.5, { inward: 0.01 })], 66, 'hook')).toBe(4);
    const up = [0, 0.3, -0.2, -0.1].map((y, i) => sample(i * 33, 0.5, { world: { x: 0, y,
      z: 0 } }));
    expect(landing(up, 66, 'uppercut')).toBe(2);
  });

  it('scores the sparring partner on a normal drill: one slow reaction misses', () => {
    const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 4 });
    const { events } = play(s);
    const sum = s.summary();
    expect(sum).toMatchObject({ targets: 8, hits: 7, misses: 1, punches: 7, stray: 0 });
    expect(sum.hitRate).toBeCloseTo(7 / 8);
    // The last combination is 1-1: the slow jab comes too late for its pad and lands on the next.
    expect(sum.accuracy).toBe(1);
    expect(sum.byKind.straight).toBe(7);
    expect(sum.reactions[6]).toEqual({ index: 6, kind: 'jab', ms: null });
    // A jab lands half way through its 300 ms: the reaction plus that half, give or take frames.
    expect(sum.reactions[0].ms).toBeGreaterThanOrEqual(REACTIONS[0] + 100);
    expect(sum.reactions[0].ms).toBeLessThanOrEqual(REACTIONS[0] + 200);
    expect(sum.meanReactionMs).toBeGreaterThan(500);
    expect(events.filter((e) => e.type === 'spawn')).toHaveLength(8);
    expect(events.slice(0, 4).map((e) => (e.type === 'count' ? e.left : e.type)))
      .toEqual([3, 2, 1, 'start']);
    expect(s.update(pose('idle', 0), 999_999)).toEqual([]);
  });

  // In time for every pad but the slow reactions: what is left to miss is the judge's doing.
  const slow: Record<Level, number> = { easy: 0, normal: 2, hard: 3 };
  for (const who of ['boxOrthodox', 'boxSouthpaw', 'boxFrontal'] as const) {
    for (const level of ['easy', 'normal', 'hard'] as const) {
      it(`judges all four pads of ${who} on ${level}`, () => {
        const s = new ArSession({ ...DEFAULT_CONFIG, level, combo: 4, rounds: 4, tempo: 60 });
        play(s, { who });
        expect(s.summary()).toMatchObject({ targets: 16, hits: 16 - slow[level],
          stray: slow[level] });
        expect(s.stance).toBe(who === 'boxSouthpaw' ? 'southpaw' : 'orthodox');
        // Thrown at the lens, a straight punch has no measured speed; a swing still has one.
        for (const p of s.pads.filter((x) => x.state === 'hit')) {
          expect(p.speed === null).toBe(who === 'boxFrontal' && PADS[p.kind].speed === 'forward');
        }
      });
    }
  }

  for (const [shape, aspect] of [['4:3', 4 / 3], ['16:9', 16 / 9], ['9:16', 9 / 16]] as const) {
    for (const far of [2, 2.5]) {
      for (const fov of [60, 75]) {
        it(`hits through a ${shape} camera ${far} m away, ${fov} degrees wide`, () => {
          const s = new ArSession({ ...DEFAULT_CONFIG, combo: 4, rounds: 4, tempo: 60 });
          play(s, { who: 'boxFrontal', lens: { aspect, perspective: true },
            map: (f) => through(f, { aspect, far, fov }) });
          expect(s.summary()).toMatchObject({ targets: 16, hits: 14 });
          expect(s.analyzer.aspect).toBe(aspect);
        });
      }
    }
  }

  it('does not count the right punch thrown past its pad', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) {
      for (const who of ['boxOrthodox', 'boxFrontal'] as const) {
        const s = new ArSession({ ...DEFAULT_CONFIG, level, rounds: 4 });
        // The lead hand rests in guard in front of its pad and jabs 45 degrees outwards.
        const depth = who === 'boxFrontal' ? 0.3 : 1;
        const { events } = play(s, { who, map: (f) => aside(f, 'left', 45, depth) });
        const jabs = s.pads.filter((p) => p.kind === 'jab');
        expect(events.some((e) => e.type === 'stray' && e.hand === 'left' && e.kind === 'straight'),
          `${who} ${level}: the jab is recognised`).toBe(true);
        expect(jabs.filter((p) => p.state === 'hit'), `${who} ${level}`).toHaveLength(0);
        expect(s.pads.some((p) => p.kind === 'cross' && p.state === 'hit')).toBe(true);
      }
    }
  });

  it('reads the model\'s own pose: the drawing filter hides a punch at the lens', () => {
    const score = (who: Partner, hands: 'raw' | 'filtered') => {
      const k = createTsKernel();
      const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 8 });
      const at = sparringAt(s.pads, (t) => s.clockAt(t), who);
      for (let t = 0; !s.done; t += 1000 / FPS) {
        const raw = at(t)!;
        const calm = k.smooth(raw);
        s.update(calm, t, hands === 'raw' ? raw : calm);
      }
      return s.summary();
    };
    for (const who of ['boxOrthodox', 'boxSouthpaw', 'boxFrontal'] as const) {
      expect(score(who, 'raw'), who).toMatchObject({ targets: 16, hits: 14 });
    }
    // A minimum-jerk punch rests at both ends, so the filter lets the slowest two through.
    expect(score('boxFrontal', 'filtered').hits).toBeLessThanOrEqual(2);
  });

  it.each([0, 4])('hits the pads facing the lens at 30 fps on the camera path, %i cm of jitter',
    (cm) => {
      const k = createTsKernel();
      const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 8 });
      const at = sparringAt(s.pads, (t) => s.clockAt(t), 'boxFrontal');
      for (let t = 0; t < 60_000 && !s.done; t += 1000 / 30) {
        const raw = shake(at(t)!, t, cm);
        s.update(k.smooth(raw), t, raw);
      }
      // The partner is too slow for two of the pads; 4 cm of jitter costs none of the others.
      expect(s.summary()).toMatchObject({ targets: 16, hits: 14 });
    });

  it.each(['plank', 'plankHigh', 'lunges', 'lungesLean', 'jacks', 'jacksLowArms'] as Motion[])(
    '%s in front of the pads hits nothing', (motion) => {
      for (const cm of [0, 4]) {
        const k = createTsKernel();
        const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 8 });
        let from: number | null = null;
        for (let t = 0; t < 60_000 && !s.done; t += 1000 / 30) {
          // The guard starts the drill; then the athlete moves over, within a second.
          if (s.phase === 'run') from ??= t;
          const guard = pose('boxOrthodox', 2500, t)!;
          const other = pose(motion, from === null ? 0 : t - from, t)!;
          const part = from === null ? 0 : Math.min(1, (t - from) / 1000);
          const mix = (a: PoseFrame['world'], b: PoseFrame['world']) => a.map((l, i) => ({ ...b[i],
            x: l.x + (b[i].x - l.x) * part, y: l.y + (b[i].y - l.y) * part,
            z: l.z + (b[i].z - l.z) * part }));
          const raw = shake({ t, world: mix(guard.world, other.world),
            image: mix(guard.image, other.image) }, t, cm);
          const events = s.update(k.smooth(raw), t, raw);
          // Leaving the guard may read as one punch; the exercise itself never does.
          if (part === 1 && t - from! > 1500) {
            expect(events.filter((e) => e.type === 'stray'), `${cm} cm at ${t}`).toEqual([]);
          }
        }
        expect(s.done, `${cm} cm`).toBe(true);
        expect(s.summary(), `${cm} cm`).toMatchObject({ targets: 16, hits: 0 });
        // Without a guard before it, the exercise does not start a drill.
        const idle = new ArSession(DEFAULT_CONFIG);
        const calm = createTsKernel();
        for (let t = 0; t < 20_000; t += 1000 / 30) {
          const raw = shake(pose(motion, t, t)!, t, cm);
          idle.update(calm.smooth(raw), t, raw);
        }
        expect(idle.phase, `${cm} cm`).toBe('wait');
      }
    });

  it('needs to be told of a southpaw whose depth the camera lost', () => {
    const flat = (f: PoseFrame) => ({ ...f, world: f.world.map((l) => ({ ...l, z: l.z * 0.15 })) });
    const score = (stance: DrillConfig['stance']) => {
      const s = new ArSession({ ...DEFAULT_CONFIG, level: 'easy', rounds: 4, stance });
      play(s, { who: 'boxSouthpaw', map: flat });
      return { stance: s.stance, hits: s.summary().hits };
    };
    // Read as orthodox, a punch comes from the wrong hand: only a late one meets a pad.
    const auto = score('auto');
    const told = score('southpaw');
    expect(auto.stance).toBeNull();
    expect(told.stance).toBe('southpaw');
    expect(auto.hits).toBeLessThanOrEqual(2);
    expect(told.hits).toBeGreaterThanOrEqual(auto.hits + 2);
  });

  it('counts a punch already under way, not its time', () => {
    const s = new ArSession({ ...DEFAULT_CONFIG, combo: 1, rounds: 2 }, [
      { index: 0, combo: 0, kind: 'jab', at: 1000 }]);
    for (let t = 0; !s.done; t += 1000 / FPS) {
      const d = s.clockAt(t);
      // The jab starts 80 ms before its pad goes up.
      s.update(pose('boxOrthodox', d !== null && d >= 920 && d < 1220 ? d - 920 : 2500, t), t);
    }
    expect(s.pads[0]).toMatchObject({ state: 'hit', early: true });
    expect(s.pads[0].reactionMs).toBeLessThan(MIN_REACTION);
    expect(s.summary()).toMatchObject({ hits: 1, meanReactionMs: null });
  });

  it('starts only after a guard held in a good picture', () => {
    const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 2 });
    const feed = (f: (t: number) => PoseFrame | null, from: number, ms: number) => {
      const events: ArEvent[] = [];
      for (let t = from; t < from + ms; t += 1000 / FPS) events.push(...s.update(f(t), t));
      return events;
    };
    const guard = (t: number) => pose('boxOrthodox', 2500, t);
    expect(feed(() => null, 0, 500)).toEqual([]);
    expect(s.waiting).toBe('nobody');
    expect(s.where(s.pads[0])).toBeNull();
    expect(s.clockAt(0)).toBeNull();
    feed((t) => pose('idle', t), 500, 3000);
    expect([s.phase, s.waiting]).toEqual(['wait', 'guard']);
    // Too far to one side: the guard is up and the picture is not right.
    feed((t) => {
      const f = guard(t)!;
      return { ...f, image: f.image.map((l) => ({ ...l, x: l.x + 0.3 })) };
    }, 3500, 2000);
    expect([s.phase, s.waiting]).toEqual(['wait', 'framing']);
    expect(feed(guard, 5500, GUARD_HOLD + 200).map((e) => e.type)).toEqual(['count']);
    // Leaving during the countdown holds it, then sends the drill back to waiting.
    expect(feed(() => null, 6700, AWAY + 100).map((e) => e.type)).toEqual(['pause']);
    expect(s.phase).toBe('wait');
    feed(guard, 7900, BEFORE + 300);
    expect(s.pads[0].state).toBe('live');
    expect(s.visible()).toHaveLength(1);
    const t = 7900 + BEFORE + 300;
    expect(s.stop(t).map((e) => e.type)).toEqual(['miss', 'end']);
    expect(s.summary()).toMatchObject({ targets: 1, hits: 0, misses: 1, hitRate: 0,
      accuracy: 0, meanReactionMs: null });
    expect(s.stop(t)).toEqual([]);
  });

  it('stands still through a hidden tab: a minute without frames is half a second', () => {
    const s = new ArSession(DEFAULT_CONFIG);
    const guard = (t: number) => pose('boxOrthodox', 2500, t);
    let t = 0;
    for (; s.clock < 500; t += 1000 / FPS) s.update(guard(t), t);
    const before = s.clock;
    s.update(guard(t + 60_000), t + 60_000);
    expect(s.clock - before).toBe(MAX_STEP);
    expect(s.trails.left).toHaveLength(1);
    expect(s.done).toBe(false);
    expect(s.pads.filter((p) => p.state === 'miss')).toHaveLength(0);
    expect(s.summary().durationMs).toBeLessThan(1100);
  });

  it('pauses while nobody is in view and goes on after a new guard', () => {
    const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 4 });
    let left: number | null = null;
    const { events } = play(s, { map: (f, t, x) => {
      if (left === null && x.clock > 2200) left = t;
      return left !== null && t - left < 60_000 ? null : f;
    } });
    expect(events.filter((e) => e.type === 'pause')).toHaveLength(1);
    expect(events.filter((e) => e.type === 'start')).toHaveLength(2);
    expect(s.done).toBe(true);
    expect(s.summary().hits).toBeGreaterThanOrEqual(6);
    const plan = drillLength(s.pads, 'normal');
    expect(s.summary().durationMs).toBeLessThanOrEqual(plan + 100);
  });

  it('a person who leaves for good has thrown nothing and trained nothing', () => {
    const s = new ArSession(DEFAULT_CONFIG);
    let t = 0;
    for (; t < 60_000; t += 1000 / FPS) s.update(t < 100 ? pose('idle', t) : null, t);
    s.stop(t);
    expect(s.summary()).toMatchObject({ targets: 0, punches: 0, durationMs: 0 });
  });

  it('breaks a wrist\'s trail when the wrist is not seen', () => {
    const s = new ArSession({ ...DEFAULT_CONFIG, rounds: 2 });
    const f = pose('boxOrthodox', 2500)!;
    s.update(f, 0);
    s.update(f, 33);
    expect(s.trails.left.map((p) => p.cut)).toEqual([true, false]);
    const blind = { ...f, world: f.world.map((l, i) => (i === LM.lWrist
      ? { ...l, visibility: 0.1 } : l)) };
    s.update(blind, 66);
    expect(s.trails.left).toHaveLength(2);
    s.update(f, 99);
    expect(s.trails.left.at(-1)).toMatchObject({ speed: 0, cut: true });
  });

  it('gives the same outcome for a recorded trace of the drill (the replay format)', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 4 };
    const frames = sparring(c);
    const direct = padHitEvents(frames, c);
    // Recorded and read back as a trace would be: landmarks quantised to the millimetre.
    const replayed = padHitEvents(frames.map(({ t, frame }) => ({ t,
      frame: frame && decodeFrame(encodeFrame(frame, frame.t)) })), c);
    expect(replayed.map((e) => [e.result, e.target, e.index]))
      .toEqual(direct.map((e) => [e.result, e.target, e.index]));
    expect(direct.filter((e) => e.result === 'hit')).toHaveLength(7);
    const hit = direct.find((e) => e.result === 'hit')!;
    expect(hit).toMatchObject({ hand: 'left', joint: 15, target: 'jab', number: 1 });
    expect(hit.velocity).toBeGreaterThan(1);
    expect(hit).not.toHaveProperty('forceEstimate');
    expect(hit.world).not.toBeNull();
    const miss = direct.find((e) => e.result === 'miss')!;
    expect(miss.point).not.toBeNull();
    expect(miss.world).toBeNull();
    expect(padHitEvents(frames, c)).toEqual(direct);
  });

  it('turns only hits and misses into plain hit events', () => {
    const s = new ArSession(DEFAULT_CONFIG);
    expect(toPadHitEvent({ type: 'start', t: 0 }, s)).toBeNull();
    // A drill cut short before anybody was seen: no pad, no event.
    expect(padHitEvents([{ t: 0, frame: null }], DEFAULT_CONFIG)).toEqual([]);
  });
});

describe('sparring partner', () => {
  it('throws each pad\'s punch a reaction after it, never two at once', () => {
    const plan = drillPlan({ ...DEFAULT_CONFIG, tempo: 180, rounds: 4 });
    const th = throwsOf(plan);
    expect(th).toHaveLength(plan.length);
    th.forEach((x, i) => {
      expect(x.from).toBeGreaterThanOrEqual(plan[i].at + REACTIONS[i % REACTIONS.length]);
      if (i) expect(x.from).toBeGreaterThan(th[i - 1].to);
    });
    // It throws by the drill's clock, and stands in guard while that does not run.
    expect(sparringAt(plan, () => null)(7)).toEqual(pose('boxOrthodox', 2500, 7));
    expect(sparringAt(plan, () => th[0].from + 1)(7)).toEqual(pose('boxOrthodox', 1, 7));
  });

  it('plays through the demo source', async () => {
    vi.useFakeTimers();
    let now = 0;
    const got: Array<PoseFrame | null> = [];
    const src = new DemoSource((t) => pose('idle', t), { now: () => now, fps: 10 });
    await src.start((f) => got.push(f));
    now = 100;
    vi.advanceTimersByTime(100);
    src.stop();
    vi.useRealTimers();
    expect(got.length).toBeGreaterThanOrEqual(2);
    expect(got[1]!.t).toBe(100);
  });
});

describe('journal record', () => {
  it('is one valid shadowboxing block with the drill\'s score', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 4 };
    const s = new ArSession(c);
    play(s);
    const rec = sessionFromPads(s.summary(), { id: 'run-1', source: 'demo',
      startedAt: new Date('2026-12-07T10:00:00') });
    expect(validateSession(rec)).toEqual([]);
    expect(rec.blocks[0].detail).toMatchObject({ straight: 7, padTargets: 8, padHits: 7,
      padMisses: 1, padAccuracy: 100 });
    expect(rec.blocks[0].detail!.padReactionMs).toBe(s.summary().meanReactionMs);
    const none = sessionFromPads({ ...s.summary(), meanReactionMs: null, byKind: { hook: 0 } }, {
      id: 'run-2', source: 'camera', startedAt: new Date('2026-12-07T10:00:00') });
    expect(none.blocks[0].detail!.padReactionMs).toBeUndefined();
    expect(none.blocks[0].detail!.hook).toBeUndefined();
  });
});

describe('overlay', () => {
  const c = { ...DEFAULT_CONFIG, rounds: 4 };
  const s = new ArSession(c);
  const frames = sparring(c);
  let mid = 0;
  for (const { t, frame } of frames) {
    s.update(frame, t);
    if (s.pads.some((p) => p.state === 'hit') && s.pads.some((p) => p.state === 'live')) {
      mid = t;
      break;
    }
  }

  it('shows trails, a cone to each live pad and the guard', () => {
    const f = frames.find((x) => x.t >= mid)!.frame;
    const d = detectionOf(s, f, mid);
    expect(d.trails.left.length).toBeGreaterThan(2);
    expect(d.cones.length).toBeGreaterThan(0);
    expect(d.guard).not.toBeNull();
    expect(detectionOf(s, null, mid)).toMatchObject({ cones: [], guard: null });
    const { ctx, calls } = canvas();
    drawDetection(ctx, d, { width: 640, height: 480, mirror: true });
    expect(calls.filter((x) => x.startsWith('fill('))).toHaveLength(d.cones.length);
    expect(calls).toContain('arc(6)');
    // A cone whose shoulder is the target's centre has no direction: it is left out.
    const inside = { ...d, cones: [{ ...d.cones[0], to: d.cones[0].from }], guard: {
      at: { x: 0.5, y: 0.5 }, up: false } };
    const two = canvas();
    drawDetection(two.ctx, inside, { width: 640, height: 480, mirror: false, fit: { x: 1, y: 1 } });
    expect(two.calls.filter((x) => x.startsWith('fill('))).toHaveLength(0);
  });

  it('draws live, hit and missed pads with their numbers', () => {
    const { ctx, calls } = canvas();
    drawPads(ctx, s, { width: 640, height: 480, mirror: false });
    expect(calls.filter((x) => x.startsWith('fillText'))).toHaveLength(s.visible().length);
    const late = new ArSession(c);
    for (const { t, frame } of frames) {
      if (late.update(frame, t).some((e) => e.type === 'miss')) break;
    }
    const m = canvas();
    drawPads(m.ctx, late, { width: 640, height: 480, mirror: true,
      fit: { x: 1.2, y: 1 } });
    expect(m.calls).toContain('lineTo(2)');
    const empty = canvas();
    drawPads(empty.ctx, new ArSession(c), { width: 640, height: 480, mirror: false });
    expect(empty.calls.filter((x) => x.startsWith('arc'))).toHaveLength(0);
    // Reduced motion: the outcome stands at its own size, the trails are left out.
    const still = canvas();
    drawPads(still.ctx, s, { width: 640, height: 480, mirror: false, still: true });
    expect(still.calls.filter((x) => x.startsWith('fillText'))).toHaveLength(s.visible().length);
    const d = { trails: { left: [{ x: 0, y: 0, hot: true }, { x: 1, y: 1, hot: true }, { x: 0,
      y: 1, hot: true, cut: true }], right: [] }, cones: [], guard: null };
    const lines = (o: { still?: boolean }) => {
      const x = canvas();
      drawDetection(x.ctx, d, { width: 100, height: 100, mirror: false, ...o });
      return x.calls.filter((k) => k.startsWith('lineTo')).length;
    };
    expect([lines({}), lines({ still: true })]).toEqual([1, 0]);
  });

  it('shows the whole picture in any box', () => {
    expect(containFit(16, 9, 100, 100)).toEqual({ x: 1, y: 9 / 16 });
    expect(containFit(9, 16, 100, 100)).toEqual({ x: 9 / 16, y: 1 });
    expect(containFit(0, 9, 100, 100)).toBe(FULL);
  });

  it('feeds the live charts: reaction per pad, hit rate per pad type', () => {
    const done = new ArSession(c);
    play(done);
    const bars = reactionBars(done.pads);
    expect(bars).toHaveLength(8);
    expect(bars.filter((b) => !b.hit)).toHaveLength(1);
    expect(bars.find((b) => !b.hit)!.value).toBe(LEVELS.normal.ttl);
    expect(bars[0].name).toBe('1·1');
    const rates = kindRates(done.pads);
    expect(rates.map((r) => r.kind)).toEqual(['jab', 'cross']);
    expect(rates[0].rate).toBeLessThan(100);
    expect(kindRates(new ArSession(c).pads)[0].rate).toBeNull();
  });
});

describe('WebXR', () => {
  const xr = (supported: string[], fail = false): XrSystem => ({
    isSessionSupported: (m) => (fail ? Promise.reject(new Error('no')) : Promise.resolve(
      supported.includes(m))),
    requestSession: () => Promise.reject(new Error('not in a test')),
  });

  it('offers AR before VR, and nothing without WebXR', async () => {
    expect(await xrMode(xr(['immersive-ar', 'immersive-vr']))).toBe('immersive-ar');
    expect(await xrMode(xr(['immersive-vr']))).toBe('immersive-vr');
    expect(await xrMode(xr([]))).toBeNull();
    expect(await xrMode(xr([], true))).toBeNull();
    expect(await xrMode(undefined)).toBeNull();
    expect(browserXr()).toBeUndefined();
  });

  it('opens a session, draws each eye of every posed frame and reports its end', async () => {
    const gl = new Proxy({} as Record<string, unknown>, {
      get: (o, k) => (k in o ? o[k as string] : (...a: unknown[]) => {
        o.calls = [...(o.calls as string[] ?? []), `${String(k)}(${a.length})`];
        return {};
      }),
    });
    const g = globalThis as unknown as Record<string, unknown>;
    g.document = { createElement: () => ({ getContext: () => gl }) };
    g.XRWebGLLayer = class {
      framebuffer = null;
      getViewport() {
        return { x: 0, y: 0, width: 64, height: 64 };
      }
    };
    const eye = new Float32Array(16).fill(0).map((_, i) => (i % 5 ? 0 : 1));
    const view = { projectionMatrix: eye, transform: { inverse: { matrix: eye } } };
    const queued: Array<(t: number, f: XrFrame) => void> = [];
    class Session extends EventTarget {
      renderState: { baseLayer?: unknown } = {};
      updateRenderState(st: { baseLayer: unknown }) {
        this.renderState = st;
      }
      requestReferenceSpace() {
        return Promise.resolve({});
      }
      requestAnimationFrame(cb: (t: number, f: XrFrame) => void) {
        return queued.push(cb);
      }
      end() {
        this.dispatchEvent(new Event('end'));
        return Promise.resolve();
      }
    }
    const asked: string[] = [];
    const sys: XrSystem = {
      isSessionSupported: () => Promise.resolve(true),
      requestSession: (m) => {
        asked.push(m);
        return Promise.resolve(new Session() as never);
      },
    };
    let ended = 0;
    try {
      const h = await startXr(sys, 'immersive-ar', () => [{ kind: 'jab', left: 0.5,
        stance: null }],
        () => ended++);
      expect(asked).toEqual(['immersive-ar']);
      queued.shift()!(0, { getViewerPose: () => null });
      expect(h.frames).toBe(0);
      queued.shift()!(16, { getViewerPose: () => ({ views: [view, view] }) });
      expect(h.frames).toBe(1);
      expect((gl.calls as string[]).filter((c) => c.startsWith('viewport'))).toHaveLength(2);
      expect(h.mode).toBe('immersive-ar');
      await h.end();
      expect(ended).toBe(1);
    } finally {
      delete g.document;
      delete g.XRWebGLLayer;
    }
  });

  it('closes a session that opened and cannot draw', async () => {
    const g = globalThis as unknown as Record<string, unknown>;
    g.document = { createElement: () => ({ getContext: () => null }) };
    let closed = 0;
    const session = { end: () => {
      closed++;
      return Promise.reject(new Error('already gone'));
    } };
    try {
      await expect(startXr({ isSessionSupported: () => Promise.resolve(true),
        requestSession: () => Promise.resolve(session as never) }, 'immersive-vr', () => [],
      () => undefined)).rejects.toThrow('no WebGL');
      expect(closed).toBe(1);
    } finally {
      delete g.document;
    }
  });

  it('hangs the pads at arm\'s reach, the lead side on the left', () => {
    const [x, y, z] = padPosition('jab');
    expect(x).toBeLessThan(0);
    expect(z).toBeLessThan(-0.4);
    expect(padPosition('uppercut')[1]).toBeGreaterThan(y);
    expect(padPosition('cross')[0]).toBeGreaterThan(0);
    expect(padPosition('jab', 'southpaw')[0]).toBe(-x);
  });
});

describe('the page\'s guide', () => {
  it('explains every pad, every level and its numbers from the constants', () => {
    const html = arGuide();
    for (const k of PAD_KINDS) expect(html).toContain(padName(k));
    for (const l of Object.values(LEVELS)) expect(html).toContain(`${l.speed.toLocaleString('cs-CZ')} m/s`);
    // The speed is a threshold of the judge, labelled for what it rests on.
    expect(html).toContain(HYPOTHETICAL_DEPTH.cs);
    expect(html).toContain(`${STRIKE_WINDOW} ms`);
    for (const id of ['steps', 'legend', 'method', 'limits', 'mistakes', 'more']) {
      expect(html).toContain(`data-testid="ar-guide-${id}"`);
    }
  });
});
