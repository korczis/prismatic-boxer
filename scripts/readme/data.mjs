// Measurements behind the README figures. Every series is produced by running the app's modules
// (loaded through Vite, see load.mjs): the demo athlete's poses go through the real analysers,
// and the control routine goes through the real routine engine.
import { r } from './svg.mjs';

export const FPS = 30;

/** Loads every module the figures need. */
export async function loadModules(load) {
  const [synth, types, body, pushups, circles, shadow, coach, geometry, program, runner, journal,
    workoutTypes, kernel, bio, metrics, diagnose, overlays] = await Promise.all([
    '/src/demo/synth.ts', '/src/vision/types.ts', '/src/analysis/body.ts',
    '/src/analysis/pushups.ts', '/src/analysis/armCircles.ts', '/src/analysis/shadowbox.ts',
    '/src/analysis/coach.ts', '/src/analysis/geometry.ts', '/src/workout/program.ts',
    '/src/workout/runner.ts', '/src/store/journal.ts', '/src/workout/types.ts',
    '/src/kernel/index.ts', '/src/kernel/biomech.ts', '/src/biomech/metrics.ts',
    '/src/biomech/diagnose.ts', '/src/biomech/exercise/index.ts',
  ].map((p) => load(p)));
  return {
    synth, types, body, pushups, circles, shadow, coach, geometry, program, runner, journal,
    workoutTypes, kernel, bio, metrics, diagnose, overlays,
  };
}

/** Times (ms) from 0 to `ms` at FPS. */
export const times = (ms, fps = FPS) =>
  Array.from({ length: Math.floor((ms * fps) / 1000) }, (_, i) => (i * 1000) / fps);

/** Every k-th element, always keeping the last. */
export function thin(xs, k) {
  return xs.filter((_, i) => i % k === 0 || i === xs.length - 1);
}

/** Push-ups: elbow angle and body line of a clean set, body line of a sagging one. */
export function pushupSeries(m, ms = 8000) {
  const a = new m.pushups.PushupAnalyzer();
  const elbow = [];
  const line = [];
  const reps = [];
  for (const t of times(ms)) {
    const f = m.synth.pose('pushups', t);
    for (const e of a.update(f)) {
      if (e.type === 'rep') reps.push({ t: r(t / 1000, 2), value: r(a.snapshot().elbowAngle, 1) });
    }
    const s = a.snapshot();
    if (s.elbowAngle !== null) elbow.push([r(t / 1000, 2), r(s.elbowAngle, 1)]);
    const bl = m.pushups.bodyLine(f);
    if (bl) line.push([r(t / 1000, 2), r(bl.angle, 1)]);
  }
  const sag = times(ms).flatMap((t) => {
    const bl = m.pushups.bodyLine(m.synth.pose('pushupsSag', t));
    return bl ? [[r(t / 1000, 2), r(bl.angle, 1)]] : [];
  });
  return {
    duration: ms / 1000,
    elbow: thin(elbow, 2),
    line: thin(line, 3),
    sag: thin(sag, 3),
    reps,
    up: m.pushups.PUSHUP_UP,
    down: m.pushups.PUSHUP_DOWN,
    shallow: m.pushups.PUSHUP_SHALLOW,
    lineLimit: m.pushups.PUSHUP_LINE,
  };
}

/** Arm circles: unwrapped turns, forward for `half` ms then backward for `half` ms. */
export function circleSeries(m, half = 4500) {
  const a = new m.circles.ArmCircleAnalyzer();
  let acc = 0;
  let prev = null;
  const turns = [];
  const circles = [];
  for (const t of times(2 * half)) {
    const motion = t < half ? 'circlesForward' : 'circlesBackward';
    const f = m.synth.pose(motion, t < half ? t : t - half, t);
    const s = m.circles.sagittal(f);
    if (prev !== null) acc += m.geometry.wrapPi(s.theta - prev);
    prev = s.theta;
    const turn = r(acc / (2 * Math.PI), 3);
    for (const e of a.update(f)) {
      if (e.type === 'circle') {
        circles.push({ t: r(t / 1000, 2), turns: turn, direction: e.direction });
      }
    }
    turns.push([r(t / 1000, 2), turn]);
  }
  return {
    duration: (2 * half) / 1000,
    turns: thin(turns, 2),
    circles,
    phases: [
      { direction: 'forward', from: 0, to: half / 1000 },
      { direction: 'backward', from: half / 1000, to: (2 * half) / 1000 },
    ],
  };
}

/** Shadowboxing: reach of each hand over one combination and the punches recognised. */
export function shadowSeries(m, ms = 3000) {
  const a = new m.shadow.ShadowboxAnalyzer();
  const reach = { left: [], right: [] };
  const punches = [];
  for (const t of times(ms)) {
    const f = m.synth.pose('shadowbox', t);
    const now = {};
    for (const side of ['left', 'right']) {
      const arm = m.body.arm(f, side);
      now[side] = r(m.geometry.dist(arm.wrist, arm.shoulder) / arm.length, 3);
      reach[side].push([r(t / 1000, 2), now[side]]);
    }
    for (const e of a.update(f)) {
      if (e.type === 'punch') {
        punches.push({ t: r(t / 1000, 2), hand: e.hand, kind: e.kind, reach: now[e.hand] });
      }
    }
  }
  return {
    duration: ms / 1000,
    reach,
    punches,
    extended: m.shadow.EXTENDED,
    retracted: m.shadow.RETRACTED,
  };
}

export const NAMES = { armCircles: 'Arm circles', pushups: 'Push-ups', shadowbox: 'Shadowboxing',
  squats: 'Squats', lunges: 'Lunges', jumpingJacks: 'Jumping jacks',
  highKnees: 'High knees', plank: 'Plank (s held)' };

/**
 * The owner's control routine (the default routine with the default settings) run through the
 * engine: timed phases run their full length, each push-up set reaches its target, and every
 * "ready" wait lasts a minute (it must count as nothing).
 */
export function accounting(m) {
  const routine = m.journal.defaultRoutine(m.workoutTypes.DEFAULT_SETTINGS);
  let clock = Date.UTC(2026, 11, 7, 8, 0, 0);
  const now = () => clock;
  const phases = m.program.buildProgram({ routine });
  const run = new m.runner.Runner(phases, { now, routineId: routine.id, runId: 'control-routine' });
  for (let guard = 0; !run.done && guard < 500; guard++) {
    const { phase } = run.current();
    if (phase.durationS !== null) {
      clock += phase.durationS * 1000;
      run.tick();
    } else {
      if (phase.kind === 'work') run.addRep(phase.targetReps ?? 0);
      clock += 60000;
      run.confirm(clock, phase.index);
    }
  }
  if (!run.done) throw new Error('the control routine did not finish');
  const blocks = run.blocks().map((b) => ({ ...b, name: NAMES[b.exercise] }));
  const record = m.journal.sessionFromRun(run, { source: 'routine', now: clock });
  return { routine, blocks, totals: run.totals(), record };
}

/** Image-landmark trails of the demo athlete for the banner and the p5 figures. */
export function trail(m, motion, from, to, step) {
  const out = [];
  for (let t = from; t <= to; t += step) out.push(m.synth.pose(motion, t));
  return out;
}

/** The sessions the coach closes over one programme of the athlete, sampled at `fps`. */
export function coachSessions(m, segments, fps = FPS) {
  const c = new m.coach.Coach();
  const total = m.synth.programmeLength(segments);
  const sessions = [];
  for (const t of times(total, fps)) {
    for (const e of c.update(m.synth.programmeAt(segments, t), t)) {
      if (e.type === 'end') sessions.push(e.summary);
    }
  }
  for (const e of c.stop(total)) sessions.push(e.summary);
  return sessions;
}

/**
 * The synthetic half of the training corpus: every named programme of the athlete, its
 * segments, its length and frame count at `fps`, and what today's rules count on it (the
 * baseline a learned model has to beat).
 */
export function corpus(m, fps = FPS) {
  return Object.entries(m.synth.PROGRAMMES).map(([name, segments]) => {
    const ms = m.synth.programmeLength(segments);
    return {
      name,
      segments: segments.map((s) => ({ motion: s.motion, seconds: s.ms / 1000 })),
      seconds: ms / 1000,
      frames: times(ms, fps).length,
      sessions: coachSessions(m, segments, fps)
        .map((x) => ({ exercise: x.exercise, count: x.count })),
    };
  });
}

/**
 * The per-frame input of a learned model: the world landmarks the analysers read (x, y, z
 * each) and the kernel's joint angles. `analysers` carry the landmark indices they read.
 */
export function featureLayout(m, analysers) {
  const joints = [...new Set(analysers.flatMap((a) => a.read))].sort((a, b) => a - b);
  const angles = m.kernel.ANGLES.map(([name]) => name);
  return { joints, angles, width: joints.length * 3 + angles.length };
}

/**
 * The proposed network (docs/ml.md, ADR 0004): causal 1-D convolutions over frames, then a
 * per-frame exercise head (softmax) and event head (sigmoid). A plan, not running code: its
 * size is derived from the feature width so the page cannot drift from the input.
 */
export const NETWORK = {
  channels: 32,
  kernel: 5,
  dilations: [1, 2, 4],
  exercises: ['none', 'pushups', 'armCircles', 'shadowbox'],
  events: ['rep', 'circleForward', 'circleBackward', 'straight', 'hook', 'uppercut'],
};

/** The layers of NETWORK over `width` inputs per frame, with their parameter counts. */
export function networkLayers(width, n = NETWORK) {
  const conv = n.dilations.map((d, i) => {
    const inputs = i === 0 ? width : n.channels;
    return {
      name: `conv${i + 1}`,
      shape: `${n.kernel} × ${inputs} → ${n.channels}, dilation ${d}`,
      params: n.kernel * inputs * n.channels + n.channels,
    };
  });
  const head = (name, outs) => ({
    name, shape: `${n.channels} → ${outs.length} (${outs.join(', ')})`,
    params: n.channels * outs.length + outs.length,
  });
  const layers = [...conv, head('exercise', n.exercises), head('events', n.events)];
  const params = layers.reduce((s, l) => s + l.params, 0);
  const field = 1 + (n.kernel - 1) * n.dilations.reduce((s, d) => s + d, 0);
  return { layers, params, bytes: params * 4, field };
}

/**
 * What the coach recognised over the demo programme, and the punches of one shadowboxing
 * programme by hand and kind: the data of the Chart.js figure.
 */
export function coachSummary(m) {
  const sessions = coachSessions(m, m.synth.DEMO);
  const a = new m.shadow.ShadowboxAnalyzer();
  const box = m.synth.PROGRAMMES.shadowbox;
  for (const t of times(m.synth.programmeLength(box))) a.update(m.synth.programmeAt(box, t));
  const s = a.snapshot();
  return {
    sessions: sessions.map((x) => ({
      exercise: x.exercise, name: NAMES[x.exercise], count: x.count,
      seconds: r(x.durationMs / 1000),
    })),
    kinds: s.byKind,
    hands: s.byHand,
    seconds: m.synth.programmeLength(box) / 1000,
  };
}

/** The phases of the default routine with the default settings, as the engine builds them. */
export function programPhases(m) {
  const routine = m.journal.defaultRoutine(m.workoutTypes.DEFAULT_SETTINGS);
  return m.program.buildProgram({ routine });
}

/**
 * The owner's early-stop check run through the engine: shadowboxing alone, stopped after one
 * round, the rest after it and `extraS` seconds of the second round.
 */
export function earlyStop(m, extraS = 17) {
  const settings = m.workoutTypes.DEFAULT_SETTINGS;
  let clock = Date.UTC(2026, 11, 7, 8, 0, 0);
  const run = new m.runner.Runner(
    m.program.buildProgram({ exercise: 'shadowbox', settings }),
    { now: () => clock },
  );
  const { roundS, restS } = settings.shadowbox;
  // The countdown first: it must count as nothing.
  const first = run.current().phase;
  if (first.kind === 'countdown') {
    clock += first.durationS * 1000;
    run.tick();
  }
  clock += roundS * 1000;
  run.tick();
  clock += restS * 1000;
  run.tick();
  clock += extraS * 1000;
  const blocks = run.finish(clock);
  return { roundS, restS, extraS, block: blocks[0], totals: run.totals(clock) };
}

/** Mean frame-to-frame movement of every world coordinate (as in tests/unit/kernel.test.ts). */
export function wobble(frames) {
  let sum = 0;
  let n = 0;
  for (let i = 1; i < frames.length; i++) {
    for (let k = 0; k < frames[i].world.length; k++) {
      const a = frames[i].world[k];
      const b = frames[i - 1].world[k];
      sum += Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);
      n += 3;
    }
  }
  return sum / n;
}

/**
 * The kernel at work, through its TypeScript twin (the WASM build is not needed to draw it):
 * the left hand's reach over a jab with camera-like jitter (the tests' own `jitter`), raw and
 * smoothed against the clean pose, and the jitter reduction on a still pose.
 */
export function kernelMeasure(m, jitter, ms = 1200) {
  const reach = (f) => {
    const a = m.body.arm(f, 'left');
    return m.geometry.dist(a.wrist, a.shoulder) / a.length;
  };
  const k = m.kernel.createTsKernel();
  const clean = [];
  const raw = [];
  const smooth = [];
  for (const t of times(ms)) {
    const truth = m.synth.pose('shadowbox', t, t);
    const noisy = jitter(truth, t);
    const s = r(t / 1000, 2);
    clean.push([s, r(reach(truth), 3)]);
    raw.push([s, r(reach(noisy), 3)]);
    smooth.push([s, r(reach(k.smooth(noisy)), 3)]);
  }
  const still = Array.from({ length: 300 }, (_, i) =>
    jitter(m.synth.programmeAt(m.synth.DEMO, 0), i * 33.3));
  const ks = m.kernel.createTsKernel();
  const smoothed = still.map((f) => ks.smooth(f));
  const peak = (xs) => Math.max(...xs.map(([, v]) => v));
  return {
    duration: ms / 1000,
    clean,
    raw,
    smooth,
    peaks: { clean: peak(clean), raw: peak(raw), smooth: peak(smooth) },
    factor: r(wobble(still.slice(30)) / wobble(smoothed.slice(30)), 1),
    extended: m.shadow.EXTENDED,
  };
}

/** The kernel's C ABI, read from the crate: [{name, args, ret, line}]. */
export function abi(rust) {
  const out = [];
  rust.split('\n').forEach((line, i) => {
    const f = /^pub extern "C" fn (\w+)\(([^)]*)\)(?:\s*->\s*([^{]+?))?\s*\{?\s*$/.exec(line);
    if (f) out.push({ name: f[1], args: f[2].trim(), ret: (f[3] ?? '').trim(), line: i + 1 });
  });
  return out;
}
