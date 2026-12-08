// One run of the analyser laboratory: the demo athlete does an exercise well and then with each
// fault the demo can show, and a coach fixed on that exercise, tuned as the visitor chose, counts
// it frame by frame. The overlay's own marks are kept for every frame, so the page can show any
// moment exactly as the training would have drawn it. A pure function of its inputs.
import { Coach, type Fault, type Tuning } from '../analysis/coach';
import { FAULTS } from '../analysis/glossary';
import { OVERLAYS } from '../biomech/exercise';
import type { Mark, Tone } from '../biomech/exercise/marks';
import { programmeAt, PROGRAMMES, type Motion, type Segment } from '../demo/synth';
import { EXERCISE_NAME } from '../ui/labels';
import { EXERCISES, LM, type Exercise, type PoseFrame } from '../vision/types';

/** The size of the picture the marks are measured in; the page scales it to its box. */
export const LAB_SIZE = { width: 640, height: 480 } as const;
export const LAB_FPS = 30;

/** A part of the programme: a motion, and the fault it shows (none: done well). */
export interface LabSegment extends Segment {
  fault: Fault | null;
}

const seg = (motion: Motion, ms: number, fault: Fault | null = null): LabSegment =>
  ({ motion, ms, fault });

/** Each exercise done well, then with every fault the demo athlete can show. */
export const LAB_PROGRAMMES: Record<Exercise, readonly LabSegment[]> = {
  pushups: [seg('idle', 1000), seg('pushups', 8000), seg('pushupsShallow', 6000, 'shallow'),
    seg('pushupsSag', 6000, 'hipsSag')],
  armCircles: [seg('idle', 1000), seg('circlesForward', 6000), seg('circlesBackward', 6000),
    seg('circlesBent', 5000, 'bentArms')],
  shadowbox: [seg('idle', 1000), seg('shadowbox', 9000),
    seg('shadowboxGuardDown', 9000, 'guardDown')],
  squats: [seg('idle', 1000), seg('squats', 10000), seg('squatsShallow', 7500, 'shallowSquat')],
  lunges: [seg('idle', 1000), seg('lunges', 9600), seg('lungesShallow', 4800, 'lungeShallow'),
    seg('lungesKneeForward', 4800, 'kneeForward'), seg('lungesValgus', 4800, 'kneeValgus'),
    seg('lungesLean', 4800, 'torsoLean')],
  jumpingJacks: [seg('idle', 1000), seg('jacks', 8000), seg('jacksLowArms', 4000, 'armsLow'),
    seg('jacksNarrow', 4000, 'feetNarrow')],
  highKnees: [seg('idle', 1000), seg('highKnees', 8000), seg('highKneesLow', 4000, 'kneesLow'),
    seg('highKneesLean', 4000, 'leanBack')],
  plank: [seg('idle', 1000), seg('plank', 8000), seg('plankSag', 8000, 'plankSag'),
    seg('plankPike', 8000, 'plankPike')],
};

/** The demo programme that shows the exercise done well: the one playing the same motion. */
export const demoOfExercise = (ex: Exercise): string => Object.keys(PROGRAMMES).find((name) =>
  PROGRAMMES[name].length === 2 && PROGRAMMES[name][1].motion === LAB_PROGRAMMES[ex][1].motion)!;

/** The exercise a demo programme shows; any other name is boxing, as the 3D laboratory plays it. */
export const exerciseOfDemo = (name: string): Exercise =>
  EXERCISES.find((ex) => demoOfExercise(ex) === name) ?? 'shadowbox';

/** The name of a fault, as the glossary has it. */
export const faultName = (f: Fault): string => FAULTS.find((x) => x.id === f)!.name;

/** What a part of the programme shows, in Czech. */
export function segmentLabel(ex: Exercise, s: LabSegment): string {
  if (s.motion === 'idle') return 'Klid';
  return s.fault ? faultName(s.fault) : EXERCISE_NAME[ex];
}

export interface LabFrame {
  t: number;
  frame: PoseFrame | null;
  /** The overlay's marks on this frame, the gauge last. */
  marks: Mark[];
  /** The gauge's reading: the analyser's driving signal. */
  value: number | null;
  tone: Tone;
  status: string;
}

export interface LabEvent {
  t: number;
  kind: 'count' | 'fault';
  /** The rep, circle direction or punch kind; the fault's id. */
  label: string;
}

export interface LabRun {
  exercise: Exercise;
  duration: number;
  frames: LabFrame[];
  events: LabEvent[];
  count: number;
  faults: Partial<Record<Fault, number>>;
  /** Each part of the programme on the clock: from, to, and its label. */
  parts: Array<{ from: number; to: number; label: string; fault: Fault | null }>;
  /** The gauge of the last frame that had one: its scale, zones and ticks. */
  gauge: Extract<Mark, { kind: 'gauge' }> | null;
}

/** The overlay's view of a frame: the image landmarks in the picture's pixels. */
function screenOf(f: PoseFrame): { x: number[]; y: number[]; vis: number[]; ppm: number } {
  const { width, height } = LAB_SIZE;
  const x = f.image.map((l) => l.x * width);
  const y = f.image.map((l) => l.y * height);
  // A landmark without a confidence is not seen: guessing it seen would draw a made-up joint.
  const vis = f.image.map((l) => l.visibility ?? 0);
  const a = LM.lShoulder;
  const b = LM.lHip;
  const px = Math.hypot(x[a] - x[b], y[a] - y[b]);
  const wa = f.world[a];
  const wb = f.world[b];
  const m = Math.hypot(wa.x - wb.x, wa.y - wb.y, wa.z - wb.z);
  return { x, y, vis, ppm: m > 0 ? px / m : 0 };
}

/** Runs the exercise's programme through a coach with the tuning, frame by frame. */
export function runLab(ex: Exercise, tuning: Partial<Tuning> = {}, fps = LAB_FPS): LabRun {
  const programme = LAB_PROGRAMMES[ex];
  const coach = new Coach(ex, tuning);
  const events: LabEvent[] = [];
  const frames: LabFrame[] = [];
  const duration = programme.reduce((s, p) => s + p.ms, 0);
  let gauge: LabRun['gauge'] = null;
  coach.begin(0);
  for (let i = 0; i * 1000 < duration * fps; i++) {
    const t = (i * 1000) / fps;
    // The run never reaches the programme's end, so the loop programmeAt allows never wraps.
    const frame = programmeAt([...programme], t);
    for (const e of coach.update(frame, t)) {
      if (e.type === 'action') events.push({ t: e.t, kind: 'count', label: e.label });
      if (e.type === 'fault') events.push({ t: e.t, kind: 'fault', label: e.fault });
    }
    let marks: Mark[] = [];
    if (frame) {
      const { x, y, vis, ppm } = screenOf(frame);
      marks = OVERLAYS[ex].marks({ pose: { x, y, vis }, frame, coach,
        count: coach.count, ppm, s: 1 });
    }
    const g = marks.find((m): m is Extract<Mark, { kind: 'gauge' }> => m.kind === 'gauge');
    if (g) gauge = g;
    frames.push({ t, frame, marks, value: g?.value ?? null, tone: g?.tone ?? 'muted',
      status: g?.status ?? '' });
  }
  const end = coach.stop(duration).find((e) => e.type === 'end');
  const summary = end && end.type === 'end' ? end.summary : null;
  let from = 0;
  const parts = programme.map((p) => {
    const part = { from, to: from + p.ms, label: segmentLabel(ex, p), fault: p.fault };
    from += p.ms;
    return part;
  });
  return { exercise: ex, duration, frames, events, count: summary?.count ?? 0,
    faults: summary?.faults ?? {}, parts, gauge };
}

/** The frame shown at time t: the last one at or before it. */
export function frameIndex(run: LabRun, t: number): number {
  const i = Math.floor((t / 1000) * (run.frames.length / (run.duration / 1000)));
  return Math.min(run.frames.length - 1, Math.max(0, i));
}
