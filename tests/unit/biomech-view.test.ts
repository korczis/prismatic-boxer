import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { optionFor, CHARTS, seriesFor } from '../../src/biomech/charts';
import {
  diagnose, DIAGNOSES, Hint, HINT_HOLD_MS, MIN_FPS, type Evidence,
} from '../../src/biomech/diagnose';
import { hypotheticalText } from '../../src/biomech/evidence';
import { Hud, LAYERS, type HudView } from '../../src/biomech/hud';
import { applies, format, metric, METRICS } from '../../src/biomech/metrics';
import { devPanelHtml, GROUPS, helpHtml, panelValue } from '../../src/biomech/panel';
import { HUD_KEY, loadPrefs, massOf, savePrefs } from '../../src/biomech/prefs';
import { channels, Recorder as Series } from '../../src/biomech/series';
import { CONNECTIONS, HEAT, heatIndex, ScreenPose, segmentOf } from '../../src/biomech/skeleton';
import { EMPTY, Recorder, Ring, WINDOW } from '../../src/biomech/telemetry';
import { Coach } from '../../src/analysis/coach';
import { modelWindmill } from './helpers';
import { pose, programmeAt, PROGRAMMES } from '../../src/demo/synth';
import {
  at, createTsBiomech, MAX_GAP_MS, OUT, OUT_LEN, S, SEGMENTS,
} from '../../src/kernel/biomech';
import * as K from '../../src/kernel/biomech';
import { drawPose } from '../../src/vision/draw';
import { coverFit, FULL, place } from '../../src/vision/fit';
import { LM } from '../../src/vision/types';

const BOXING = { ...EMPTY, boxing: 1 };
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
    for (const id of ['punchForce', 'punchEnergy', 'chainShoulder', 'sway', 'repWork', 'repPower',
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
    // A model of an assumed mass carries its label and the mass (the default, in a test).
    expect(format(metric('punchForce'), 23.4)).toBe(`≈23 N · ${hypotheticalText().cs}`);
    expect(hypotheticalText().cs).toMatch(/^Hypotetické: model, předpokládaná hmotnost [\d,]+ kg$/);
    expect(format(metric('punchForce'), null)).toBe('–');
    expect([applies(si, true), applies(si, false)]).toEqual([false, true]);
  });

  it('shows a punch, a lead and the sway only once they were measured', () => {
    const out = new Float32Array(OUT_LEN);
    const chain = metric('chainShoulder');
    expect(chain.value(out, 0, BOXING)).toBeNull();
    out[at(S.PUNCH_COUNT_L + 1)] = 1;
    expect(chain.value(out, 0, BOXING)).toBeNull();
    out[at(S.CHAIN_SHOULDER_OK)] = 1;
    expect(chain.value(out, 0, BOXING)).toBe(0);
    expect(metric('punchForce').value(out, 0, BOXING)).toBeNull();
    expect(metric('punchForce').value(out, 1, BOXING)).toBe(0);
    expect(metric('sway').value(out, 0, BOXING)).toBeNull();
    out[at(S.FEET_SEEN)] = 1;
    expect(metric('sway').value(out, 0, BOXING)).toBe(0);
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
      jumpy: false, gapMs: 33,
    };
  };
  const id = (e: Evidence) => diagnose(e)?.id ?? null;

  it('names the first reason that holds, and none while counting', () => {
    expect(id(base())).toBeNull();
    expect(id({ ...base(), frame: null })).toBe('nobody');
    expect(id({ ...base(), frame: null, detected: 'pushups' })).toBeNull();
    expect(id({ ...base(), state: { present: 0, circling: 0, reach: 0 } })).toBe('hidden');
    expect(id({ ...base(), jumpy: true })).toBe('jumpy');
    expect(id({ ...base(), gapMs: MAX_GAP_MS + 1 }), 'under MIN_FPS poses a second')
      .toBe('fewFrames');
    expect(id({ ...base(), gapMs: MAX_GAP_MS })).toBeNull();
    expect(id({ ...base(), gapMs: 400, state: { present: 0, circling: 0, reach: 0 } }),
      'nobody to measure: that comes first').toBe('hidden');
    expect(MIN_FPS).toBe(4);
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

describe('arm circles as the real pose model reads them', () => {
  it('are no punches, and need no hint while they count', () => {
    const b = createTsBiomech();
    const coach = new Coach();
    const rec = new Recorder();
    const chart = new Series();
    const hint = new Hint();
    const force = metric('punchForce');
    for (const f of modelWindmill()) {
      coach.update(f, f.t);
      const out = b.step(f);
      rec.observe(f, coach);
      chart.push(f.t, out, rec.boxing === 1);
      expect(force.value(out, 0, rec.snapshot())).toBeNull();
      hint.update(diagnose({
        frame: f, out, state: rec, detected: coach.detectedExercise, jumpy: false, gapMs: 33,
      }), f.t);
      expect(hint.shown).toBeNull();
    }
    expect(coach.armCircles.snapshot().forward).toBe(6);
    // The hands are fast enough for the kernel; the analyser says it is not boxing.
    expect(b.out[at(S.PUNCH_COUNT_L)] + b.out[at(S.PUNCH_COUNT_L + 1)]).toBeGreaterThan(0);
    expect(chart.punches).toEqual([]);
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
    expect(rec.timed('draw', () => 'drawn')).toBe('drawn');
    expect(rec.rings.draw.size).toBe(1);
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
    const speed = optionFor(CHARTS[0], rec, TOKENS) as { series: Array<{ id: string; tooltip: {
      formatter(p: { value: number[] }): string } }> };
    const mark = speed.series.find((s) => s.id === 'punches')!;
    // Each number with its class (src/biomech/evidence.ts): the peak indicative, the force a model.
    // A punch's speed carries no information at any measured rate: no number, only why.
    expect(mark.tooltip.formatter({ value: [1, 3.44, 22.6, 1] })).toBe('úder P: – (Orientačně · '
      + `kamera je na toto měření pomalá (potřeba ≥ 120 snímků/s)), ≈ 23 N (${
        hypotheticalText().cs})`);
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

  it('draws a joint of unknown confidence as unseen (#19)', () => {
    const p = new ScreenPose();
    const f = structuredClone(pose('idle', 0)!);
    delete f.image[11].visibility;
    f.image[13].visibility = Number.NaN;
    f.image[15].visibility = Number.POSITIVE_INFINITY;
    f.image[16].visibility = 2;
    p.smooth(f, 1000, 1000, false, FULL);
    expect([p.vis[11], p.vis[13], p.vis[15], p.vis[16]]).toEqual([0, 0, 0, 1]);
    // Smoothed on: a joint whose confidence turns unknown fades out, never towards 1.
    const g = structuredClone(f);
    g.image[16].visibility = Number.NaN;
    p.smooth({ ...g, t: 33 }, 1000, 1000, false, FULL);
    expect(p.vis[16]).toBeLessThan(1);
    expect(Number.isFinite(p.vis[16])).toBe(true);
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

describe('HUD layers', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A canvas context that records what is written on it. */
  function surface() {
    const texts: string[] = [];
    const dashes: number[][] = [];
    const strokeAlphas: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (t, k: string) => {
        if (k === 'measureText') return (s: string) => ({ width: s.length * 7 });
        if (k === 'fillText') return (s: string) => texts.push(s);
        if (k === 'setLineDash') return (d: number[]) => dashes.push(d);
        if (k === 'stroke') return () => strokeAlphas.push(Number(t.globalAlpha ?? 1));
        return k in t ? t[k] : () => ({});
      },
      set: (t, k: string, v) => {
        t[k] = v;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    return { ctx, texts, dashes, strokeAlphas };
  }
  const view: HudView = {
    width: 800, height: 600, dpr: 1, fit: FULL, guide: false, mirror: false, reducedMotion: false,
    massKg: 75,
  };
  const draw = (f: ReturnType<typeof pose>, v = view, tel = EMPTY) => {
    const s = surface();
    const hud = new Hud();
    const b = createTsBiomech();
    if (f) hud.draw(s.ctx, f, b.step(f), tel, v, 0);
    else hud.draw(s.ctx, null, b.out, tel, v, 0);
    return { ...s, hud };
  };

  it('draws every layer for a seen body and nothing for nobody or half a pose', () => {
    const f = pose('shadowbox', 100)!;
    expect(draw(f).hud.drawn).toEqual(LAYERS.filter((l) => l.id !== 'raw-confidence')
      .map((l) => l.id));
    expect(draw(f, { ...view, guide: true }).hud.drawn).not.toContain('panel');
    expect(draw(null).hud.drawn).toEqual([]);
    expect(draw({ ...f, image: f.image.slice(0, 10) }).hud.drawn).toEqual([]);
  });

  it('dashes a joint it is unsure of, and writes nothing where it has no evidence', () => {
    const f = structuredClone(pose('shadowbox', 100)!);
    expect(draw(f).dashes).toEqual([]);
    for (const ls of [f.image, f.world]) ls[15].visibility = 0.3;
    expect(draw(f).dashes.length).toBeGreaterThan(0);
    const all = draw(f).texts.filter((t) => t.startsWith('v ')).length;
    for (const ls of [f.image, f.world]) ls[15].visibility = 0.05;
    expect(draw(f).texts.filter((t) => t.startsWith('v '))).toHaveLength(all - 1);
  });

  it('keeps only the essential readouts on a phone', () => {
    const f = pose('shadowbox', 100)!;
    const angle = (t: string) => t.startsWith('θ');
    expect(draw(f).texts.some(angle)).toBe(true);
    expect(draw(f, { ...view, width: 330, height: 250 }).texts.some(angle)).toBe(false);
  });

  it('blends raw detector confidence over the smoothed pose only when debug is enabled', () => {
    const f = structuredClone(pose('shadowbox', 100)!);
    f.world[LM.lShoulder].visibility = 0.9;
    f.world[LM.lElbow].visibility = 0.4;
    f.world[LM.lWrist].visibility = 0.8;
    f.world[LM.rShoulder].visibility = 0.8;
    f.world[LM.rElbow].visibility = 0.7;
    f.world[LM.rWrist].visibility = 0.6;
    const plain = draw(f);
    expect(plain.hud.drawn).not.toContain('raw-confidence');
    const timings = new Recorder();
    timings.time('detect', 42);
    const debug = draw(f, { ...view, raw: f, debug: true, fps: 24, detectMs: 42,
      delegate: 'GPU', videoWidth: 640, videoHeight: 360, captureFps: 30 }, timings.snapshot());
    expect(debug.hud.drawn).toContain('raw-confidence');
    expect(debug.texts).toContain('RAW + vyhlazená kostra · kosti i body');
    expect(debug.texts).toContain('α = jistota · tyrkys ≥50 % · jantar <50 %');
    expect(debug.texts).toContain('640×360 · pose 24 fps · model 42 ms · GPU');
    expect(debug.texts).toContain('capture @30 fps · inference p95 42 ms');
    expect(debug.texts).toContain('RAW L SH/LO/ZA 90/40/80 BLOK · RAW P SH/LO/ZA 80/70/60 OK');

    const raw = structuredClone(f);
    raw.image[13].visibility = 0.37;
    const blended = draw(f, { ...view, raw, debug: true });
    expect(blended.strokeAlphas).toContain(0.37);
  });
});

describe('biomechanics with the hips or the reach out of sight', () => {
  it('lets the trunk rotation rate fade when the hips are hidden', () => {
    const b = createTsBiomech();
    const f = structuredClone(pose('idle', 0)!);
    b.step(f);
    f.world[11].z += 0.05;
    const moving = b.step({ ...f, t: 33 })[at(S.TRUNK_ROTATION_VEL)];
    f.world[23].visibility = 0.1;
    const hidden = b.step({ ...f, t: 66 });
    expect(Math.abs(hidden[at(S.TRUNK_ROTATION_VEL)])).toBeLessThan(Math.abs(moving));
    expect(metric('trunkRotation').value(hidden, 0, EMPTY)).toBeNull();
  });

  it('keeps the furthest reach even when the hand drifts on after the punch has ended', () => {
    const b = createTsBiomech();
    const f = structuredClone(pose('shadowbox', 400)!);
    const z = f.world[15].z;
    const step = (i: number, out: number) => {
      f.world[15].z = z - out;
      return b.step({ ...f, t: i * 33 });
    };
    let i = 0;
    step(i++, 0);
    for (; i < 6; i++) step(i, i * 0.09);
    let o = b.out;
    while (o[at(S.PUNCH_COUNT_L)] === 0 && i < 60) o = step(i++, 0.45);
    const ended = o[at(S.PUNCH_REACH_L)];
    for (let k = 1; k < 6; k++) o = step(i++, 0.45 + k * 0.01);
    expect(o[at(S.PUNCH_COUNT_L)]).toBe(1);
    expect(o[at(S.PUNCH_REACH_L)]).toBeGreaterThan(ended);
  });
});
