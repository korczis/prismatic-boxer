import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { optionFor, CHARTS, seriesFor } from '../../src/biomech/charts';
import { diagnose, DIAGNOSES, Hint, HINT_HOLD_MS, type Evidence } from '../../src/biomech/diagnose';
import { applies, format, metric, METRICS } from '../../src/biomech/metrics';
import { devPanelHtml, GROUPS, helpHtml, panelValue } from '../../src/biomech/panel';
import { HUD_KEY, loadPrefs, massOf, savePrefs } from '../../src/biomech/prefs';
import { channels, Recorder as Series } from '../../src/biomech/series';
import { CONNECTIONS, HEAT, heatIndex, ScreenPose, segmentOf } from '../../src/biomech/skeleton';
import { EMPTY, Recorder, Ring, WINDOW } from '../../src/biomech/telemetry';
import { Coach } from '../../src/analysis/coach';
import { pose, programmeAt, PROGRAMMES } from '../../src/demo/synth';
import { at, createTsBiomech, OUT, OUT_LEN, S, SEGMENTS } from '../../src/kernel/biomech';
import * as K from '../../src/kernel/biomech';
import { drawPose } from '../../src/vision/draw';
import { coverFit, FULL, place } from '../../src/vision/fit';

const TOKENS = {
  dark: true, ink: '#fff', muted: '#999', grid: '#333', surface: '#000', accent: '#d9f63f',
  palette: ['#1', '#2', '#3', '#4', '#5', '#6', '#7', '#8'],
};

describe('metric table', () => {
  it('documents every metric once: formula, unit, joints, a group the panels show', () => {
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
    const groups = GROUPS.map(([g]) => g);
    const out = createTsBiomech().step(pose('idle', 0)!);
    for (const m of METRICS) {
      expect(m.formula(K).length, m.id).toBeGreaterThan(5);
      expect(m.formula(K), m.id).not.toMatch(/undefined|NaN/);
      expect(groups, m.id).toContain(m.group);
      if (m.source === 'kernel') expect(m.slot!, m.id).toBeLessThan(OUT_LEN);
      if (m.anchor === 'joint') expect(m.joints.length, m.id).toBeGreaterThanOrEqual(2);
      expect(panelValue(m, out, EMPTY), m.id).not.toMatch(/undefined|NaN/);
    }
    expect(() => metric('nothing')).toThrow(/no metric nothing/);
  });

  it('labels what the camera cannot see as an estimate', () => {
    for (const id of ['punchForce', 'punchPower', 'punchEnergy', 'repWork', 'repPower',
      'kineticEnergy', 'mass', 'mechWork']) {
      expect(metric(id).estimate, id).toBe('estimate');
    }
    expect([metric('kcal').estimate, metric('met').estimate]).toEqual(['crude', 'crude']);
    expect(METRICS.filter((m) => ['N', 'J', 'W', 'kcal', 'kg'].includes(m.unit) && !m.estimate))
      .toEqual([]);
  });

  it('formats signs, estimates and missing values', () => {
    const si = metric('trunkRotation');
    expect(format({ ...si, digits: 1 }, -0.5)).toBe('-0.5 °');
    expect(format({ ...si, digits: 1 }, -0.04)).toBe('0.0 °');
    expect(format(si, -0.4)).toBe('0 °');
    expect(format(metric('punchForce'), 23.4)).toBe('≈23 N');
    expect(format(metric('punchForce'), null)).toBe('–');
    expect([applies(si, true), applies(si, false)]).toEqual([false, true]);
  });

  it('shows the kinetic chain after a punch by either hand', () => {
    const out = new Float32Array(OUT_LEN);
    const chain = metric('chainShoulder');
    expect(chain.value(out, 0, EMPTY)).toBeNull();
    out[at(S.PUNCH_COUNT_L + 1)] = 1;
    expect(chain.value(out, 0, EMPTY)).toBe(0);
    expect(metric('punchForce').value(out, 0, EMPTY)).toBeNull();
    expect(metric('punchForce').value(out, 1, EMPTY)).toBe(0);
  });

  it('generates the panel and the help from the tables', () => {
    const panel = devPanelHtml();
    for (const m of METRICS) expect(panel).toContain(`data-m="${m.id}"`);
    const help = helpHtml();
    for (const d of DIAGNOSES) expect(help).toContain(d.text);
    for (const s of SEGMENTS) expect(help).toContain(s.label);
    expect(help).toContain('hrubý odhad');
  });
});

describe('why nothing is counted', () => {
  const base = (): Evidence => {
    const out = new Float32Array(OUT_LEN);
    out[OUT.VIS + 15] = 1;
    out[at(S.KE_TOTAL)] = 5;
    return {
      frame: pose('idle', 0), out, state: { present: 1, circling: 0, reach: 1 }, detected: null,
      jumpy: false,
    };
  };
  const id = (e: Evidence) => diagnose(e)?.id ?? null;

  it('names the first reason that holds, and none while counting', () => {
    expect(id(base())).toBeNull();
    expect(id({ ...base(), frame: null })).toBe('nobody');
    expect(id({ ...base(), frame: null, detected: 'pushups' })).toBeNull();
    expect(id({ ...base(), state: { present: 0, circling: 0, reach: 0 } })).toBe('hidden');
    expect(id({ ...base(), jumpy: true })).toBe('jumpy');
    expect(id({ ...base(), state: { present: 1, circling: 1, reach: 0.1 } })).toBe('smallReach');
    expect(id({ ...base(), state: { present: 1, circling: -1, reach: 1 } })).toBe('slowCircles');
    const set = (slot: number, v: number) => {
      const e = base();
      (e.out as Float32Array)[slot] = v;
      return id(e);
    };
    expect(set(OUT.VIS + 15, 0.2)).toBe('wristsUnsure');
    expect(set(at(S.WRIST_SPEED_L), 1.5)).toBe('slowPunch');
    expect(set(at(S.KE_TOTAL), 0)).toBe('still');
  });

  it('changes the shown hint only after the reason has held', () => {
    const h = new Hint();
    const [a, b] = DIAGNOSES;
    expect(h.update(null, 0)).toBe(false);
    expect(h.update(a, 0)).toBe(false);
    expect(h.update(b, 100)).toBe(false);
    expect(h.update(a, 200)).toBe(false);
    expect(h.update(a, 200 + HINT_HOLD_MS - 1)).toBe(false);
    expect(h.update(a, 200 + HINT_HOLD_MS)).toBe(true);
    expect(h.shown).toBe(a);
  });
});

describe('telemetry', () => {
  it('keeps a window of timings and their percentiles', () => {
    const r = new Ring();
    expect(r.timing()).toEqual({ p50: 0, p95: 0, p99: 0 });
    for (let i = 1; i <= 100; i++) r.push(i);
    expect(r.timing()).toEqual({ p50: 50, p95: 95, p99: 99 });
    for (let i = 0; i < WINDOW; i++) r.push(7);
    expect([r.size, r.timing().p99]).toEqual([WINDOW, 7]);
  });

  it('counts frames, reads the analysers and compares the twins', () => {
    const rec = new Recorder();
    rec.observe(null, null);
    expect(rec.snapshot()).toMatchObject({ missed: 1, present: 0, reach: 0, speedup: 0 });
    rec.observe(pose('circlesForward', 250), new Coach());
    rec.time('twin', 4);
    rec.time('biomech', 2);
    expect(rec.snapshot()).toMatchObject({ posed: 1, present: 1, speedup: 2 });
    expect(rec.reach).toBeGreaterThan(0.9);
    rec.reset();
    expect(rec.snapshot()).toEqual(EMPTY);
  });
});

describe('live chart series', () => {
  const play = (fps: number, ms: number, rec = new Series(12, 5)) => {
    const b = createTsBiomech();
    let sampled = 0;
    for (let i = 0; (i * 1000) / fps < ms; i++) {
      const t = (i * 1000) / fps;
      if (rec.push(t, b.step(programmeAt(PROGRAMMES.shadowbox, t)!))) sampled++;
    }
    return { rec, b, sampled };
  };

  it('decimates 30 and 60 fps to at most the chart rate and keeps a rolling window', () => {
    for (const fps of [30, 60]) {
      const { rec, sampled } = play(fps, 10_000);
      expect(sampled / 10, `${fps} fps`).toBeLessThanOrEqual(12.1);
      expect(sampled / 10, `${fps} fps`).toBeGreaterThanOrEqual(9.5);
      expect(rec.size).toBe(60);
      const s = rec.series('wristSpeed:0');
      expect(s).toHaveLength(60);
      expect(s.every(([t], i) => i === 0 || t > s[i - 1][0])).toBe(true);
    }
  });

  it('loses no punch to the decimation, and forgets those outside the window', () => {
    const { rec, b } = play(60, 6000, new Series(1, 60));
    expect(rec.punches).toHaveLength(b.out[at(S.PUNCH_COUNT_L)] + b.out[at(S.PUNCH_COUNT_L + 1)]);
    expect(rec.punches.length).toBeGreaterThan(4);
    expect(rec.punches.every((p) => p.force > 0 && p.speed > K.PUNCH_ON)).toBe(true);
    rec.push(200_000, b.out);
    expect(rec.punches).toHaveLength(0);
    rec.clear();
    expect([rec.size, rec.series('wristSpeed:0'), rec.series('none')]).toEqual([0, [], []]);
  });

  it('stacks every segment of the body, and plots the elbow against its velocity', () => {
    expect(channels('energy')).toHaveLength(SEGMENTS.length);
    const { rec, b } = play(30, 3000);
    const sum = channels('energy').reduce((n, c) => n + rec.series(c.key).at(-1)![1], 0);
    expect(sum).toBeGreaterThanOrEqual(0);
    expect(rec.phase('elbowAngle:0', 'elbowOmega:0').at(-1)).toHaveLength(2);
    expect(b.kind).toBe('ts');
    for (const c of CHARTS) {
      const o = optionFor(c, rec, TOKENS) as { series: Array<{ id: string; data: unknown[] }> };
      const live = seriesFor(c, rec) as Array<{ id: string }>;
      expect(o.series.map((s) => s.id), c.id).toEqual(live.map((s) => s.id));
      expect(new Set(live.map((s) => s.id)).size).toBe(live.length);
    }
  });
});

describe('skeleton', () => {
  it('has the 35 pose connections, each coloured by its own segment', () => {
    expect(CONNECTIONS).toHaveLength(35);
    const name = (a: number, b: number) => SEGMENTS[segmentOf(a, b)].name;
    expect([name(11, 13), name(16, 18), name(27, 31), name(0, 1), name(11, 23)])
      .toEqual(['upperArmLeft', 'handRight', 'footLeft', 'head', 'trunk']);
    const out = new Float32Array(OUT_LEN);
    expect(heatIndex(out, 0, 75)).toBe(0);
    out[OUT.KE] = 1000;
    expect([heatIndex(out, 0, 75), heatIndex(out, 0, 0), HEAT.length]).toEqual([15, 0, 16]);
  });

  it('holds a still pose steady and starts afresh after a gap', () => {
    const p = new ScreenPose();
    const f = structuredClone(pose('idle', 0)!);
    p.smooth(f, 1000, 1000, false, FULL);
    const x = p.x[15];
    const moved = structuredClone(f);
    moved.image[15].x += 0.01;
    p.smooth({ ...moved, t: 33 }, 1000, 1000, false, FULL);
    expect(p.x[15] - x).toBeGreaterThan(0);
    expect(p.x[15] - x).toBeLessThan(9);
    p.smooth({ ...moved, t: 2000 }, 1000, 1000, false, FULL);
    expect(p.x[15] - x).toBeCloseTo(10, 2);
    p.reset();
    p.smooth({ ...f, t: 2033, image: f.image.slice(0, 20) }, 1000, 1000, true, FULL);
    expect(p.x[15]).toBeCloseTo(1000 - x, 2);
  });
});

describe('overlay over a cropped picture', () => {
  it('follows object-fit: cover, so a wrist lands on the hand', () => {
    // A 16:9 camera in a 4:3 box: a hand an eighth in from the frame's edge is at the box's edge.
    const f = coverFit(1280, 720, 400, 300);
    expect(f.x).toBeCloseTo(4 / 3, 6);
    expect([f.y, place(0.5, f.x)]).toEqual([1, 0.5]);
    expect(place(0.125, f.x)).toBeCloseTo(0, 6);
    expect(coverFit(720, 1280, 400, 300)).toEqual({ x: 1, y: expect.closeTo(64 / 27, 6) });
    expect(coverFit(0, 0, 400, 300)).toBe(FULL);
  });

  it('moves the plain skeleton the same way', () => {
    const at = (fit = FULL) => {
      const xs: number[] = [];
      const ctx = new Proxy({} as Record<string, unknown>, {
        get: (t, k: string) => (k in t ? t[k] : (x: number) => k === 'moveTo' && xs.push(x)),
        set: () => true,
      });
      drawPose(ctx as unknown as CanvasRenderingContext2D, pose('idle', 0), {
        width: 400, height: 300, mirror: false, accent: '#fff', fit,
      });
      return xs[1];
    };
    expect(at({ x: 4 / 3, y: 1 }) - 200).toBeCloseTo((at() - 200) * (4 / 3), 4);
  });
});

describe('overlay preferences', () => {
  const store = new Map<string, string>();
  beforeEach(() => vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  }));
  afterEach(() => {
    vi.unstubAllGlobals();
    store.clear();
  });

  it('survive broken storage and refuse a mass no body has', () => {
    const fresh = { hud: true, panel: null, massKg: null };
    expect(loadPrefs()).toEqual(fresh);
    for (const bad of ['{not json', 'null', '{"massKg":5,"panel":"x"}']) {
      store.set(HUD_KEY, bad);
      expect(loadPrefs()).toEqual(fresh);
    }
    savePrefs({ massKg: 82.5 });
    savePrefs({ hud: false, panel: 'none' });
    expect(loadPrefs()).toEqual({ hud: false, panel: 'none', massKg: 82.5 });
    expect([massOf(loadPrefs()), massOf({ hud: true, panel: null, massKg: null })])
      .toEqual([82.5, 75]);
  });
});
