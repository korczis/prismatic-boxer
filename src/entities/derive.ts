import { torsoTilt } from '../analysis/body';
import { Coach } from '../analysis/coach';
import { FAULTS } from '../analysis/glossary';
import { PLANK_TILT } from '../analysis/pushups';
import { METRICS, type Metric } from '../biomech/metrics';
import { pose, type Motion } from '../demo/synth';
import {
  FAULT_GUIDES, faultsOf, formatThreshold, GUIDES, pieces, quoted, SOURCES, THRESHOLDS,
} from '../guides/catalogue';
import { ANGLES } from '../kernel/index';
import { scriptFailure } from '../kernel/scripts';
import { CONSTANTS } from '../ui/glossary';
import { JOINT_GROUPS, type JointGroup } from '../vision/framing';
import { countsReps, EXERCISES, LM, type Exercise } from '../vision/types';
import type { Line, Piece } from './types';

/**
 * The derivations every kind shares: what a constant is worth, which exercise a motion of the
 * synthetic athlete is (the real coach decides), which joints a list of landmarks touches, which
 * metric of the biomechanics table measures a fault. Nothing here is a table of its own.
 */

/** A number in Czech (decimal comma): at most three decimals, or exactly `digits`. */
export const decimal = (v: number, digits?: number): string => v.toLocaleString('cs-CZ',
  digits === undefined ? { maximumFractionDigits: 3 }
    : { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Where a constant is defined, its comment and its unit, as the docs generator derives them. */
export const sourceOf = (name: string) =>
  SOURCES[name] as { path: string; line: number; doc: string; unit?: string };

/** Every exported constant of the analysers and the framing that has a source line. */
export const constantNames = (): string[] => Object.keys(SOURCES).filter(isConstant);

/** Whether a name is an exported constant with a source line (it has a page). */
export const isConstant = (name: string): boolean =>
  typeof CONSTANTS[name] === 'number' && Boolean(SOURCES[name]);

/** The generator's units in Czech. */
const UNIT_TEXT: Record<string, string> = {
  degrees: '°', radians: 'rad', fps: 'snímků za sekundu', frames: 'snímků', sessions: 'tréninků',
  'hip widths': 'šířky boků', hips: 'šířky boků',
  'shoulder widths': 'šířky ramen', 'heights of the neck': 'výšky krku',
  'torso lengths': 'délky trupu', share: 'podíl',
};

/** A constant's unit in Czech: the guides' own, else the one derived from its source line. */
export function unitOf(name: string): string {
  const known = THRESHOLDS[name]?.unit;
  const unit = known === 'deg' ? 'degrees' : known ?? sourceOf(name).unit!;
  return UNIT_TEXT[unit] ?? unit;
}

/** A constant's value as a person reads it: 150°, 60 %, 250 ms, 0,05 m. */
export function constantText(name: string): string {
  if (THRESHOLDS[name]) return formatThreshold(name);
  const [v, unit] = [CONSTANTS[name], unitOf(name)];
  if (unit === '°') return `${decimal(v)}°`;
  return unit === 'podíl' ? `${decimal(v * 100)} %` : `${decimal(v)} ${unit}`;
}

export const constantPiece = (name: string): Piece =>
  ({ constant: name, value: constantText(name), label: `${name} = ${constantText(name)}` });

/** A guide's text with its {NAME} placeholders as constants. */
export const quotedPieces = (text: string): Piece[] => pieces(text)
  .map((p) => ('text' in p ? p.text : { constant: p.name, value: p.value }));

/** A text that names constants bare (a technique's signal): each named one becomes a piece. */
export function namedPieces(text: string, names: readonly string[]): Piece[] {
  const known = names.filter((n) => CONSTANTS[n] !== undefined);
  if (!known.length) return [text];
  const re = new RegExp(`\\b(${known.join('|')})\\b`, 'g');
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(constantPiece(m[1]));
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

export const refsOf = (kind: string, ids: readonly string[], via: string) =>
  [...new Set(ids)].map((id) => ({ kind, id, via }));

/** How long the coach watches a motion to say which exercise it is (ms): squats are recognised
 *  on the second one, about 6 s in. */
export const WATCH_MS = 8000;
const FRAME_MS = 1000 / 30;
const exerciseCache = new Map<Motion, Exercise | null>();

/** The exercise the real coach recognises in a motion of the synthetic athlete, or null (also
 *  for push-ups whose script failed). Call it once `scriptsReady` has settled. */
export function exerciseOfMotion(motion: Motion): Exercise | null {
  if (scriptFailure() && motion.startsWith('pushups')) return null;
  if (exerciseCache.has(motion)) return exerciseCache.get(motion)!;
  const coach = new Coach();
  const seen = new Map<Exercise, number>();
  for (let t = 0; t < WATCH_MS; t += FRAME_MS) {
    coach.update(pose(motion, t, t), t);
    const d = coach.detectedExercise;
    if (d) seen.set(d, (seen.get(d) ?? 0) + 1);
  }
  const best = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  exerciseCache.set(motion, best);
  return best;
}

/** Whether an exercise is done lying (its guide's motion tilts the torso past PLANK_TILT). */
export const isPlank = (ex: Exercise): boolean =>
  torsoTilt(pose(GUIDES[ex].motion, 0)!) > PLANK_TILT;

const faultCache = new Map<Exercise, string[]>();
/** The faults an exercise's analyser reports (a coach is built once to ask). */
export function faultsIn(ex: Exercise): string[] {
  if (!faultCache.has(ex)) faultCache.set(ex, faultsOf(ex));
  return faultCache.get(ex)!;
}

/** Whether a metric reads the joint that gives away one of the exercise's faults (the knee of a
 *  squat), whatever posture the overlay shows it in. */
const tellsFault = (m: Metric, ex: Exercise): boolean => m.group === 'joint'
  && faultsIn(ex).some((f) => faultMetric(f)?.joints.join() === m.joints.join());

/** Whether a metric means something during an exercise: its context fits the posture, or it
 *  reads the joint one of the exercise's faults is measured at. */
export const metricFits = (m: Metric, ex: Exercise): boolean =>
  // A plank lies like a push-up and has no reps.
  (m.group !== 'rep' || countsReps(ex))
  && (m.context === 'any' || (m.context === 'plank') === isPlank(ex) || tellsFault(m, ex));

/** The joint groups (framing.ts) that hold any of these landmarks. */
export const groupsOf = (landmarks: readonly number[]): JointGroup[] =>
  (Object.entries(JOINT_GROUPS) as Array<[JointGroup, readonly number[]]>)
    .filter(([, idx]) => idx.some((i) => landmarks.includes(i))).map(([g]) => g);

export const landmarksOf = (names: ReadonlyArray<keyof typeof LM>): number[] =>
  names.map((n) => LM[n]);

/**
 * The metric that measures a fault: the kernel's angle whose three joints are exactly the joints
 * the fault's guide names (shoulder, elbow, wrist is the elbow angle). Null when no angle is.
 */
export function faultMetric(fault: string): Metric | null {
  const g = FAULT_GUIDES[fault as keyof typeof FAULT_GUIDES];
  if (!g) return null;
  const want = new Set(landmarksOf(g.joints));
  const row = ANGLES.find(([, a, v, c]) => want.size === 3 && [a, v, c].every((i) => want.has(i)));
  if (!row) return null;
  return METRICS.find((m) => m.id === `${row[0].replace(/(Left|Right)$/, '')}Angle`) ?? null;
}

/** The faults the analysers report, by exercise, read from the analysers themselves. */
export function faultExercises(): Map<string, Exercise[]> {
  const out = new Map<string, Exercise[]>();
  for (const ex of EXERCISES) {
    for (const f of faultsIn(ex)) out.set(f, [...(out.get(f) ?? []), ex]);
  }
  return out;
}

/**
 * The kernel metric a constant is a level of: the angle that measures the fault it decides, the
 * elbow or knee angle its comment names, the wrist speed for a speed. Null when no chart of the
 * kernel's can draw it as a line.
 */
export function constantMetric(name: string): string | null {
  const { doc, unit } = sourceOf(name);
  if (unit === 'm/s') return 'wristSpeed';
  if (unit !== 'degrees') return null;
  const fault = Object.keys(FAULT_GUIDES)
    .find((f) => faultMetric(f) && faultConstants(f).includes(name));
  if (fault) return faultMetric(fault)!.id;
  return /\belbow\b/i.test(doc) ? 'elbowAngle' : /\bknee\b/i.test(doc) ? 'kneeAngle' : null;
}

/**
 * Threshold lines of a metric's chart: among the constants the page is about, or (without
 * `among`) those that decide the faults of the exercise being played. Arm circles never show a
 * push-up's depth.
 */
export function linesFor(metricId: string, ex: Exercise | null, among?: readonly string[]):
  Line[] {
  const names = among ?? (ex ? faultsIn(ex).flatMap(faultConstants) : []);
  return [...new Set(names)].filter((n) => isConstant(n) && constantMetric(n) === metricId)
    .map((n) => ({ name: n, value: CONSTANTS[n] }));
}

/** The constants a fault is decided by: the glossary's list and those its guide quotes. */
export function faultConstants(fault: string): string[] {
  const g = FAULT_GUIDES[fault as keyof typeof FAULT_GUIDES];
  return [...new Set([...FAULTS.find((f) => f.id === fault)?.constants ?? [],
    ...(g ? [g.why, g.fix].flatMap(quoted) : [])])];
}

/** First letter up: the metric table's labels are lower-case words. A Greek symbol (ω loket)
 *  stays as it is: its capital is another symbol. */
export const cap = (s: string): string => s.replace(/^\p{Script=Latin}/u, (c) => c.toUpperCase());
