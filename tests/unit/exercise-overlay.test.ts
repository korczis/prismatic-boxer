import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { armSamples, CIRCLE_RADIUS } from '../../src/analysis/armCircles';
import { PUSHUP_DOWN } from '../../src/analysis/pushups';
import { SQUAT_DOWN } from '../../src/analysis/squats';
import { drawMarks, gaugeBox, gaugeX, TONE_CLASS, TONE_COLOR } from '../../src/biomech/exercise/draw';
import { heading } from '../../src/biomech/exercise/armCircles';
import {
  exerciseMarks, OVERLAY_LIST, OVERLAYS, shownExercise,
} from '../../src/biomech/exercise/index';
import {
  betterSide, depthTone, jointArc, type ExerciseInput, type Mark,
} from '../../src/biomech/exercise/marks';
import { reachShare } from '../../src/biomech/exercise/shadowbox';
import { pose, PUSHUP_MS, SQUAT_MS, type Motion } from '../../src/demo/synth';
import { EXERCISES, LM, type Exercise, type PoseFrame } from '../../src/vision/types';
import { upperBody } from './helpers';

const W = 640;
const H = 480;

/** The pose on a 640×480 canvas, as the HUD's screen pose holds it. */
function screen(f: PoseFrame): ExerciseInput['pose'] {
  return {
    x: f.image.map((l) => l.x * W),
    y: f.image.map((l) => l.y * H),
    vis: f.image.map((l) => l.visibility ?? 1),
  };
}

/** A coach fed `motion` at 30 fps up to `ms`, and the overlay input of the last frame. */
function run(motion: Motion, ms: number, fixed: Exercise | null,
  map: (f: PoseFrame) => PoseFrame = (f) => f): { input: ExerciseInput; coach: Coach } {
  const coach = new Coach(fixed);
  if (fixed) coach.begin(0);
  let last: PoseFrame | null = null;
  for (let t = 0; t <= ms; t += 1000 / 30) {
    const f = pose(motion, t, t);
    last = f && map(f);
    coach.update(last, t);
  }
  return { coach, input: { pose: screen(last!), frame: last!, coach, count: coach.count,
    mirror: false, ppm: 300, s: 1 } };
}

const gauge = (marks: Mark[]) => marks.find((m) => m.kind === 'gauge') as Extract<Mark,
  { kind: 'gauge' }>;
const tones = (marks: Mark[], kind: Mark['kind']) =>
  marks.filter((m) => m.kind === kind).map((m) => m.tone);

describe('the exercise overlay', () => {
  it('has one overlay per exercise, each described for the help', () => {
    expect(Object.keys(OVERLAYS).sort()).toEqual([...EXERCISES].sort());
    expect(OVERLAY_LIST.map((o) => o.exercise)).toEqual([...EXERCISES]);
    for (const o of OVERLAY_LIST) expect(o.help.length).toBeGreaterThan(60);
    for (const t of Object.keys(TONE_COLOR)) expect(TONE_CLASS[t as keyof typeof TONE_CLASS])
      .toMatch(/^bg-/);
  });

  it('draws nothing before an exercise is known', () => {
    const coach = new Coach();
    const f = pose('idle', 0)!;
    expect(shownExercise(coach)).toBeNull();
    expect(exerciseMarks({ pose: screen(f), frame: f, coach, count: 0, mirror: false, ppm: 300,
      s: 1 }))
      .toEqual({ exercise: null, marks: [] });
  });

  it('shows a push-up at depth in the deep zone, its body line straight', () => {
    // Half a rep in: the elbow is at the bottom of the descent.
    const { input } = run('pushups', 3 * PUSHUP_MS + PUSHUP_MS / 2, 'pushups');
    const { exercise, marks } = exerciseMarks(input);
    expect(exercise).toBe('pushups');
    const g = gauge(marks);
    expect(g.title).toBe('Loket');
    expect(g.value).toBeLessThanOrEqual(PUSHUP_DOWN);
    expect(g.tone).toBe('ok');
    expect(g.status).toMatch(/^3 · dole$/);
    expect(g.ticks.map((t) => t.name)).toEqual(['PUSHUP_DOWN', 'PUSHUP_SHALLOW', 'PUSHUP_UP']);
    expect(tones(marks, 'arc')).toEqual(['ok']);
    expect(tones(marks, 'line')).toEqual(['ok']);
    expect(marks.some((m) => m.kind === 'label' && m.text.startsWith('linie'))).toBe(true);
  });

  it('turns the body line red when the hips sag', () => {
    const { input } = run('pushupsSag', 2 * PUSHUP_MS + PUSHUP_MS / 2, 'pushups');
    const { marks } = exerciseMarks(input);
    expect(tones(marks, 'line')).toEqual(['bad']);
    expect(tones(marks, 'dot')).toEqual(['bad']);
  });

  it('shows a squat at depth with the depth line reached, and a shallow one in amber', () => {
    const deep = exerciseMarks(run('squats', 2 * SQUAT_MS + SQUAT_MS / 2, 'squats').input).marks;
    expect(gauge(deep).value).toBeLessThanOrEqual(SQUAT_DOWN);
    expect(gauge(deep).tone).toBe('ok');
    expect(tones(deep, 'line')).toEqual(['ok']);
    expect(gauge(deep).ticks.map((t) => t.name)).toEqual(['SQUAT_DOWN', 'SQUAT_SHALLOW',
      'SQUAT_UP']);
    const shallow = exerciseMarks(run('squatsShallow', 2 * SQUAT_MS + SQUAT_MS / 2, 'squats')
      .input).marks;
    expect(gauge(shallow).tone).toBe('warn');
    expect(tones(shallow, 'line')).toEqual(['muted']);
  });

  it('says so when a camera at a desk sees no legs', () => {
    const { input } = run('squats', 3000, 'squats', (f) => upperBody([f])[0]!);
    const { marks } = exerciseMarks(input);
    expect(gauge(marks).status).toBe('nohy nejsou vidět');
    expect(gauge(marks).value).toBeNull();
    expect(gauge(marks).tone).toBe('muted');
    expect(marks.filter((m) => m.kind !== 'gauge')).toEqual([]);
  });

  it('draws the smallest accepted circle and the wrist reach for arm circles, with the turn', () => {
    // Face to the camera the hands go up and down on the screen: mid-rise here.
    const { input } = run('circlesForward', 6250, 'armCircles');
    const { marks } = exerciseMarks(input);
    const circles = marks.filter((m) => m.kind === 'circle') as Array<Extract<Mark,
      { kind: 'circle' }>>;
    // Per arm: the dashed minimum (CIRCLE_RADIUS of the arm) and the reach, wider than it.
    expect(circles).toHaveLength(4);
    expect(circles.filter((c) => c.dash).every((c) => c.tone === 'muted')).toBe(true);
    expect(circles.filter((c) => !c.dash).map((c) => c.tone)).toEqual(['ok', 'ok']);
    expect(circles[1].r).toBeGreaterThan(circles[0].r);
    expect(CIRCLE_RADIUS).toBeLessThan(1);
    const arrows = (list: Mark[]) => list.filter((m) => m.kind === 'line' && m.arrow);
    expect(arrows(marks)).toHaveLength(2);
    // Drawn too small to read, or an arm the analyser does not read: no arrow.
    expect(arrows(exerciseMarks({ ...input, s: 1000 }).marks)).toEqual([]);
    const dim = input.frame.world.map((l, k) => (k === LM.lWrist ? { ...l, visibility: 0.4 } : l));
    expect(arrows(exerciseMarks({ ...input, frame: { ...input.frame, world: dim } }).marks))
      .toHaveLength(1);
    expect(gauge(marks).tone).toBe('ok');
    expect(gauge(marks).status).toMatch(/dopředu/);
    const back = exerciseMarks(run('circlesBackward', 6000, 'armCircles').input).marks;
    expect(gauge(back).status).toMatch(/dozadu/);
  });

  it('points the arrow where the circling hand really goes on the screen', () => {
    // The athlete turned about the vertical axis, seen by a camera straight ahead.
    const turned = (f: PoseFrame, yaw: number): PoseFrame => ({ ...f, world: f.world.map((l) => ({
      ...l, x: l.x * Math.cos(yaw) + l.z * Math.sin(yaw),
      z: l.z * Math.cos(yaw) - l.x * Math.sin(yaw) })) });
    let checked = 0;
    for (const motion of ['circlesForward', 'circlesBackward', 'circlesSide'] as const) {
      for (const yaw of [0, Math.PI / 3, Math.PI / 2, Math.PI]) {
        const coach = new Coach('armCircles');
        for (let t = 0; t <= 4000; t += 1000 / 30) {
          coach.update(turned(pose(motion, t, t)!, yaw), t);
        }
        const s = coach.armCircles.snapshot();
        expect(s.direction).not.toBeNull();
        for (let t = 4000; t < 5200; t += 1000 / 30) {
          const f = turned(pose(motion, t, t)!, yaw);
          const next = turned(pose(motion, t + 10, t + 10)!, yaw);
          for (const a of armSamples(f)) {
            const [sh, wr] = a.side === 'left' ? [LM.lShoulder, LM.lWrist]
              : [LM.rShoulder, LM.rWrist];
            const move = (k: 'x' | 'y') => (next.world[wr][k] - next.world[sh][k])
              - (f.world[wr][k] - f.world[sh][k]);
            const to = heading(f, a, s.plane, s.speed, false);
            const [mx, my] = [move('x'), move('y')];
            const size = Math.hypot(to.x, to.y) * Math.hypot(mx, my);
            if (Math.hypot(to.x, to.y) < 0.4) continue;
            expect((to.x * mx + to.y * my) / size).toBeGreaterThan(0.8);
            const selfie = heading(f, a, s.plane, s.speed, true);
            expect(selfie.x).toBeCloseTo(-to.x);
            expect(selfie.y).toBeCloseTo(to.y);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it('greys the guard zone of a fist that is near the shoulder but below the chin', () => {
    const zones = (motion: Motion) => exerciseMarks(run(motion, 900, 'shadowbox').input).marks
      .filter((m) => m.kind === 'circle').map((m) => m.tone);
    expect(zones('idle')).toEqual(['muted', 'muted']);
    const { input } = run('shadowbox', 7000, 'shadowbox');
    const low = input.frame.world.map((l) => ({ ...l }));
    for (const [sh, wr] of [[LM.lShoulder, LM.lWrist], [LM.rShoulder, LM.rWrist]]) {
      // At the chin, then 20 cm under the shoulder: both within GUARD_REACH of it.
      low[wr] = { ...low[wr], x: low[sh].x, y: low[LM.nose].y + 0.12, z: low[sh].z - 0.1 };
    }
    const guard = (world: PoseFrame['world']) => exerciseMarks({ ...input,
      frame: { ...input.frame, world } }).marks.filter((m) => m.kind === 'circle')
      .map((m) => m.tone);
    expect(guard(low)).toEqual(['ok', 'ok']);
    low[LM.lWrist] = { ...low[LM.lWrist], y: low[LM.lShoulder].y + 0.2 };
    expect(guard(low)).toEqual(['muted', 'ok']);
  });

  it('counts an automatic session from the reps that proved the exercise, as it is saved', () => {
    const coach = new Coach();
    expect(coach.count).toBe(0);
    let shown = 0;
    let t = 0;
    for (; t <= 12000; t += 1000 / 30) {
      coach.update(pose('circlesForward', t, t), t);
      if (coach.exercise) shown = coach.count;
    }
    const end = coach.stop(t).find((e) => e.type === 'end');
    expect(shown).toBeGreaterThan(3);
    expect(end?.type === 'end' && end.summary.count).toBe(shown);
    expect(coach.count).toBe(0);
  });

  it('shows the guard zones and each hand\'s reach while shadowboxing', () => {
    const { input } = run('shadowbox', 7000, 'shadowbox');
    const { marks } = exerciseMarks(input);
    expect(marks.filter((m) => m.kind === 'circle' && m.dash)).toHaveLength(2);
    expect(marks.filter((m) => m.kind === 'label' && /%$/.test(m.text))).toHaveLength(2);
    const g = gauge(marks);
    expect(g.ticks.map((t) => t.name)).toEqual(['RETRACTED', 'EXTENDED']);
    expect(g.value).toBeGreaterThan(0);
    expect(g.status).toMatch(/^\d+/);
    // Without a measurable torso there is no metre on screen: no guard zone is drawn.
    const flat = exerciseMarks({ ...input, ppm: 0 }).marks;
    expect(flat.filter((m) => m.kind === 'circle')).toEqual([]);
    expect(reachShare(input.frame, [LM.lShoulder, LM.lShoulder, LM.lShoulder])).toBe(0);
  });

  it('measures joint angles the short way round, and picks the side it sees', () => {
    const f = pose('pushups', 0)!;
    const input: ExerciseInput = { pose: screen(f), frame: f, coach: new Coach(), count: 0,
      mirror: false, ppm: 0, s: 1 };
    const arc = jointArc(input, [LM.lShoulder, LM.lElbow, LM.lWrist], 20, 'ok');
    expect(arc.kind === 'arc' && arc.to - arc.from).toBeLessThanOrEqual(Math.PI);
    const p = screen(f);
    const vis = Array.from(p.vis);
    for (const k of [LM.lShoulder, LM.lElbow, LM.lWrist]) vis[k] = 0.1;
    const blindLeft = { ...input, pose: { ...p, vis } };
    expect(betterSide(blindLeft, [11, 13, 15], [12, 14, 16])).toEqual([12, 14, 16]);
    for (const k of [12, 14, 16]) vis[k] = 0.1;
    expect(betterSide(blindLeft, [11, 13, 15], [12, 14, 16])).toBeNull();
    expect(depthTone(null, 100, 130)).toBe('muted');
    expect(depthTone(90, 100, 130)).toBe('ok');
    expect(depthTone(120, 100, 130)).toBe('warn');
    expect(depthTone(170, 100, 130)).toBe('info');
  });
});

describe('the mark renderer', () => {
  it('places the gauge in the top band and clamps its needle', () => {
    expect(gaugeBox(640, 1)).toEqual({ x: 170, y: 10, w: 300, h: 46 });
    expect(gaugeBox(200, 1).w).toBe(180);
    // Under the framing badge only where the two would meet, however tall the badge is.
    expect(gaugeBox(640, 1, { right: 135, bottom: 40 }).y).toBe(10);
    expect(gaugeBox(640, 1, { right: 300, bottom: 40 }).y).toBe(48);
    expect(gaugeBox(360, 1, { right: 135, bottom: 60 })).toMatchObject({ x: 30, y: 68 });
    expect(gaugeX(-5, 0, 10, 0, 100)).toBe(0);
    expect(gaugeX(50, 0, 10, 0, 100)).toBe(100);
    expect(gaugeX(5, 0, 10, 0, 100)).toBe(50);
  });

  it('draws every kind of mark', () => {
    const calls: string[] = [];
    const ctx = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' && k !== 'then'
        ? (...a: unknown[]) => { calls.push(k); return a; }
        : undefined),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    const marks: Mark[] = [
      { kind: 'arc', x: 0, y: 0, r: 10, from: 0, to: 1, tone: 'ok' },
      { kind: 'arc', x: 0, y: 0, r: 10, from: 0, to: 1, tone: 'ok', dash: true },
      { kind: 'line', x1: 0, y1: 0, x2: 1, y2: 1, tone: 'bad' },
      { kind: 'line', x1: 0, y1: 0, x2: 1, y2: 1, tone: 'info', arrow: true },
      { kind: 'circle', x: 0, y: 0, r: 0, tone: 'muted', dash: true },
      { kind: 'dot', x: 0, y: 0, tone: 'warn' },
      { kind: 'label', x: 0, y: 0, text: '90°', tone: 'info' },
      { kind: 'gauge', title: 'Loket', value: 90, unit: '°', min: 60, max: 180,
        zones: [{ from: 60, to: 100, tone: 'ok' }], ticks: [{ at: 100, name: 'PUSHUP_DOWN' }],
        status: '3 · dole', tone: 'ok' },
      { kind: 'gauge', title: 'Loket', value: null, unit: '°', min: 60, max: 180, zones: [],
        ticks: [], status: '', tone: 'muted' },
    ];
    drawMarks(ctx, marks, 640, 1);
    drawMarks(ctx, marks.slice(-1), 360, 1, { right: 135, bottom: 60 });
    for (const k of ['arc', 'fill', 'lineTo', 'strokeText', 'fillText', 'fillRect', 'save',
      'restore']) expect(calls).toContain(k);
  });
});
