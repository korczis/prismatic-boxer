// The laboratory: the demo athlete run through the real kernel and the real coach with the speed
// and the camera noise the visitor chooses, measured into four charts (joint angles, what was
// counted when, the arms' winding in each body plane, the coach's state). Everything here is a
// pure function of the parameters; src/landing/charts.ts draws it, src/landing/main.ts keeps the
// parameters in the address.
import { armSamples, PLANE_REACH, type ArmSample, type Plane } from '../analysis/armCircles';
import { Coach } from '../analysis/coach';
import { wrapPi } from '../analysis/geometry';
import { programmeAt } from '../demo/synth';
import { ANGLES, createTsKernel, type AngleName } from '../kernel/index';
import { EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { EXERCISE_LABEL } from './live';
import { DEFAULT_MOTION, isMotion, programmeOf, type MotionId } from './motions';
import { tokens, type ChartTheme, type Point } from './vitals';

export interface LabParams {
  motion: MotionId;
  /** How fast the athlete moves, relative to the demo. */
  speed: number;
  /** Camera noise: the jitter added to every world coordinate, in centimetres. */
  noise: number;
}

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const NOISE_MAX = 3;
export const NOISE_STEP = 0.5;
export const LAB_DEFAULTS: LabParams = { motion: DEFAULT_MOTION, speed: 1, noise: 0 };
/** How much of the programme a run measures, in seconds of the clock. */
export const LAB_SECONDS = 12;
/** How many joint angles the angle chart shows: those that move most in this run. */
export const LAB_ANGLES = 4;

const clampNoise = (n: number) => Math.min(NOISE_MAX, Math.max(0, Math.round(n / NOISE_STEP)
  * NOISE_STEP));

/** The laboratory's parameters from a query string (`lab`, `speed`, `noise`), else defaults. */
export function readLab(search: string): LabParams {
  const q = new URLSearchParams(search);
  const m = q.get('lab');
  const speed = Number(q.get('speed'));
  const noise = Number(q.get('noise'));
  return {
    motion: isMotion(m) ? m : LAB_DEFAULTS.motion,
    speed: (SPEEDS as readonly number[]).includes(speed) ? speed : LAB_DEFAULTS.speed,
    noise: Number.isFinite(noise) && q.has('noise') ? clampNoise(noise) : LAB_DEFAULTS.noise,
  };
}

/** The query with the laboratory's parameters set, keeping every other one. */
export function writeLab(search: string, p: LabParams): string {
  const q = new URLSearchParams(search);
  q.set('lab', p.motion);
  q.set('speed', String(p.speed));
  q.set('noise', String(p.noise));
  return `?${q.toString()}`;
}

/** Deterministic noise in [-0.5, 0.5) for a time and a channel. */
const wobble = (t: number, k: number): number => {
  const s = Math.sin(t * 7.13 + k * 91.7) * 15731.743;
  return s - Math.floor(s) - 0.5;
};

/** A frame with camera-like jitter of `cm` centimetres in the world, half as much in the image. */
export function shake(f: PoseFrame, t: number, cm: number): PoseFrame {
  if (cm <= 0) return f;
  const move = (ls: PoseFrame['world'], amp: number, k0: number) => ls.map((l, i) => ({
    ...l,
    x: l.x + wobble(t, k0 + i * 3) * amp,
    y: l.y + wobble(t, k0 + i * 3 + 1) * amp,
    z: l.z + wobble(t, k0 + i * 3 + 2) * amp,
  }));
  return { ...f, image: move(f.image, cm / 200, 0), world: move(f.world, cm / 100, 500) };
}

export interface LabEvent {
  t: number;
  exercise: Exercise;
  label: string;
}

export interface LabResult {
  angles: Array<{ name: AngleName; series: Point[] }>;
  actions: LabEvent[];
  faults: LabEvent[];
  /** The left arm's winding in turns, per body plane. */
  winding: { sagittal: Point[]; frontal: Point[] };
  /** The coach's state over time: 0 nothing, i + 1 for EXERCISES[i]. */
  state: Point[];
}

const round = (x: number, k = 100) => Math.round(x * k) / k;

/** Runs the athlete through the kernel and the coach with `p`; `fps` frames per clock second. */
export function runLab(p: LabParams, seconds = LAB_SECONDS, fps = 30): LabResult {
  const programme = programmeOf(p.motion);
  const kernel = createTsKernel();
  const coach = new Coach();
  const all = new Map<AngleName, Point[]>(ANGLES.map(([n]) => [n, []]));
  const actions: LabEvent[] = [];
  const faults: LabEvent[] = [];
  const winding = { sagittal: [] as Point[], frontal: [] as Point[] };
  const turns = { sagittal: 0, frontal: 0 };
  let prev: ArmSample | null = null;
  // Read as the analyser reads it: a plane counts only while the wrist reaches out in it.
  const turned = (a: ArmSample, b: ArmSample, p: Plane) => (
    Math.min(a[p].radius, b[p].radius) < PLANE_REACH ? 0
      : wrapPi(b[p].theta - a[p].theta) / (2 * Math.PI));
  const state: Point[] = [];
  let detected: Exercise | null = null;
  for (let i = 0; i <= seconds * fps; i++) {
    const t = (i * 1000) / fps;
    const s = round(t / 1000);
    const raw = programmeAt(programme, t * p.speed);
    if (!raw) continue; // untested: every demo programme has a pose at every time
    // As the training view does: the punches are read before the filter, the rest after it.
    const seen = shake({ ...raw, t }, t, p.noise);
    const f = kernel.smooth(seen);
    const a = kernel.angles(f);
    for (const [n] of ANGLES) all.get(n)!.push([s, round(a[n], 10)]);
    const arm = armSamples(f).find((x) => x.side === 'left');
    if (arm) {
      if (prev) {
        turns.sagittal += turned(prev, arm, 'sagittal');
        turns.frontal += turned(prev, arm, 'frontal');
      }
      prev = arm;
    }
    winding.sagittal.push([s, round(turns.sagittal)]);
    winding.frontal.push([s, round(turns.frontal)]);
    for (const e of coach.update(f, t, seen)) {
      if (e.type === 'detected') detected = e.exercise;
      if (e.type === 'action') actions.push({ t: s, exercise: e.exercise, label: e.label });
      if (e.type === 'fault') faults.push({ t: s, exercise: e.exercise, label: e.fault });
    }
    state.push([s, detected ? EXERCISES.indexOf(detected) + 1 : 0]);
  }
  const range = (xs: Point[]) => Math.max(...xs.map((x) => x[1])) - Math.min(...xs.map((x) => x[1]));
  const angles = [...all].map(([name, series]) => ({ name, series }))
    .sort((x, y) => range(y.series) - range(x.series)).slice(0, LAB_ANGLES);
  return { angles, actions, faults, winding, state };
}

export const LAB_CHARTS = ['lab-angles', 'lab-actions', 'lab-winding', 'lab-state'] as const;
export type LabChart = (typeof LAB_CHARTS)[number];

/** The Czech words of the laboratory's charts, keyed by what they name. */
export interface LabWords {
  time: string;
  angle: string;
  turns: string;
  sagittal: string;
  frontal: string;
  nothing: string;
  actions: string;
  fault: string;
  angleNames: Record<AngleName, string>;
}

const base = (k: ReturnType<typeof tokens>) => {
  const axis = {
    axisLine: { lineStyle: { color: k.grid } },
    axisLabel: { color: k.muted },
    splitLine: { lineStyle: { color: k.grid, type: 'dashed' as const } },
    nameTextStyle: { color: k.muted },
  };
  return {
    axis,
    common: {
      backgroundColor: 'transparent',
      textStyle: { color: k.ink },
      grid: { left: 48, right: 16, top: 36, bottom: 36 },
      tooltip: { trigger: 'axis' as const },
      legend: { top: 0, textStyle: { color: k.muted } },
    },
  };
};

/** The four ECharts options of a laboratory run, in the page's theme. */
export function labOptions(r: LabResult, w: LabWords, theme: ChartTheme): Record<LabChart, object> {
  const k = tokens(theme);
  const { axis, common } = base(k);
  const colours = [k.line, k.a, k.b, k.c];
  const time = { type: 'value' as const, name: w.time, min: 0, max: LAB_SECONDS, ...axis };
  const lanes = ['', ...EXERCISES.map((e) => EXERCISE_LABEL[e])];
  const scatter = (xs: LabEvent[], colour: string, name: string, symbol: string) => ({
    name,
    type: 'scatter' as const,
    symbol,
    symbolSize: 12,
    itemStyle: { color: colour },
    data: xs.map((e) => ({ value: [e.t, EXERCISES.indexOf(e.exercise) + 1], name: e.label })),
  });
  return {
    'lab-angles': {
      ...common,
      xAxis: time,
      yAxis: { type: 'value', name: w.angle, min: 0, max: 180, ...axis },
      series: r.angles.map((a, i) => ({
        name: w.angleNames[a.name], type: 'line', showSymbol: false, data: a.series,
        lineStyle: { color: colours[i], width: 2 }, itemStyle: { color: colours[i] },
      })),
    },
    'lab-actions': {
      ...common,
      tooltip: { trigger: 'item' as const },
      xAxis: time,
      yAxis: { type: 'category', data: lanes, ...axis },
      series: [
        scatter(r.actions, k.line, w.actions, 'circle'),
        scatter(r.faults, k.b, w.fault, 'triangle'),
      ],
    },
    'lab-winding': {
      ...common,
      xAxis: time,
      yAxis: { type: 'value', name: w.turns, ...axis },
      series: [
        { name: w.sagittal, type: 'line', showSymbol: false, data: r.winding.sagittal,
          lineStyle: { color: k.line, width: 2 }, itemStyle: { color: k.line } },
        { name: w.frontal, type: 'line', showSymbol: false, data: r.winding.frontal,
          lineStyle: { color: k.a, width: 2 }, itemStyle: { color: k.a } },
      ],
    },
    'lab-state': {
      ...common,
      xAxis: time,
      yAxis: { type: 'category', data: [w.nothing, ...lanes.slice(1)], ...axis },
      series: [{
        type: 'line', step: 'end', showSymbol: false, data: r.state,
        lineStyle: { color: k.line, width: 2 }, itemStyle: { color: k.line },
      }],
    },
  };
}
