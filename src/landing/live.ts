import { Coach, type Fault } from '../analysis/coach';
import { visibility } from '../analysis/geometry';
import { programmeAt, programmeLength, type Segment } from '../demo/synth';
import { EXERCISE_NAME, FAULT_TEXT, KERNEL_FAILED } from '../ui/labels';
import { SEEN_VISIBILITY } from '../vision/framing';
import { BONES, type Exercise, type Landmark, type PoseFrame } from '../vision/types';

/**
 * Czech names of the exercises and the one-line diagnoses, exactly as the app shows and speaks
 * them: read from the app's own tables (src/ui/labels.ts), so a new exercise or fault reaches the
 * landing with no edit here.
 */
export const EXERCISE_LABEL: Readonly<Record<Exercise, string>> = EXERCISE_NAME;
export const FAULT_LABEL: Readonly<Record<Fault, string>> = FAULT_TEXT;

/** In place of a chart or a replay that needs the push-up script, when it does not run. */
export const KERNEL_FAILED_HTML = '<p class="p-4 text-sm text-gray-600 dark:text-gray-300" '
  + `data-testid="kernel-failed">${KERNEL_FAILED.title}. ${KERNEL_FAILED.text}</p>`;

/** What the simulator shows next to the skeleton. */
export interface Diagnosis {
  detected: Exercise | null;
  /** Reps, circles or punches of the exercise in progress (or the last one). */
  count: number;
  /** The most recent faults, newest first, at most three. */
  faults: Fault[];
}

/**
 * Runs the real coach over a looping synthetic programme. step(t) advances to programme time
 * t (ms) — frames in between are fed at `fps`, so the analysers see the same cadence as from a
 * camera — and returns the pose to draw with the diagnosis so far.
 */
export class LiveDiagnosis {
  private coach = new Coach();
  /** Time of the next frame to feed; every frame before it has been fed. */
  private t = 0;
  private fed = -1;
  private frame: PoseFrame | null = null;
  private shown: Exercise | null = null;
  private faults: Fault[] = [];
  readonly length: number;

  constructor(private readonly programme: Segment[], private readonly fps = 30) {
    this.length = programmeLength(programme);
  }

  /** Advances to `clock` ms of wall time; the programme loops, and each loop starts afresh. */
  step(clock: number): { frame: PoseFrame | null; diagnosis: Diagnosis } {
    const target = clock % this.length;
    const dt = 1000 / this.fps;
    // A jump backwards (a new loop of the programme, or a reset) starts a fresh coach.
    if (target < this.fed) this.reset();
    // Never replay more than two seconds at once: a background tab must not stall the page.
    if (target - this.t > 2000) this.t = target - 2000;
    for (; this.t <= target; this.t += dt) {
      this.fed = this.t;
      this.frame = programmeAt(this.programme, this.t);
      for (const e of this.coach.update(this.frame, this.t)) {
        if (e.type === 'fault') this.faults = [e.fault, ...this.faults].slice(0, 3);
      }
    }
    const ex = this.coach.exercise ?? this.coach.detectedExercise;
    if (ex) this.shown = ex;
    return { frame: this.frame, diagnosis: this.diagnosis() };
  }

  private reset(): void {
    this.coach = new Coach();
    this.t = 0;
    this.fed = -1;
    this.frame = null;
    this.shown = null;
    this.faults = [];
  }

  diagnosis(): Diagnosis {
    const ex = this.shown;
    return {
      detected: ex,
      count: ex ? this.coach.counts(ex).count : 0,
      faults: [...this.faults],
    };
  }
}

/**
 * How opaque a joint or a bone is drawn: its confidence, by the app's one rule
 * (analysis/geometry.ts `visibility`). A missing, NaN or infinite confidence is unknown, so it
 * is drawn at 0, never at full strength.
 */
export const jointAlpha = (l: Landmark | undefined): number => visibility(l);
export const boneAlpha = (a: Landmark | undefined, b: Landmark | undefined): number =>
  Math.min(visibility(a), visibility(b));
/** A joint counts as seen at the framing check's own threshold. */
export const seen = (l: Landmark | undefined): boolean => visibility(l) >= SEEN_VISIBILITY;

/** The box the athlete's skeleton occupies over a whole programme, in image coordinates. */
export interface Framing {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

/** Fixed framing per programme (sampled every 100 ms), so the camera never chases the athlete. */
export function framing(programme: Segment[]): Framing {
  const joints = [...new Set(BONES.flat())];
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let t = 0; t < programmeLength(programme); t += 100) {
    const f = programmeAt(programme, t);
    for (const i of joints) {
      const l = f!.image[i];
      if (!seen(l)) continue;
      x0 = Math.min(x0, l.x);
      y0 = Math.min(y0, l.y);
      x1 = Math.max(x1, l.x);
      y1 = Math.max(y1, l.y);
    }
  }
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

/**
 * The portrait's face on the hero canvas, as shares of the canvas (the portrait is drawn
 * object-cover, anchored right): the skeleton never enters this box.
 */
export const FACE = { x0: 0.47, x1: 0.85, y0: 0.13, y1: 0.75 } as const;

/** Where the skeleton is framed: the lower left of the canvas, clear of the face. */
export const STAGE = { cx: 0.24, cy: 0.76, w: 0.4, h: 0.42 } as const;

/** Where a normalised landmark lands on a width × height canvas, inside STAGE. */
export function place(l: Landmark, f: Framing, width: number, height: number) {
  const scale = Math.min((height * STAGE.h) / f.h, (width * STAGE.w) / f.w);
  return {
    x: width * STAGE.cx + (l.x - f.cx) * scale,
    y: height * STAGE.cy + (l.y - f.cy) * scale,
  };
}
