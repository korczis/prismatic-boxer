import { describe, expect, it } from 'vitest';
import { Coach } from '../../src/analysis/coach';
import { CIRCLE_RADIUS } from '../../src/analysis/armCircles';
import { HIGH_KNEE_UP } from '../../src/analysis/highKnees';
import { JACK_ARMS_UP } from '../../src/analysis/jumpingJacks';
import { LUNGE_DOWN } from '../../src/analysis/lunges';
import { PLANK_LINE } from '../../src/analysis/plank';
import { PUSHUP_DOWN } from '../../src/analysis/pushups';
import { SQUAT_DOWN } from '../../src/analysis/squats';
import { drawMarks, gaugeBox, gaugeX, TONE_CLASS, TONE_COLOR } from '../../src/biomech/exercise/draw';
import {
  exerciseMarks, OVERLAY_LIST, OVERLAYS, shownExercise,
} from '../../src/biomech/exercise/index';
import {
  betterSide, depthTone, jointArc, type ExerciseInput, type Mark,
} from '../../src/biomech/exercise/marks';
import { reachShare } from '../../src/biomech/exercise/shadowbox';
import {
  HIGH_KNEES_MS, JACK_MS, LUNGE_MS, pose, PUSHUP_MS, SQUAT_MS, type Motion,
} from '../../src/demo/synth';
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
    ppm: 300, s: 1 } };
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
    expect(exerciseMarks({ pose: screen(f), frame: f, coach, count: 0, ppm: 300, s: 1 }))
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

  it('reads the front knee of a lunge and leaves the rear one muted', () => {
    const { input } = run('lunges', 2 * LUNGE_MS + LUNGE_MS / 2, 'lunges');
    const { exercise, marks } = exerciseMarks(input);
    expect(exercise).toBe('lunges');
    const g = gauge(marks);
    expect(g.value).toBeLessThanOrEqual(LUNGE_DOWN);
    expect(g.tone).toBe('ok');
    expect(g.status).toBe('2 · dole');
    expect(g.ticks.map((t) => t.name)).toEqual(['LUNGE_DOWN', 'LUNGE_SHALLOW', 'LUNGE_UP']);
    expect(tones(marks, 'arc').sort()).toEqual(['muted', 'ok']);
    expect(tones(marks, 'label')).toEqual(['ok']);
    const desk = exerciseMarks(run('lunges', 3000, 'lunges', (f) => upperBody([f])[0]!).input);
    expect(desk.marks.filter((m) => m.kind !== 'gauge')).toEqual([]);
    expect(gauge(desk.marks)).toMatchObject({ value: null, tone: 'muted' });
  });

  it('shows the arms and the feet of a jumping jack against their thresholds', () => {
    const open = exerciseMarks(run('jacks', 4 * JACK_MS + JACK_MS / 2, 'jumpingJacks').input);
    expect(open.exercise).toBe('jumpingJacks');
    expect(gauge(open.marks).value).toBeGreaterThanOrEqual(JACK_ARMS_UP);
    expect(gauge(open.marks).status).toMatch(/^4 · \d+\/min · roznožení$/);
    expect(gauge(open.marks).ticks.map((t) => t.name)).toEqual(['JACK_ARMS_DOWN',
      'JACK_ARMS_HALF', 'JACK_ARMS_UP']);
    // Two arms and the line between the ankles.
    expect(tones(open.marks, 'line')).toEqual(['ok', 'ok', 'ok']);
    const closed = exerciseMarks(run('jacks', 4 * JACK_MS, 'jumpingJacks').input).marks;
    expect(tones(closed, 'line')).toEqual(['info', 'info', 'info']);
    const low = exerciseMarks(run('jacksLowArms', JACK_MS / 2, 'jumpingJacks').input).marks;
    expect(gauge(low).tone).toBe('warn');
    const desk = exerciseMarks(run('jacks', 3000, 'jumpingJacks', (f) => upperBody([f])[0]!)
      .input).marks;
    expect(tones(desk, 'line')).toHaveLength(2);
  });

  it('shows the thighs of high knees against the height of the hips', () => {
    const at = (m: Motion, ms: number) => exerciseMarks(run(m, ms, 'highKnees').input);
    const left = at('highKnees', 4 * HIGH_KNEES_MS + HIGH_KNEES_MS / 4);
    expect(left.exercise).toBe('highKnees');
    expect(gauge(left.marks).value).toBeGreaterThanOrEqual(HIGH_KNEE_UP);
    expect(gauge(left.marks).status).toMatch(/^8 · \d+\/min · levá nahoře$/);
    expect(gauge(left.marks).ticks.map((t) => t.name)).toEqual(['HIGH_KNEE_DOWN',
      'HIGH_KNEE_HALF', 'HIGH_KNEE_UP']);
    // The line at hip height, then the raised left thigh and the standing right one.
    expect(tones(left.marks, 'line')).toEqual(['ok', 'ok', 'info']);
    expect(tones(left.marks, 'label')).toEqual(['ok']);
    const right = at('highKnees', 4 * HIGH_KNEES_MS + (3 * HIGH_KNEES_MS) / 4).marks;
    expect(tones(right, 'line')).toEqual(['ok', 'info', 'ok']);
    expect(gauge(right).status).toContain('pravá nahoře');
    const low = at('highKneesLow', HIGH_KNEES_MS / 4).marks;
    expect(tones(low, 'line')).toEqual(['muted', 'warn', 'info']);
    const standing = at('idle', 1000).marks;
    expect(tones(standing, 'label')).toEqual([]);
    expect(gauge(standing).status).toBe('0');
    const desk = exerciseMarks(run('highKnees', 3000, 'highKnees', (f) => upperBody([f])[0]!)
      .input).marks;
    expect(desk.filter((m) => m.kind !== 'gauge')).toEqual([]);
    expect(gauge(desk)).toMatchObject({ value: null, tone: 'muted' });
  });

  it('keeps the plank line green while it holds and turns it red when the hips drop', () => {
    const held = exerciseMarks(run('plank', 5500, 'plank').input);
    expect(held.exercise).toBe('plank');
    expect(gauge(held.marks).value).toBeGreaterThanOrEqual(PLANK_LINE);
    expect(gauge(held.marks).status).toBe('5 · drží');
    expect(gauge(held.marks).ticks.map((t) => t.name)).toEqual(['PLANK_LINE']);
    expect(tones(held.marks, 'line')).toEqual(['ok', 'ok', 'ok']);
    const sag = exerciseMarks(run('plankSag', 1000, 'plank').input).marks;
    expect(tones(sag, 'line')).toEqual(['bad', 'bad', 'bad']);
    expect(gauge(sag).status).toBe('0 · čas stojí');
    // Straight, with the arms hanging in the air: nothing carries the body.
    const lying = exerciseMarks(run('plank', 1000, 'plank', (f) => {
      for (const k of [LM.lElbow, LM.lWrist, LM.rElbow, LM.rWrist]) {
        f.world[k].y = f.world[LM.lShoulder].y;
      }
      return f;
    }).input).marks;
    expect(tones(lying, 'line')).toEqual(['warn', 'warn', 'warn']);
  });

  it('draws the smallest accepted circle and the wrist reach for arm circles, with the turn', () => {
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
    expect(gauge(marks).tone).toBe('ok');
    expect(gauge(marks).status).toMatch(/dopředu/);
    const back = exerciseMarks(run('circlesBackward', 6000, 'armCircles').input).marks;
    expect(gauge(back).status).toMatch(/dozadu/);
  });

  it('shows no count on the gauge in a rest or a countdown', () => {
    const status = (motion: Motion, ex: Exercise) => {
      const { input } = run(motion, 7000, ex);
      return gauge(exerciseMarks({ ...input, count: null }).marks).status;
    };
    expect(status('pushups', 'pushups')).toMatch(/^(nahoře|dole)$/);
    expect(status('squats', 'squats')).toMatch(/^(nahoře|dole)$/);
    expect(status('circlesForward', 'armCircles')).toMatch(/^dopředu · \d+\/min$/);
    expect(status('shadowbox', 'shadowbox')).toMatch(/^\d+\/min · kryt \d+ %$/);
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
      ppm: 0, s: 1 };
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
