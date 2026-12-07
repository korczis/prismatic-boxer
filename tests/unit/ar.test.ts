import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { COMBOS, TECHNIQUES } from '../../src/analysis/techniques';
import {
  ArSession, FIST_MASS_SHARE, forceEstimate, judgeStrike, padHitEvents, STRIKE_WINDOW,
  toPadHitEvent, type ArEvent, type WristSample,
} from '../../src/ar/judge';
import { detectionOf, drawPads } from '../../src/ar/overlay';
import {
  anchorOf, DEFAULT_CONFIG, docTables, drillLength, drillPlan, follow, handOf, LEAD_IN, LEVELS,
  PAD_KINDS, padName, padOfNumber, PADS, parseConfig, patternsFor, placePad, random, REST_BEATS,
  type DrillConfig,
} from '../../src/ar/pads';
import { sessionFromPads } from '../../src/ar/record';
import { REACTIONS, sparringAt, throwsOf } from '../../src/ar/sparring';
import {
  browserXr, padPosition, startXr, xrMode, type XrFrame, type XrSystem,
} from '../../src/ar/xr';
import { pose } from '../../src/demo/synth';
import { decodeFrame, encodeFrame } from '../../src/replay/trace';
import { validateSession } from '../../src/store/journal';
import { kindRates, reactionBars } from '../../src/ar/judge';
import { arGuide } from '../../src/ui/ar-guide';
import { DemoSource } from '../../src/vision/demo';
import { drawDetection } from '../../src/vision/draw';
import { LM, type PoseFrame } from '../../src/vision/types';

const FPS = 30;

/** Frames of the sparring partner for a drill, at a camera's rate, until `ms`. */
function sparring(c: DrillConfig, ms = 60_000, map = (f: PoseFrame | null) => f) {
  const at = sparringAt(drillPlan(c));
  const out: Array<{ t: number; frame: PoseFrame | null }> = [];
  for (let t = 0; t < ms; t += 1000 / FPS) out.push({ t, frame: map(at(t)) });
  return out;
}

/** Runs a session over frames until it ends; returns its events. */
function run(s: ArSession, frames: Array<{ t: number; frame: PoseFrame | null }>): ArEvent[] {
  const events: ArEvent[] = [];
  for (const { t, frame } of frames) {
    events.push(...s.update(frame, t));
    if (s.done) break;
  }
  return events;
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
      .toEqual({ level: 'hard', tempo: 180, combo: 1, rounds: 6, seed: 7 });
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
    expect(follow(null, a)).toBe(a);
    const b = follow(a, { x: 0.6, y: 0.3, unit: 0.15, lead: -1 });
    expect(b.x).toBeCloseTo(0.515);
    expect(b.lead).toBe(-1);
  });

  it('measures each pad where the demo athlete\'s fist lands', () => {
    // The calibration: at the peak of each punch the wrist lies inside its pad on hard.
    const a = anchorOf(pose('boxOrthodox', 2500)!, 'orthodox')!;
    const peaks = { jab: [150, 15], cross: [650, 16], hook: [1100 + 0.62 * 450, 15],
      uppercut: [1700 + 0.7 * 400, 16] } as const;
    for (const k of PAD_KINDS) {
      const [t, w] = peaks[k];
      const p = placePad(a, k, 'hard');
      const wr = pose('boxOrthodox', t)!.image[w];
      expect(Math.hypot(wr.x - p.x, wr.y - p.y), k).toBeLessThan(p.r);
    }
  });

  it('writes the tables docs/ar.md quotes', () => {
    const doc = readFileSync(new URL('../../docs/ar.md', import.meta.url), 'utf8');
    expect(doc, 'docs/ar.md: paste docTables() from src/ar/pads.ts').toContain(docTables());
    expect(docTables()).toContain(`| \`normal\` | ${LEVELS.normal.radius} |`);
  });
});

describe('hit judge', () => {
  it('a strike hits when its path enters the pad fast enough', () => {
    const at = (t: number, x: number, forward: number, speed = forward): WristSample =>
      ({ t, x, y: 0.5, forward, speed, world: { x, y: 0, z: -forward * 0.01 } });
    const trail = [at(0, 0.1, 0), at(33, 0.2, 2), at(66, 0.3, 3, 1)];
    const pad = { x: 0.3, y: 0.5, r: 0.05 };
    const j = judgeStrike(trail, 66, pad, 'forward', 2);
    expect(j).toMatchObject({ inside: true, speed: 3, hit: true });
    expect(j.stroke).toBeGreaterThan(0.2);
    expect(judgeStrike(trail, 66, pad, 'swing', 2.5).hit).toBe(false);
    expect(judgeStrike(trail, 66, { ...pad, x: 0.9 }, 'forward', 2).hit).toBe(false);
    expect(judgeStrike(trail, 66 + STRIKE_WINDOW + 100, pad, 'forward', 2).inside).toBe(false);
    expect(judgeStrike([], 0, pad, 'forward', 1)).toEqual({ inside: false, speed: 0, stroke: 0,
      hit: false });
  });

  it('estimates force as the kernel does: 2E / stroke', () => {
    expect(FIST_MASS_SHARE).toBeCloseTo(0.0223, 4);
    expect(forceEstimate(4, 0.4, 75)).toBeCloseTo((0.0223 * 75 * 16) / 0.4, 1);
    expect(forceEstimate(4, 0)).toBe(0);
  });

  it('scores the sparring partner on a normal drill: one slow reaction misses', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 4 };
    const s = new ArSession(c);
    const events = run(s, sparring(c));
    const end = events.find((e) => e.type === 'end');
    expect(end?.type).toBe('end');
    const sum = s.summary();
    expect(sum).toMatchObject({ targets: 8, hits: 7, misses: 1, stray: 0, punches: 7 });
    expect(sum.hitRate).toBeCloseTo(7 / 8);
    expect(sum.accuracy).toBe(1);
    expect(sum.byKind.straight).toBe(7);
    expect(sum.reactions[6]).toEqual({ index: 6, kind: 'jab', ms: null });
    // A jab lands half way through its 300 ms: the reaction plus that half and a frame or two.
    expect(sum.reactions[0].ms).toBeGreaterThanOrEqual(REACTIONS[0] + 150);
    expect(sum.reactions[0].ms).toBeLessThanOrEqual(REACTIONS[0] + 250);
    expect(sum.meanReactionMs).toBeGreaterThan(500);
    expect(sum.durationMs).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === 'spawn')).toHaveLength(8);
    expect(events[0]).toEqual({ type: 'start', t: 0 });
    expect(s.update(pose('idle', 0), 99999)).toEqual([]);
  });

  it('is harder on hard: late punches miss and go astray', () => {
    const easy = new ArSession({ ...DEFAULT_CONFIG, level: 'easy', combo: 3, rounds: 4 });
    run(easy, sparring(easy.config));
    expect(easy.summary()).toMatchObject({ hits: 12, misses: 0 });
    const hard = new ArSession({ ...DEFAULT_CONFIG, level: 'hard', combo: 3, rounds: 4 });
    run(hard, sparring(hard.config));
    const h = hard.summary();
    expect(h.misses).toBeGreaterThan(0);
    expect(h.stray).toBeGreaterThan(0);
    expect(h.accuracy).toBeLessThan(1);
  });

  it('takes hooks and uppercuts on their own pads', () => {
    const c = { ...DEFAULT_CONFIG, level: 'easy' as const, combo: 4, rounds: 2 };
    const s = new ArSession(c);
    run(s, sparring(c));
    const hit = s.pads.filter((p) => p.state === 'hit').map((p) => p.kind);
    expect(hit).toEqual(expect.arrayContaining(['hook', 'uppercut']));
    for (const p of s.pads.filter((x) => x.state === 'hit')) {
      expect(p.speed!).toBeGreaterThan(LEVELS.easy.speed);
      expect(p.force!).toBeGreaterThan(0);
      expect(p.point).not.toBeNull();
    }
  });

  it('waits for somebody before the first pad, and stops on demand', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 2 };
    const s = new ArSession(c);
    expect(s.update(null, 0)).toEqual([]);
    expect(s.start).toBeNull();
    expect(s.where(s.pads[0])).toBeNull();
    const at = sparringAt(s.pads);
    for (let t = 0; t <= LEAD_IN + 100; t += 1000 / FPS) s.update(at(t), t);
    expect(s.pads[0].state).toBe('live');
    expect(s.visible(LEAD_IN + 100)).toHaveLength(1);
    const ev = s.stop(LEAD_IN + 100);
    expect(ev.map((e) => e.type)).toEqual(['miss', 'end']);
    expect(s.summary()).toMatchObject({ targets: 1, hits: 0, misses: 1, hitRate: 0,
      accuracy: 0, meanReactionMs: null });
    expect(s.stop(LEAD_IN + 200)).toEqual([]);
    expect(s.visible(LEAD_IN + 100 + 10_000)).toHaveLength(0);
  });

  it('breaks a wrist\'s trail when the wrist is not seen', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 2 };
    const s = new ArSession(c);
    const f = pose('boxOrthodox', 2500)!;
    s.update(f, 0);
    s.update(f, 33);
    expect(s.trails.left).toHaveLength(2);
    const blind = { ...f, world: f.world.map((l, i) => (i === LM.lWrist
      ? { ...l, visibility: 0.1 } : l)) };
    s.update(blind, 66);
    expect(s.trails.left).toHaveLength(2);
    s.update(f, 99);
    expect(s.trails.left.at(-1)!.speed).toBe(0);
  });

  it('gives the same outcome for a recorded trace of the drill (the replay format)', () => {
    const c = { ...DEFAULT_CONFIG, rounds: 4 };
    const direct = padHitEvents(sparring(c), c);
    // Recorded and read back as a trace would be: landmarks quantised to the millimetre.
    const replayed = padHitEvents(sparring(c, 60_000, (f) => f && decodeFrame(
      encodeFrame(f, f.t))), c);
    expect(replayed.map((e) => [e.result, e.target, e.index]))
      .toEqual(direct.map((e) => [e.result, e.target, e.index]));
    expect(direct.filter((e) => e.result === 'hit')).toHaveLength(7);
    const hit = direct.find((e) => e.result === 'hit')!;
    expect(hit).toMatchObject({ hand: 'left', joint: 15, target: 'jab', number: 1 });
    expect(hit.velocity).toBeGreaterThan(1);
    expect(hit.forceEstimate).toBeGreaterThan(0);
    expect(hit.world).not.toBeNull();
    const miss = direct.find((e) => e.result === 'miss')!;
    expect(miss.point).not.toBeNull();
    expect(miss.world).toBeNull();
    expect(padHitEvents(sparring(c), c)).toEqual(direct);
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
    const at = sparringAt(plan);
    expect(at(0)).toEqual(pose('boxOrthodox', 2500, 0));
    expect(at(LEAD_IN + th[0].from + 1)).toEqual(pose('boxOrthodox', 1, LEAD_IN + th[0].from + 1));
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
    run(s, sparring(c));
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
    drawPads(ctx, s, mid, { width: 640, height: 480, mirror: false });
    expect(calls.filter((x) => x.startsWith('fillText'))).toHaveLength(s.visible(mid).length);
    const late = new ArSession(c);
    run(late, frames);
    const missed = late.pads.find((p) => p.state === 'miss')!;
    const m = canvas();
    drawPads(m.ctx, late, missed.resolvedAt! + 10, { width: 640, height: 480, mirror: true,
      fit: { x: 1.2, y: 1 } });
    expect(m.calls).toContain('lineTo(2)');
    const empty = canvas();
    drawPads(empty.ctx, new ArSession(c), 0, { width: 640, height: 480, mirror: false });
    expect(empty.calls.filter((x) => x.startsWith('ellipse'))).toHaveLength(0);
  });

  it('feeds the live charts: reaction per pad, hit rate per pad type', () => {
    const done = new ArSession(c);
    run(done, frames);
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
      const h = await startXr(sys, 'immersive-ar', () => [{ kind: 'jab', left: 0.5 }],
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

  it('hangs the pads at arm\'s reach, the lead side on the left', () => {
    const [x, y, z] = padPosition('jab');
    expect(x).toBeLessThan(0);
    expect(z).toBeLessThan(-0.4);
    expect(padPosition('uppercut')[1]).toBeGreaterThan(y);
    expect(padPosition('cross')[0]).toBeGreaterThan(0);
  });
});

describe('the page\'s guide', () => {
  it('explains every pad, every level and its numbers from the constants', () => {
    const html = arGuide();
    for (const k of PAD_KINDS) expect(html).toContain(padName(k));
    for (const l of Object.values(LEVELS)) expect(html).toContain(`${l.speed.toLocaleString('cs-CZ')} m/s`);
    expect(html).toContain(`${STRIKE_WINDOW} ms`);
    for (const id of ['steps', 'legend', 'method', 'limits', 'mistakes', 'more']) {
      expect(html).toContain(`data-testid="ar-guide-${id}"`);
    }
  });
});
