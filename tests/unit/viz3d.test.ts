import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  Color, type LineSegments, type Mesh, type MeshBasicMaterial, PerspectiveCamera, Vector3,
}
  from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TECHNIQUES } from '../../src/analysis/techniques';
import { METRICS, type Metric } from '../../src/biomech/metrics';
import { pose, programmeAt, PROGRAMMES } from '../../src/demo/synth';
import {
  at, OUT, S, SAMPLING_MAX, sampledShare, SEGMENTS,
}
  from '../../src/kernel/biomech';
import { demoTrace } from '../../src/replay/demo';
import { EXERCISES, LM, type PoseFrame } from '../../src/vision/types';
import {
  chainOf, clipOf, colourValues, direction, eventsFrom, figureClip, frameOf, jointSpeed, LIVE_MS,
  MAX_FRAMES, motionTrack, scaleOf, SPEED_FULL, techniqueById, Track, velocityOf, windowOf,
} from '../../src/viz3d/clip';
import { estimateLines, estimateNote } from '../../src/viz3d/common';
import * as G from '../../src/viz3d/geometry';
import { placeBoxes, type LabelBox, type Placed } from '../../src/viz3d/labels';
import {
  availableLayers, defaultLayers, isSegmentMetric, knownLayers, layer, layerMetrics, LAYERS,
  readoutMetrics,
} from '../../src/viz3d/registry';
import {
  ADAPT_FRAMES, FRAME_BUDGET_MS, MIN_SCALE, QUALITY, qualityFor, Shared, shared,
} from '../../src/viz3d/renderer';
import {
  ATTRIBUTES, attributesOf, cameraText, embedParams, mergeSpec, parseCamera, parseSpec, SPEC_SCHEMA,
  specFromAttributes,
} from '../../src/viz3d/spec';
import {
  COLORS, glassMaterial, scaleColour, segmentRadius, Stage, type StageFrame,
} from '../../src/viz3d/stage';

const frameAt = (motion: Parameters<typeof pose>[0], t: number) => pose(motion, t, t)!;

function trackOf(programme: keyof typeof PROGRAMMES, ms: number, boxing: boolean | null = null) {
  const tr = new Track({ name: programme });
  tr.boxingHint = boxing;
  for (let t = 0; t < ms; t += 1000 / 30) tr.push(programmeAt(PROGRAMMES[programme], t), t);
  return tr;
}

describe('viz3d geometry', () => {
  const f = frameAt('idle', 0);
  const pos = new Float32Array(G.N3);
  const vis = new Float32Array(33);
  G.toScene(f.world, pos, vis);

  it('maps world landmarks to the scene: y up, the camera on +z', () => {
    expect(pos[LM.nose * 3 + 1]).toBeCloseTo(-f.world[LM.nose].y, 5);
    expect(pos[LM.nose * 3 + 2]).toBeCloseTo(-f.world[LM.nose].z, 5);
    expect(pos[LM.lShoulder * 3]).toBeCloseTo(f.world[LM.lShoulder].x, 5);
    const p = new Float32Array(G.N3);
    const v = new Float32Array(33);
    G.toScene([{ x: 1, y: 2, z: 3 }], p, v);
    expect([v[0], v[1], p[3]]).toEqual([1, 0, 0]);
  });

  it('lifts a picture to metres when no world pose exists', () => {
    const lifted = G.liftImage(f.image);
    const w = Math.hypot(lifted[11].x - lifted[12].x, lifted[11].y - lifted[12].y);
    expect(w).toBeCloseTo(G.SHOULDER_M, 2);
    const noHips = f.image.map((l, i) => (i === 23 || i === 24 ? { ...l, visibility: 0 } : l));
    expect(G.liftImage(noHips)[11].y).toBeCloseTo(0, 2);
    const flat = f.image.map((l) => ({ ...l, x: 0.5, y: 0.5 }));
    expect(G.liftImage(flat)[0].x).toBe(0);
    expect(G.liftImage([])).toHaveLength(33);
  });

  it('interpolates, measures and draws joint angles', () => {
    const out = new Float32Array(3);
    expect([...G.lerpInto([0, 0, 0], [2, 4, 6], 0.5, out)]).toEqual([1, 2, 3]);
    expect(G.dist3([0, 0, 0, 3, 4, 0], 0, 1)).toBe(5);
    const p = [1, 0, 0, 0, 0, 0, 0, 1, 0];
    expect(G.angleAt(p, 0, 1, 2)).toBeCloseTo(90);
    expect(G.angleAt([0, 0, 0, 0, 0, 0, 1, 0, 0], 0, 1, 2)).toBe(0);
    const arc = new Float32Array(9);
    expect(G.arcInto(p, 0, 1, 2, 1, arc)).toBe(true);
    expect([...arc.slice(0, 3)]).toEqual([1, 0, 0]);
    expect(arc[7]).toBeCloseTo(1);
    expect(Math.hypot(arc[3], arc[4], arc[5])).toBeCloseTo(1);
    expect(G.arcInto([0, 0, 0, 0, 0, 0, 1, 0, 0], 0, 1, 2, 1, arc)).toBe(false);
    // A straight joint draws its first direction.
    expect(G.arcInto([1, 0, 0, 0, 0, 0, 2, 0, 0], 0, 1, 2, 1, arc)).toBe(true);
    expect(arc[6]).toBeCloseTo(1);
    const one = new Float32Array(3);
    expect(G.arcInto(p, 0, 1, 2, 1, one, 1)).toBe(true);
    expect(one[0]).toBeCloseTo(1);
  });

  it('finds the floor under the lowest seen joint and the base of support on it', () => {
    const floor = G.floorOf(pos, vis);
    expect(floor).toBeCloseTo(-0.88 - G.FLOOR_PAD, 1);
    expect(G.floorOf(pos, new Float32Array(33))).toBeNaN();
    const pts = G.contactPoints(pos, vis, floor);
    expect(pts.length).toBe(12);
    expect(G.contactPoints(pos, vis, Number.NaN)).toEqual([]);
    const hull = G.convexHull(pts);
    expect(G.margin([0, 0], hull)).toBeGreaterThan(0);
    expect(G.margin([0, 1], hull)).toBeLessThan(0);
    expect(G.margin([0, 0], hull.slice(0, 2))).toBe(-Infinity);
    expect(G.margin([0, 0], [[0, 0], [0, 0], [0, 0]])).toBe(0);
  });

  it('takes the convex hull, counter-clockwise, without inner points', () => {
    const sq: Array<[number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]];
    expect(G.convexHull(sq)).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    expect(G.convexHull([[0, 0], [1, 1]])).toEqual([[0, 0], [1, 1]]);
  });

  it('measures headings and wraps angles', () => {
    expect(G.heading([0, 0, 0, 1, 0, 1], 0, 1)).toBeCloseTo(45);
    expect(G.wrap180(190)).toBe(-170);
    expect(G.wrap180(-180)).toBe(180);
    const m = [0, 0, 0];
    G.midInto([0, 0, 0, 2, 4, 6], 0, 1, m);
    expect(m).toEqual([1, 2, 3]);
  });
});

describe('viz3d spec', () => {
  it('reads every field of the schema and nothing else', () => {
    const full = {
      technique: 'jab', sequence: ['jab', 'cross'], frames: [{ t: 0, joints: [[0, 0, 0]] }],
      trace: 'x.json', events: [{ t: 1, kind: 'hit', joint: 15, point: [0, 0, 0], force: 9 }],
      layers: ['body'], style: { body: 'none', opacity: 0.5, colorBy: 'speed', highlight: 'auto',
        target: false },
      camera: 'side', playback: { autoplay: false, loop: false, speed: 0.5, ghosts: 2, at: 0.3 },
      controls: 'full', label: 'L', renderer: '2d',
    };
    const { spec, errors } = parseSpec(full);
    expect(errors).toEqual([]);
    expect(Object.keys(spec).sort()).toEqual(Object.keys(SPEC_SCHEMA.properties).sort());
    expect(spec).toEqual(full);
    expect(SPEC_SCHEMA.properties.technique.enum).toEqual(TECHNIQUES.map((t) => t.id));
  });

  it('drops what is wrong and says why, without failing', () => {
    expect(parseSpec(null).errors).toEqual(['the spec is not an object']);
    const { spec, errors } = parseSpec({
      nope: 1, technique: 'nothing', sequence: ['jab', 'x'], frames: [{ t: 0 }, 'x'],
      events: [{ t: 0, joint: 99 }, { t: 1, point: [0] }, { t: 2, force: -1 }, { t: 3, kind: 'x' },
        {}], style: { highlight: 'some', body: 'x' }, camera: 'sideways',
      playback: { speed: 9, ghosts: 9.4, at: -1 }, controls: 'x', renderer: 'x',
      layers: ['a', 3], trace: 4,
    });
    expect(errors).toEqual(expect.arrayContaining([
      'unknown field nope', 'technique: no technique nothing', 'sequence: no technique x',
      expect.stringMatching(/^frames/), expect.stringMatching(/^events/),
      expect.stringMatching(/^style.highlight/), expect.stringMatching(/^camera/),
    ]));
    expect(spec.technique).toBeUndefined();
    expect(spec.sequence).toEqual(['jab']);
    expect(spec.frames).toEqual([]);
    expect(spec.events).toEqual([]);
    expect(spec.playback).toEqual({ speed: 2, ghosts: 4, at: 0 });
    expect(spec.layers).toEqual(['a']);
    expect(spec.controls).toBeUndefined();
    expect(spec.trace).toBeUndefined();
    expect(parseSpec({ style: { highlight: [1, -1, 40, 2.5, 3] } }).spec.style?.highlight)
      .toEqual([1, 3]);
    expect(parseSpec({ trace: { a: 1 } }).spec.trace).toEqual({ a: 1 });
  });

  it('reads a camera as a preset, an object or text', () => {
    expect(parseCamera('top')).toBe('top');
    expect(parseCamera('-30,100,99')).toEqual({ yaw: 330, pitch: 85, dist: 8 });
    expect(parseCamera({ yaw: 10, pitch: 0, dist: 0 })).toEqual({ yaw: 10, pitch: 0, dist: 1.2 });
    expect(parseCamera('1,2')).toBeNull();
    expect(parseCamera(5)).toBeNull();
    expect(cameraText({ yaw: 10.4, pitch: 5.6, dist: 3.21 })).toBe('10,6,3.2');
  });

  it('flattens a spec into attributes and back', () => {
    const spec = parseSpec({
      technique: 'hook', sequence: ['jab'], layers: ['body', 'hits'], camera: { yaw: 10, pitch: 5,
        dist: 3 }, trace: 'a.json', label: 'x', controls: 'none', renderer: '2d',
      playback: { speed: 0.5, ghosts: 1, at: 0.25, loop: false, autoplay: true },
      style: { body: 'glass', opacity: 0.4, colorBy: 'speed', target: true, highlight: [15, 16] },
    }).spec;
    const attrs = attributesOf(spec);
    expect(Object.keys(attrs).sort()).toEqual([...ATTRIBUTES].sort());
    expect(specFromAttributes((n) => attrs[n] ?? null).spec).toEqual(spec);
    expect(attributesOf({ camera: 'side', style: { highlight: 'none' } }))
      .toEqual({ camera: 'side', highlight: 'none' });
    const flags = specFromAttributes((n) => ({ loop: '', autoplay: 'false', target: '0',
      highlight: 'auto', layers: '' } as Record<string, string>)[n] ?? null).spec;
    expect(flags.playback).toEqual({ loop: true, autoplay: false });
    expect(flags.style).toEqual({ target: false, highlight: 'auto' });
    expect(flags.layers).toEqual([]);
  });

  it('reads an embed address from its query or its hash', () => {
    expect(embedParams({ search: '?technique=jab', hash: '' }).get('technique')).toBe('jab');
    expect(embedParams({ search: '', hash: '#/?technique=hook' }).get('technique')).toBe('hook');
    expect(embedParams({ search: '?', hash: '#technique=x' }).get('technique')).toBe('x');
  });
});

describe('viz3d spec with attributes over it', () => {
  it('an attribute that says what moves replaces the base movement and its events', () => {
    const base = { sequence: ['jab', 'cross'], events: [{ t: 1 }], camera: 'top' as const,
      style: { opacity: 0.3 }, playback: { loop: false } };
    expect(mergeSpec(base, { technique: 'hook', playback: { speed: 2 } })).toEqual({
      technique: 'hook', camera: 'top', style: { opacity: 0.3 }, playback: { loop: false, speed: 2 } });
    expect(mergeSpec(base, { camera: 'side' })).toMatchObject({ sequence: ['jab', 'cross'],
      events: [{ t: 1 }], camera: 'side' });
  });
});

describe('viz3d layer registry', () => {
  it('derives each metric layer from what metrics say of themselves', () => {
    expect(layerMetrics(layer('angles')!).map((m) => m.id))
      .toEqual(METRICS.filter((m) => m.angle !== undefined).map((m) => m.id));
    expect(layerMetrics(layer('segments')!)).toHaveLength(SEGMENTS.length);
    expect(layerMetrics(layer('trails')!).map((m) => m.id)).toEqual(['wristSpeed']);
    expect(layerMetrics(layer('force')!).map((m) => m.id)).toEqual(['punchForce', 'punchEnergy']);
    expect(layerMetrics(layer('chain')!).map((m) => m.id))
      .toEqual(['trunkRotation', 'chainShoulder', 'chainHip']);
    expect(layerMetrics(layer('balance')!).map((m) => m.id)).toEqual(['sway']);
    expect(layerMetrics(layer('body')!)).toEqual([]);
    expect(isSegmentMetric(METRICS.find((m) => m.id === 'kineticEnergy')!)).toBe(false);
    expect(layer('nothing')).toBeUndefined();
  });

  it('shows a new metric in its layer and drops a layer with nothing to draw', () => {
    const extra = { ...METRICS.find((m) => m.id === 'wristSpeed')!, id: 'ankleSpeed',
      joints: [27, 28] } as Metric;
    expect(layerMetrics(layer('trails')!, [...METRICS, extra]).map((m) => m.id))
      .toContain('ankleSpeed');
    const bare = availableLayers([]).map((l) => l.id);
    expect(bare).toEqual(LAYERS.filter((l) => !l.select).map((l) => l.id));
    expect(availableLayers()).toHaveLength(LAYERS.length);
  });

  it('names its defaults, known layers and readouts', () => {
    expect(defaultLayers('embed')).toEqual(['body', 'skeleton', 'trails', 'hits']);
    expect(defaultLayers('lab')).toContain('angles');
    expect(knownLayers(['hits', 'x', 'body'])).toEqual(['body', 'hits']);
    expect(readoutMetrics(['com']).map((m) => m.id)).toEqual(METRICS
      .filter((m) => m.anchor === 'com').map((m) => m.id));
    expect(readoutMetrics(['body'])).toEqual([]);
  });
});

describe('viz3d tracks and clips', () => {
  it('keeps samples, interpolates between them and starts over when time runs back', () => {
    const tr = new Track();
    expect([tr.start, tr.end, tr.duration, tr.index(5)]).toEqual([0, 0, 0, 0]);
    const pos = new Float32Array(G.N3);
    const vis = new Float32Array(33);
    expect(tr.sample(0, pos, vis)).toBeNull();
    expect(tr.push(null, 0)).toBeNull();
    tr.push(frameAt('idle', 0), 0);
    tr.push(frameAt('shadowbox', 100), 100);
    tr.push(frameAt('shadowbox', 200), 200);
    expect(tr.index(150)).toBe(1);
    expect(tr.index(-5)).toBe(0);
    expect(tr.index(999)).toBe(2);
    const a = tr.sample(150, pos, vis)!;
    expect(a.t).toBe(100);
    const w = LM.lWrist * 3;
    expect(pos[w]).toBeCloseTo((tr.samples[1].pos[w] + tr.samples[2].pos[w]) / 2, 5);
    expect(tr.sample(500, pos, vis)!.t).toBe(200);
    tr.push(frameAt('idle', 50), 50);
    expect(tr.samples).toHaveLength(1);
  });

  it('keeps only the last seconds of a live source and recycles their buffers', () => {
    const tr = new Track({ live: true });
    for (let t = 0; t <= LIVE_MS + 1000; t += 100) tr.push(frameAt('idle', t), t);
    expect(tr.start).toBeGreaterThanOrEqual(1000 - 100);
    expect(tr.duration).toBeLessThanOrEqual(LIVE_MS + 100);
  });

  it('knows boxing by the punches of the pose before the filter, as the training view does', () => {
    // The filtered pose stands with its arms down, so only the pose before it can be boxing.
    const boxing = (withRaw: boolean) => {
      const tr = new Track({ live: true });
      for (let t = 0; t <= 9000; t += 1000 / 30) {
        const calm = pose('idle', t, t);
        if (withRaw) tr.push(calm, t, pose('boxOrthodox', t, t));
        else tr.push(calm, t);
      }
      return tr.samples.at(-1)!.boxing;
    };
    expect(boxing(true)).toBe(1);
    expect(boxing(false)).toBe(0);
  });

  it('lifts frames without world landmarks and says so', () => {
    const tr = new Track();
    const f = frameAt('idle', 0);
    tr.push({ ...f, world: [] }, 0);
    expect(tr.lifted).toBe(true);
    expect(tr.samples[0].pos[LM.lShoulder * 3]).not.toBe(0);
  });

  it('reads metrics through the table, punches only while boxing', () => {
    const boxing = trackOf('shadowbox', 6000, true);
    const plain = trackOf('shadowbox', 6000, false);
    const force = METRICS.find((m) => m.id === 'punchForce')!;
    const last = (tr: Track) => tr.samples[tr.samples.length - 1];
    expect(boxing.value(force, last(boxing), 0)).toBeGreaterThan(0);
    expect(plain.value(force, last(plain), 0)).toBeNull();
    const nan = { ...force, value: () => Number.NaN } as Metric;
    expect(boxing.value(nan, last(boxing))).toBeNull();
    const coach = trackOf('shadowbox', 8000);
    expect(coach.samples.some((s) => s.boxing === 1)).toBe(true);
  });

  // F̄ ≈ 2·Eₚ/s is the mean force that speeds the forearm and hand up and stops them, never an
  // impact force (thousands of newtons). The minimum-jerk straights read 40-75 N and the hooks and
  // uppercuts 170-200 N, their wrists being the fastest; 250 N bounds a synthetic arm, not a hit.
  // The kernel raises a punch's speed by the share of its peak a frame averages away (#111), at
  // most 1/sampledShare(SAMPLING_MAX, SAMPLING_MAX), and its energy and force with the square.
  const MAX_MEAN_FORCE = 250 / sampledShare(SAMPLING_MAX, SAMPLING_MAX) ** 2;
  it('lands every punch of the table once, every combination blow by blow, no defence or step', async () => {
    for (const t of TECHNIQUES) {
      const { events } = await clipOf({ technique: t.id });
      const blows = t.group === 'punch' ? 1 : t.group === 'combo'
        ? t.seq!.filter((n) => typeof n === 'number').length : t.id === 'checkHook' ? 1 : 0;
      expect(events.length, t.id).toBe(blows);
      expect(events.every((h) => h.force > 0 && h.force < MAX_MEAN_FORCE
        && Math.abs(Math.hypot(...h.dir) - 1) < 1e-6), t.id).toBe(true);
    }
  });

  it('carries a step through the room: the hips travel, the standing foot does not slide', async () => {
    const hips = (s: { pos: Float32Array }) => (s.pos[LM.lHip * 3] + s.pos[LM.rHip * 3]) / 2;
    const tr = await clipOf({ technique: 'stepLeft' });
    const first = tr.samples[0];
    const last = tr.samples[tr.samples.length - 1];
    expect(Math.abs(hips(last) - hips(first))).toBeGreaterThan(0.2);
    expect(tr.highlight).toEqual([LM.lHip, LM.lKnee, LM.lAnkle]);
    // The left foot goes first; until it lands the right ankle stays where it was.
    const early = tr.samples[tr.index(200)];
    expect(Math.abs(early.pos[LM.rAnkle * 3] - first.pos[LM.rAnkle * 3])).toBeLessThan(0.03);
    const jab = await clipOf({ technique: 'jab' });
    expect(jab.samples.every((s) => Math.abs(hips(s)) < 0.05)).toBe(true);
  });

  it('hits are the punches the kernel counted: as many as a recording is labelled with', async () => {
    const trace = JSON.parse(readFileSync('tests/fixtures/traces/demo.trace.json', 'utf8')) as {
      labels: Array<{ exercise: string | null; count: number; from: number; to: number }> };
    const box = trace.labels.find((l) => l.exercise === 'shadowbox')!;
    const tr = await clipOf({ trace });
    expect(tr.events).toHaveLength(box.count);
    expect(tr.events.every((e) => e.t >= box.from && e.t < box.to && e.force < MAX_MEAN_FORCE)).toBe(true);
    // Nobody labelled it: the coach says when it is boxing, a few punches in.
    const unlabelled = await clipOf({ trace: { ...trace, labels: undefined } });
    expect(unlabelled.events.length).toBeGreaterThan(box.count / 2);
    expect(unlabelled.events.length).toBeLessThanOrEqual(box.count);
  });

  it('a live track has hits too, forgets the old ones, and starts over with the source', () => {
    const tr = new Track({ live: true });
    tr.boxingHint = true;
    let most = 0;
    for (let t = 0; t <= 9000; t += 33) {
      tr.push(frameAt('shadowbox', t), t);
      most = Math.max(most, tr.events.length);
      expect(tr.events.every((e) => e.t >= t - LIVE_MS)).toBe(true);
    }
    expect(most).toBeGreaterThan(1);
    tr.push(frameAt('idle', 0), 0);
    expect(tr.events).toEqual([]);
  });

  it('a one-frame glitch of a wrist in guard is no hit', () => {
    const tr = new Track();
    tr.boxingHint = true;
    for (let i = 0; i < 90; i++) {
      const t = i * 33.33;
      const f = frameAt('idle', t);
      if (i === 45) f.world[15] = { ...f.world[15], x: f.world[15].x + 0.35, z: f.world[15].z - 0.4 };
      tr.push(f, t);
    }
    expect(tr.events).toEqual([]);
  });

  it('cuts a long recording and says by how much', async () => {
    const trace = demoTrace([{ motion: 'idle', ms: 125000 }]);
    const tr = await clipOf({ trace });
    expect(tr.samples).toHaveLength(MAX_FRAMES);
    expect(tr.dropped).toBe(trace.frames.length - MAX_FRAMES);
  });

  it('builds clips from techniques, sequences, frames and traces', async () => {
    const jab = await clipOf({});
    expect(jab.name).toBe('jab');
    expect(jab.events.map((e) => e.joint)).toEqual([LM.lWrist]);
    expect(jab.highlight).toEqual([LM.lHip, LM.lShoulder, LM.lElbow, LM.lWrist]);
    const combo = await clipOf({ sequence: ['jab', 'cross'] });
    expect(combo.events.map((e) => e.joint)).toEqual([LM.lWrist, LM.rWrist]);
    expect(combo.duration).toBeGreaterThan(jab.duration);
    const slip = await clipOf({ technique: 'slip' });
    expect(slip.events).toEqual([]);
    expect(slip.highlight).toEqual([LM.nose, LM.lShoulder, LM.rShoulder]);
    const parry = await clipOf({ technique: 'parry' });
    expect(parry.highlight).toContain(LM.lWrist);
    const stance = await clipOf({ technique: 'orthodox' });
    expect(stance.boxingHint).toBe(false);
    const given = await clipOf({
      frames: [0, 100, 200].map((t) => ({ t, joints: frameAt('idle', t).world.map((l) =>
        [l.x, l.y, l.z, l.visibility ?? 1]) })),
      events: [{ t: 100, force: 120 }, { t: 150, joint: 16, point: [0, -0.5, -0.4], kind: 'block' }],
      style: { highlight: 'none' },
    });
    expect(given.name).toBe('data');
    expect(given.events.map((e) => [e.kind, e.force])).toEqual([['hit', 120], ['block', 0]]);
    expect(given.events[1].point).toEqual([0, 0.5, 0.4]);
    expect(given.highlight).toEqual([]);
    const lit = await clipOf({ technique: 'jab', style: { highlight: [0] } });
    expect(lit.highlight).toEqual([0]);
    const trace = demoTrace([{ motion: 'shadowbox', ms: 3000 }]);
    const fromObject = await clipOf({ trace });
    expect(fromObject.samples.length).toBeGreaterThan(80);
    const fromUrl = await clipOf({ trace: 'x.json' }, { fetchJson: async () => trace });
    expect(fromUrl.samples.length).toBe(fromObject.samples.length);
    expect(fromUrl.events.length).toBeGreaterThan(0);
  });

  it('fetches a trace by its address, and says why it could not', async () => {
    const trace = demoTrace([{ motion: 'idle', ms: 300 }]);
    vi.stubGlobal('location', { href: 'https://site.test/app/', origin: 'https://site.test' });
    vi.stubGlobal('fetch', async (url: URL) => ({ ok: url.pathname.endsWith('ok.json'),
      status: 404, json: async () => trace }));
    expect((await clipOf({ trace: 'ok.json' })).samples.length).toBeGreaterThan(5);
    await expect(clipOf({ trace: 'gone.json' })).rejects.toThrow(/gone.json: HTTP 404/);
    await expect(clipOf({ trace: 'https://elsewhere.test/x.json' })).rejects
      .toThrow(/from this site only/);
    vi.unstubAllGlobals();
  });

  it('places events given as data and names the chain that struck', () => {
    const tr = new Track();
    expect(eventsFrom([{ t: 0 }], tr)).toEqual([]);
    tr.push(frameAt('idle', 0), 0);
    const [e] = eventsFrom([{ t: 0 }], tr);
    expect([LM.lWrist, LM.rWrist]).toContain(e.joint);
    expect(direction(tr.samples[0], tr.samples[0], 15)).toEqual([0, 0, 1]);
    expect(chainOf([e], [LM.rWrist])).toHaveLength(8);
    expect(windowOf(techniqueById('cross')!).joint).toBe(LM.rWrist);
    expect(windowOf(techniqueById('slip')!).joint).toBeNull();
    expect([windowOf(techniqueById('stepLeft')!).foot, windowOf(techniqueById('leadPivot')!).foot])
      .toEqual([LM.lAnkle, LM.rAnkle]);
    expect(chainOf([], [LM.lAnkle])).toEqual([LM.lHip, LM.lKnee, LM.lAnkle]);
    expect(chainOf([e], [LM.lAnkle])).toHaveLength(6);
    expect(techniqueById('nothing')).toBeUndefined();
    const f = frameOf(0, [[1, 2, 3]]);
    expect([f.world[0].visibility, f.world[1].visibility, f.image[0].x]).toEqual([1, 0, 0.95]);
  });

  it('colours joints by speed or by a metric of the table', async () => {
    const tr = await clipOf({ technique: 'cross' });
    const out = new Float32Array(33);
    const hit = tr.index(tr.events[0].t);
    expect(colourValues(tr, hit, undefined, out).every(Number.isNaN)).toBe(true);
    expect(colourValues(tr, hit, 'none', out).every(Number.isNaN)).toBe(true);
    expect(colourValues(new Track(), 0, 'speed', out).every(Number.isNaN)).toBe(true);
    colourValues(tr, hit - 3, 'speed', out);
    expect(out[LM.rWrist]).toBeGreaterThan(out[LM.lWrist]);
    expect(out[LM.rWrist]).toBeLessThanOrEqual(1);
    expect(SPEED_FULL).toBe(12);
    colourValues(tr, hit, 'elbowAngle', out);
    expect(out[LM.lElbow]).toBeGreaterThan(0);
    expect(Number.isNaN(out[LM.lWrist])).toBe(true);
    colourValues(tr, hit, 'kineticEnergy', out);
    expect(out.every(Number.isNaN)).toBe(true);
    colourValues(tr, hit, 'comHeight', out);
    expect(out[0]).toBeGreaterThanOrEqual(0);
    colourValues(tr, 0, 'punchForce', out);
    expect(out.every(Number.isNaN)).toBe(true);
    colourValues(tr, hit, 'nothing', out);
    expect(out.every(Number.isNaN)).toBe(true);
    const m = METRICS.find((x) => x.id === 'elbowAngle')!;
    const top = scaleOf(tr, m);
    expect(scaleOf(tr, m)).toBe(top);
    expect(top).toBeGreaterThan(90);
    expect(jointSpeed(tr.samples[1], tr.samples[1], 15)).toBe(0);
    expect(velocityOf(tr.samples[hit].out, 16)).toHaveLength(3);
    expect(OUT.VEL).toBe(0);
  });
});

const frameOfTrack = (track: Track, t: number): StageFrame => {
  const pos = new Float32Array(G.N3);
  const vis = new Float32Array(33);
  const sample = track.sample(t, pos, vis)!;
  return { track, t, pos, vis, sample };
};

describe('viz3d stage (three.js, no WebGL)', () => {
  const all = LAYERS.map((l) => l.id);

  it('builds one part per layer and metric, and draws a punch with every layer on', async () => {
    const tr = await clipOf({ technique: 'cross' });
    const stage = new Stage({ layers: all, style: { colorBy: 'speed' } });
    expect(stage.layers).toEqual(all);
    const visible = () => stage.parts.filter((p) => p.object.visible).length;
    expect(visible()).toBe(stage.parts.length);
    const hit = tr.events[0];
    for (const dt of [-200, 0, 100, 300]) stage.update(frameOfTrack(tr, hit.t + dt));
    stage.update(frameOfTrack(tr, hit.t + 50));
    expect(Number.isFinite(stage.floorY)).toBe(true);
    const hits = stage.parts.find((p) => p.layer === 'hits')!.object;
    expect(hits.children.some((c) => c.visible && c.position.length() > 0)).toBe(true);
    stage.setLayers(['skeleton']);
    expect(visible()).toBe(1);
    stage.setStyle({ body: 'none', opacity: 0.3 });
    expect(stage.glassMaterial.uniforms.opacity.value).toBe(0.3);
    stage.setLayers(all);
    stage.update(frameOfTrack(tr, hit.t));
    stage.setMirror(true);
    expect(stage.root.scale.x).toBe(-1);
    stage.setMirror(false);
    expect(stage.earlier(frameOfTrack(tr, tr.start), 100)).toBeNull();
    stage.dispose();
    expect(stage.scene.children).toHaveLength(0);
  });

  it('a layer that has nothing to draw yet draws when it has: every one, from the start', async () => {
    const drew = new Set<string>();
    for (const tr of [await clipOf({ technique: 'hook' }), trackOf('shadowbox', 6000, true)]) {
      const stage = new Stage({ layers: all });
      for (let t = tr.start; t <= tr.end; t += 33) {
        stage.update(frameOfTrack(tr, t));
        if (t > tr.start) for (const p of stage.parts) if (p.object.visible) drew.add(p.layer);
      }
    }
    expect([...drew].sort()).toEqual([...all].sort());
  });

  it('gives each segment the thickness of its own length, once it is seen whole', async () => {
    const tr = await clipOf({ technique: 'jab' });
    const real = (p: ArrayLike<number>, i: number) => {
      const mid = (js: readonly [number, number], c: number) =>
        (p[js[0] * 3 + c] + p[js[1] * 3 + c]) / 2;
      const g = SEGMENTS[i];
      return segmentRadius(g, Math.hypot(...[0, 1, 2].map((c) => mid(g.to, c) - mid(g.from, c))));
    };
    const stage = new Stage({ layers: all });
    stage.update(frameOfTrack(tr, 0));
    SEGMENTS.forEach((g, i) => expect(stage.segmentRadii[i], g.name)
      .toBeCloseTo(real(tr.samples[0].pos, i), 5));
    // Live, the legs come into the picture later.
    const live = new Track({ live: true });
    const late = new Stage({ layers: all });
    const thigh = SEGMENTS.findIndex((g) => g.name === 'thighLeft');
    const f = frameAt('idle', 0);
    live.push({ ...f, world: f.world.map((l, j) => ({ ...l, visibility: j > 24 ? 0 : 1 })) }, 0);
    late.update(frameOfTrack(live, 0));
    const guess = late.segmentRadii[thigh];
    live.push(frameAt('idle', 33), 33);
    late.update(frameOfTrack(live, 33));
    expect(late.segmentRadii[thigh]).not.toBe(guess);
    expect(late.segmentRadii[thigh]).toBeCloseTo(real(live.samples[1].pos, thigh), 5);
  });

  it('marks the centre of mass green over the feet, orange beside them, grey without them', () => {
    const tr = new Track();
    tr.push(frameAt('idle', 0), 0);
    const stage = new Stage({ layers: ['com'] });
    const ring = stage.parts.find((p) => p.layer === 'com')!.object.children[2] as Mesh;
    const colour = () => (ring.material as MeshBasicMaterial).color;
    stage.update(frameOfTrack(tr, 0));
    expect(colour().equals(COLORS.good)).toBe(true);
    tr.samples[0].out[at(S.COM_X)] += 2;
    stage.update(frameOfTrack(tr, 0));
    expect(colour().equals(COLORS.warn)).toBe(true);
    stage.update({ ...frameOfTrack(tr, 0), vis: new Float32Array(33) });
    expect(colour().equals(COLORS.ink)).toBe(true);
  });

  it('draws as many ghosts as asked, and no bone of a joint it does not see', async () => {
    const tr = await clipOf({ technique: 'cross' });
    const stage = new Stage({ layers: ['ghosts'] });
    const ghosts = () => stage.parts.filter((p) => p.layer === 'ghosts' && p.object.visible);
    for (const n of [1, 2, 4]) {
      stage.ghosts = n;
      stage.update(frameOfTrack(tr, 600));
      expect(ghosts()).toHaveLength(n);
    }
    const bones = () => (ghosts()[0].object as LineSegments).geometry.drawRange.count / 2;
    const whole = bones();
    for (const s of tr.samples) s.vis[LM.lWrist] = 0;
    stage.update(frameOfTrack(tr, 600));
    expect(bones()).toBeLessThan(whole);
    expect(bones()).toBeGreaterThan(0);
  });

  it('draws the biomechanics of a live boxer: labels, force, chain, balance, com', () => {
    const tr = trackOf('shadowbox', 8000, true);
    const stage = new Stage({ layers: all, detail: 'low' });
    for (let t = 5000; t < 8000; t += 33) stage.update(frameOfTrack(tr, t));
    expect(stage.labels.length).toBeGreaterThan(0);
    // One box per joint, each value in it once, and an estimate marked as one.
    expect(new Set(stage.labels.map((l) => l.key)).size).toBe(stage.labels.length);
    for (const l of stage.labels) {
      expect(new Set(l.lines).size).toBe(l.lines.length);
      expect(l.estimate).toBe(l.lines.some((x) => x.includes('≈')));
    }
    expect(stage.labels.some((l) => l.lines.some((x) => /^síla ≈\d+ N$/.test(x)))).toBe(true);
    expect(stage.balance.inside).toBe(true);
    expect(stage.hipHeading).not.toBe(0);
  });

  it('draws a push-up: plank angles, the centre of mass over the hands', () => {
    const tr = trackOf('pushups', 6000);
    const stage = new Stage({ layers: all });
    for (let t = 2000; t < 6000; t += 100) stage.update(frameOfTrack(tr, t));
    expect(stage.labels.some((l) => /práce|výkon|těžiště/.test(l.lines.join()))).toBe(true);
  });

  it('draws nothing for joints it does not see', () => {
    const tr = new Track();
    const f: PoseFrame = frameAt('idle', 0);
    const hidden = { ...f, world: f.world.map((l) => ({ ...l, visibility: 0 })) };
    tr.push(hidden, 0);
    tr.push(hidden, 33);
    tr.samples[0].out[at(S.COM_X)] = Number.NaN;
    const stage = new Stage({ layers: all });
    stage.update(frameOfTrack(tr, 20));
    expect(stage.parts.find((p) => p.layer === 'com')!.object.visible).toBe(false);
    expect(stage.floorY).toBeNaN();
    expect(stage.balance.inside).toBe(false);
  });

  it('sizes segments from their mass and colours on one scale', () => {
    const trunk = SEGMENTS.find((s) => s.name === 'trunk')!;
    const head = SEGMENTS.find((s) => s.name === 'head')!;
    expect(segmentRadius(trunk, 0.5)).toBeCloseTo(0.14, 2);
    expect(segmentRadius(head, 0)).toBeCloseTo(0.106, 2);
    expect(segmentRadius(trunk, 0)).toBe(segmentRadius(trunk, 0.12));
    const c = new Color();
    expect(scaleColour(0, c).equals(COLORS.cool)).toBe(true);
    expect(scaleColour(0.5, c).equals(COLORS.accent)).toBe(true);
    expect(scaleColour(2, c).equals(COLORS.warn)).toBe(true);
    expect(glassMaterial(COLORS.glass, 0.4).uniforms.opacity.value).toBe(0.4);
    expect(new Vector3(1, 0, 0).length()).toBe(1);
  });
});

describe('viz3d labels on the screen', () => {
  const overlaps = (a: LabelBox & Placed, b: LabelBox & Placed) => a.left < b.left + b.w
    && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;

  it('never cover each other, whatever the angle and the width of the picture', async () => {
    const tr = await clipOf({ technique: 'jab' });
    const stage = new Stage({ layers: LAYERS.map((l) => l.id) });
    const camera = new PerspectiveCamera(35, 1, 0.05, 50);
    let shown = 0;
    for (const [W, H] of [[300, 320], [343, 400], [760, 480], [1400, 900]]) {
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      for (let yaw = 0; yaw < 360; yaw += 30) {
        for (const pitch of [0, 45, 85]) {
          const a = (yaw * Math.PI) / 180;
          const b = (pitch * Math.PI) / 180;
          camera.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
            .multiplyScalar(3.2);
          camera.lookAt(0, 0, 0);
          camera.updateMatrixWorld();
          stage.update(frameOfTrack(tr, tr.events[0].t + 120));
          // As wide as the text is in the app's 14 px, 18 px a line.
          const boxes = stage.labels.map((l) => {
            const p = l.at.clone().project(camera);
            const lines = [...l.lines, ...(l.estimate ? estimateLines(tr) : [])];
            return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H,
              w: 12 + 7 * Math.max(...lines.map((x) => x.length)), h: 4 + 18 * lines.length };
          });
          const on = placeBoxes(boxes, W, H).flatMap((p, i) => (p ? [{ ...boxes[i], ...p }] : []));
          on.forEach((x, i) => {
            expect(x.left >= 0 && x.top >= 0 && x.left + x.w <= W && x.top + x.h <= H).toBe(true);
            for (const y of on.slice(i + 1)) expect(overlaps(x, y)).toBe(false);
          });
          shown += on.length / boxes.length;
        }
      }
    }
    // Almost every box finds a place.
    expect(shown / (4 * 12 * 3)).toBeGreaterThan(0.95);
  });

  it('keep their side while there is room, and leave out what does not fit', () => {
    const b = { x: 100, y: 50, w: 60, h: 20 };
    expect(placeBoxes([b], 300, 100)[0]).toEqual({ left: 32, top: 40, side: -1 });
    expect(placeBoxes([b], 300, 100, [1])[0]).toEqual({ left: 108, top: 40, side: 1 });
    expect(placeBoxes([{ ...b, w: 400 }, { ...b, h: 200 }], 300, 100)).toEqual([null, null]);
    expect(placeBoxes([b, b, b], 70, 40)).toEqual([expect.anything(), null, null]);
  });

  it('a force never looks measured: the mass and the model stand by it', async () => {
    expect(estimateNote(await clipOf({ technique: 'jab' }, { massKg: 82 })))
      .toBe('Hypotetické: model, předpokládaná hmotnost 82 kg, syntetický pohyb');
    expect(estimateLines(await clipOf({ technique: 'jab' }, { massKg: 82 }))).toEqual([
      'Hypotetické: model,', 'předpokládaná hmotnost 82 kg,', 'syntetický pohyb']);
    expect(estimateNote(await clipOf({ trace: demoTrace() })))
      .toBe('Hypotetické: model, předpokládaná hmotnost 75 kg');
    const { timelineOption } = await import('../../src/viz3d/lab');
    const o = timelineOption(await clipOf({ technique: 'jab' }), 'punchForce', 0) as unknown as {
      yAxis: Array<{ name: string }>; series: Array<{ name: string }> };
    expect(o.yAxis[1].name).toBe('≈ N');
    expect(o.series.at(-1)!.name).toBe('síla P (≈ N)');
  });
});

describe('viz3d shared renderer', () => {
  afterEach(() => vi.unstubAllGlobals());

  const fakeGl = () => {
    const domElement = new EventTarget();
    return {
      domElement, sizes: [] as number[][],
      setPixelRatio: vi.fn(), setSize(w: number, h: number) {
        this.sizes.push([w, h]);
      },
      dispose: vi.fn(), forceContextLoss: vi.fn(), forceContextRestore: vi.fn(),
    };
  };

  it('picks a tier from what the device says', () => {
    expect(qualityFor({ cores: 8, memory: 8, coarse: false })).toBe(QUALITY.high);
    expect(qualityFor({ cores: 8, memory: 0, coarse: true })).toBe(QUALITY.medium);
    expect(qualityFor({ cores: 4, memory: 8, coarse: false })).toBe(QUALITY.low);
    expect(qualityFor({ cores: 0, memory: 2, coarse: false })).toBe(QUALITY.low);
  });

  it('runs one loop for every view, draws only the active and changed ones', () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const gl = fakeGl();
    const s = new Shared(QUALITY.high, () => gl as never);
    const drawn: string[] = [];
    const view = (name: string, active: boolean, changed: boolean) => ({
      active, tick: () => changed, draw: () => drawn.push(name), lost: vi.fn(),
      failed: vi.fn(),
    });
    const a = view('a', true, true);
    const b = view('b', false, true);
    const c = view('c', true, false);
    s.add(a);
    s.add(b);
    s.add(c);
    expect(frames).toHaveLength(1);
    frames.shift()!(16);
    expect(drawn).toEqual(['a']);
    expect(s.fit(100, 50)).toEqual({ width: 100, height: 50 });
    expect(s.fit(80, 80)).toEqual({ width: 100, height: 80 });
    expect(s.fit(10, 10)).toEqual({ width: 100, height: 80 });
    expect(gl.sizes).toEqual([[100, 50], [100, 80]]);
    gl.domElement.dispatchEvent(Object.assign(new Event('webglcontextlost'), {}));
    expect(s.isLost).toBe(true);
    expect(a.lost).toHaveBeenCalledWith(true);
    gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
    expect(a.lost).toHaveBeenCalledWith(false);
    s.remove(a);
    s.remove(b);
    s.remove(c);
    frames.splice(0).forEach((f) => f(32));
    expect(frames).toHaveLength(0);
    s.dispose();
    expect(gl.dispose).toHaveBeenCalled();
  });

  it('says when the first view comes on screen and when the last one leaves it', () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const s = new Shared(QUALITY.low, () => fakeGl() as never);
    const said: boolean[] = [];
    s.onRunning = (on) => said.push(on);
    const view = () => ({ active: false, tick: () => false, draw: vi.fn(), lost: vi.fn(),
      failed: vi.fn() });
    const [a, b] = [view(), view()];
    const frame = () => frames.shift()!(16);
    s.add(a);
    s.add(b);
    frame();
    // Mounted below the screen: nothing runs.
    expect(said).toEqual([]);
    a.active = true;
    frame();
    b.active = true;
    frame();
    a.active = false;
    frame();
    expect(said).toEqual([true]);
    // Scrolled away, it is still mounted.
    b.active = false;
    frame();
    expect(said).toEqual([true, false]);
    a.active = true;
    frame();
    // Removed, the loop ends without another frame.
    s.remove(b);
    s.remove(a);
    expect(said).toEqual([true, false, true, false]);
    s.add(a);
    frame();
    s.dispose();
    expect(said).toEqual([true, false, true, false, true, false]);
  });

  it('stands still while the renderer is in a VR session, and goes on after it', () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
    const s = new Shared(QUALITY.low, () => fakeGl() as never);
    const v = { active: true, tick: () => true, draw: vi.fn(), lost: vi.fn(), failed: vi.fn() };
    s.add(v);
    s.presenting = true;
    frames.shift()!(16);
    expect([v.draw.mock.calls.length, frames.length]).toEqual([0, 0]);
    s.wake();
    expect(frames).toHaveLength(0);
    s.presenting = false;
    s.wake();
    frames.shift()!(32);
    expect(v.draw).toHaveBeenCalledOnce();
  });

  it('a view that throws is told, and the others and the loop go on', () => {
    const frames: Array<(t: number) => void> = [];
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => frames.push(cb));
    const s = new Shared(QUALITY.low, () => fakeGl() as never);
    const bad = { active: true, tick: () => {
      throw new Error('broken');
    }, draw: vi.fn(), lost: vi.fn(), failed: vi.fn() };
    const good = { active: true, tick: () => true, draw: vi.fn(), lost: vi.fn(), failed: vi.fn() };
    s.add(bad);
    s.add(good);
    frames.shift()!(16);
    expect(bad.failed).toHaveBeenCalledWith(new Error('broken'));
    expect(good.draw).toHaveBeenCalledOnce();
    expect(frames).toHaveLength(1);
  });

  it('steps the pixel ratio down when frames take too long', () => {
    const s = new Shared(QUALITY.low, () => fakeGl() as never);
    for (let i = 0; i < ADAPT_FRAMES; i++) s.measure(FRAME_BUDGET_MS / 2);
    expect(s.scale).toBe(1);
    for (let k = 0; k < 10; k++) for (let i = 0; i < ADAPT_FRAMES; i++) s.measure(40);
    expect(s.scale).toBe(MIN_SCALE);
  });

  it('draws in 2D when WebGL cannot start', () => {
    const s = new Shared(QUALITY.high, () => {
      throw new Error('no WebGL');
    });
    expect([s.gl, s.failure]).toEqual([null, 'no WebGL']);
    const t = new Shared(QUALITY.high, () => {
      throw 'plain';
    });
    expect(t.failure).toBe('plain');
  });

  it('is one per page, with a handle for diagnostics', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const one = shared();
    expect(shared()).toBe(one);
    const handle = (globalThis as { boxerSkeleton?: { shared: Shared; loseContext(): void;
      restoreContext(): void } }).boxerSkeleton!;
    expect(handle.shared).toBe(one);
    handle.loseContext();
    handle.restoreContext();
  });
});

describe('viz3d pages: what they derive', () => {
  // <boxer-skeleton> extends HTMLElement when its module loads; the helpers below need no DOM.
  globalThis.HTMLElement ??= class {} as never;
  it('describes a view and picks its still moment', async () => {
    const { describe: say, stillTime, cameraOf, positionOf, PRESET_NAMES } =
      await import('../../src/viz3d/view');
    const cross = await clipOf({ technique: 'cross' });
    expect(say({ technique: 'cross' }, cross)).toMatch(/Direkt zadní rukou.*Zásahy: 1/);
    expect(say({ label: 'X' }, cross)).toBe('X');
    expect(say({ trace: 'a' }, new Track())).toMatch(/záznam pohybu/);
    expect(say({ frames: [] }, new Track())).toMatch(/pohyb z dat/);
    expect(say({}, new Track())).toMatch(/: pohyb\./);
    expect(say({ sequence: ['jab', 'nothing'] }, new Track())).toMatch(/jab|Direkt/);
    expect(stillTime(cross)).toBe(cross.events[0].t);
    expect(stillTime(cross, 0.5)).toBeCloseTo(cross.start + cross.duration / 2);
    expect(stillTime(await clipOf({ technique: 'slip' }))).toBeGreaterThan(0);
    const target = new Vector3(0, -0.1, 0);
    for (const c of [{ yaw: 35, pitch: 10, dist: 3.2 }, { yaw: 270, pitch: -10, dist: 2 }]) {
      const back = cameraOf(positionOf(c, target), target);
      expect(back.yaw).toBeCloseTo(c.yaw, 5);
      expect(back.pitch).toBeCloseTo(c.pitch, 5);
      expect(back.dist).toBeCloseTo(c.dist, 5);
    }
    expect(Object.keys(PRESET_NAMES)).toEqual(['three-quarter', 'front', 'side', 'top', 'follow']);
  });

  it('says what the picture is not', async () => {
    const { notesOf } = await import('../../src/viz3d/view');
    const tr = new Track();
    expect(notesOf(tr, false)).toBe('');
    tr.lifted = true;
    tr.dropped = 12;
    expect(notesOf(tr, true)).toMatch(/odhad z obrazu.*dalších 12 chybí.*bez WebGL/);
  });

  it('shows its text without three.js: only the renderer imports it', () => {
    const heavy = (file: string, seen = new Set<string>()): boolean => {
      if (seen.has(file)) return false;
      seen.add(file);
      const code = readFileSync(file, 'utf8').replace(/^import type [^;]*;/gm, '');
      return [...code.matchAll(/^(?:import|export) (?!type )[^;']*?from '([^']+)';/gm)].some(([, p]) => {
        if (p === 'three' || p.startsWith('three/')) return true;
        if (!p.startsWith('.')) return false;
        const at = join(dirname(file), p);
        const next = [`${at}.ts`, join(at, 'index.ts')].find((f) => existsSync(f));
        return next ? heavy(next, seen) : false;
      });
    };
    expect(heavy('src/viz3d/view.ts')).toBe(true);
    for (const f of ['gallery', 'lab', 'embed', 'index', 'panel']) {
      expect(heavy(`src/viz3d/${f}.ts`), f).toBe(false);
    }
  });

  it('turns the camera by key', async () => {
    const { keyCamera, KEY_YAW, KEY_PITCH, KEY_ZOOM } = await import('../../src/viz3d/view');
    const c = { yaw: 30, pitch: 10, dist: 3 };
    expect(keyCamera('ArrowLeft', c)!.yaw).toBe(30 - KEY_YAW);
    expect(keyCamera('ArrowRight', c)!.yaw).toBe(30 + KEY_YAW);
    expect(keyCamera('ArrowUp', c)!.pitch).toBe(10 + KEY_PITCH);
    expect(keyCamera('ArrowDown', c)!.pitch).toBe(10 - KEY_PITCH);
    expect(keyCamera('+', c)!.dist).toBeCloseTo(3 / KEY_ZOOM);
    expect(keyCamera('=', c)!.dist).toBeCloseTo(3 / KEY_ZOOM);
    expect(keyCamera('-', c)!.dist).toBeCloseTo(3 * KEY_ZOOM);
    expect(keyCamera('x', c)).toBeNull();
  });

  it('starts an element empty, listening to every attribute of the spec', async () => {
    const { BoxerSkeleton } = await import('../../src/viz3d/element');
    expect(BoxerSkeleton.observedAttributes).toEqual([...ATTRIBUTES]);
    const el = new BoxerSkeleton();
    expect([el.view, el.errors]).toEqual([null, []]);
  });

  it('builds the gallery from the technique table', async () => {
    const G2 = await import('../../src/viz3d/gallery');
    const { groupsOf } = await import('../../src/viz3d/common');
    expect(new Set(groupsOf())).toEqual(new Set(TECHNIQUES.map((t) => t.group)));
    expect(groupsOf(TECHNIQUES.filter((t) => t.group !== 'pivot'))).not.toContain('pivot');
    const spec = G2.cardSpec(TECHNIQUES[0]);
    expect(parseSpec(spec).errors).toEqual([]);
    expect([spec.controls, spec.playback!.autoplay]).toEqual(['none', true]);
    expect(G2.cardSpec(TECHNIQUES[0], false).playback!.autoplay).toBe(false);
    const { labHref } = await import('../../src/viz3d/panel');
    expect(labHref(TECHNIQUES[1])).toBe('#/laborator?technique=cross&speed=0.5');
    const s = G2.snippets('https://x.test/');
    expect(s.iframe).toContain('https://x.test/embed/?technique=cross');
    expect(s.element).toContain('<boxer-skeleton');
    expect(s.module).toContain('mountSkeleton');
  });

  it('draws a page\'s figure in 2D first, with the buttons the skeleton will use', async () => {
    const { momentOf, panelHtml } = await import('../../src/viz3d/panel');
    expect([momentOf(new URLSearchParams(''), 'at'), momentOf(new URLSearchParams('at=7'), 'at'),
      momentOf(new URLSearchParams('at=x'), 'at')]).toEqual([0.55, 1, 0]);
    const jab = TECHNIQUES.find((t) => t.id === 'jab')!;
    const p = { figure: jab.figure, title: 'Jab', at: 'at', max: ['max', 'figure'] as const,
      id: 'one', slider: 's' };
    const html = panelHtml({ ...p, technique: 'jab' }, 0.2, false);
    for (const part of ['data-testid="one" data-max="false"', 'data-renderer="svg"', 'data-at="0.2"',
      'value="20"', 'dráha zápěstí', 'href="#/laborator?technique=jab&amp;speed=0.5"']) {
      expect(html).toContain(part);
    }
    expect(panelHtml({ ...p, figure: { ...jab.figure, hand: null } }, 0, true))
      .toMatch(/data-max="true"[^]*dráha hlavy/);
    expect(panelHtml({ ...p, figure: { ...jab.figure, foot: 'left' } }, 0, false))
      .toContain('dráha kotníku');
    const brief = panelHtml({ ...p, note: 'Chyba.', brief: true }, 0, false);
    expect(brief).toContain('>Chyba.</figcaption>');
  });

  it('plays an exercise on a floor that stands still, once round without a seam', async () => {
    const { cycleOf } = await import('../../src/ui/figure');
    const { GUIDES } = await import('../../src/guides/catalogue');
    for (const ex of EXERCISES) {
      const { motion } = GUIDES[ex];
      const to = cycleOf(ex);
      const track = motionTrack({ motion, from: 0, to, hand: null }, 80);
      expect(track.window).toEqual({ from: 0, to });
      expect([track.massKg, track.synthetic, track.boxingHint])
        .toEqual([80, true, ex === 'shadowbox']);
      expect(track.highlight.length > 0, ex).toBe(ex === 'shadowbox');
      const low = figureClip({ motion, from: 0, to })
        .map((f) => Math.max(...f.world.map((l) => l.y)));
      expect(Math.max(...low) - Math.min(...low), ex).toBeLessThan(1e-9);
      const [a, b] = [0, to].map((t) => pose(motion, t, t)!.world);
      const jump = Math.max(...a.map((l, i) => Math.hypot(l.x - b[i].x, l.y - b[i].y,
        l.z - b[i].z)));
      expect(jump, `${ex} repeats`).toBeLessThan(0.03);
    }
  });

  it('reads the laboratory from its address and charts the clip', async () => {
    const L = await import('../../src/viz3d/lab');
    const { spec } = L.labSpec(new URLSearchParams('technique=hook&layers=body,angles'));
    expect([spec.technique, spec.controls, spec.layers]).toEqual(['hook', 'full', ['body',
      'angles']]);
    expect(L.labSpec(new URLSearchParams('')).spec.layers).toEqual(defaultLayers('lab'));
    expect(L.COLOUR_METRICS.every((m) => m.joints.length > 0)).toBe(true);
    const choices = L.colourChoices();
    expect(choices.slice(0, 2).map(([v]) => v)).toEqual(['', 'speed']);
    expect(choices).toHaveLength(L.COLOUR_METRICS.length + 2);
    const tr = await clipOf({ technique: 'cross' });
    const opt = L.timelineOption(tr, null, 100) as { series: Array<{ data: unknown[];
      markPoint?: { data: unknown[] } }> };
    expect(opt.series).toHaveLength(2);
    expect(opt.series[0].data).toHaveLength(tr.samples.length);
    expect(opt.series[0].markPoint!.data).toHaveLength(tr.events.length);
    const blocked = new Track();
    blocked.push(frameAt('idle', 0), 0);
    blocked.events = eventsFrom([{ t: 0, kind: 'block' }, { t: 0 }], blocked);
    expect((L.timelineOption(blocked, null, 0) as { series: Array<{ markPoint: { data: Array<{
      value: string }> } }> }).series[0].markPoint.data.map((d) => d.value)).toEqual(['kryt',
      'zásah']);
    const sided = L.timelineOption(tr, 'elbowAngle', 0) as { series: unknown[] };
    expect(sided.series).toHaveLength(4);
    const one = L.timelineOption(tr, 'comHeight', 0) as { series: unknown[];
      tooltip: { valueFormatter(v: unknown): string } };
    expect(one.series).toHaveLength(3);
    expect([one.tooltip.valueFormatter(null), one.tooltip.valueFormatter(2)]).toEqual(['–', '2']);
    expect(L.readoutRows(tr, 0, ['body'])).toMatch(/Zapni vrstvu/);
    expect(L.readoutRows(new Track(), 0, ['angles'])).toMatch(/Zapni vrstvu/);
    const rows = L.readoutRows(tr, tr.events[0].t, ['angles', 'com']);
    expect(rows.match(/<tr/g)!.length).toBe(readoutMetrics(['angles', 'com']).length);
  });
});
