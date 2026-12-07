import { torsoTilt } from '../analysis/body';
import { Coach } from '../analysis/coach';
import { FAULTS } from '../analysis/glossary';
import { PLANK_TILT } from '../analysis/pushups';
import { METRICS, type Metric } from '../biomech/metrics';
import { pose, type Motion } from '../demo/synth';
import { FAULT_GUIDES, formatThreshold, GUIDES, pieces, SOURCES, THRESHOLDS } from
  '../guides/catalogue';
import { ANGLES } from '../kernel/index';
import { CONSTANTS } from '../ui/glossary';
import { JOINT_GROUPS, type JointGroup } from '../vision/framing';
import { EXERCISES, LM, type Exercise } from '../vision/types';
import type { Line, Piece } from './types';

/**
 * The derivations every kind shares: what a constant is worth, which exercise a motion of the
 * synthetic athlete is (the real coach decides), which joints a list of landmarks touches, which
 * metric of the biomechanics table measures a fault. Nothing here is a table of its own.
 */

const NUM = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 3 });

/** Every exported constant of the analysers and the framing that has a source line. */
export const constantNames = (): string[] => Object.keys(SOURCES).filter(isConstant);

/** Whether a name is an exported constant with a source line (it has a page). */
export const isConstant = (name: string): boolean =>
  typeof CONSTANTS[name] === 'number' && Boolean(SOURCES[name]);

/** A constant's value as the code has it, in its unit when the guides know the unit. */
export const constantText = (name: string): string => (THRESHOLDS[name]
  ? formatThreshold(name) : NUM.format(CONSTANTS[name]));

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

/** How long the coach watches a motion to say which exercise it is (ms). */
export const WATCH_MS = 4000;
const FRAME_MS = 1000 / 30;
const exerciseCache = new Map<Motion, Exercise | null>();

/** The exercise the real coach recognises in a motion of the synthetic athlete, or null. */
export function exerciseOfMotion(motion: Motion): Exercise | null {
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

/** Whether a metric means something during an exercise: its context fits the posture. */
export const metricFits = (m: Metric, ex: Exercise): boolean =>
  m.context === 'any' || (m.context === 'plank') === isPlank(ex);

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
    for (const f of Object.keys(new Coach().counts(ex).faults)) {
      out.set(f, [...(out.get(f) ?? []), ex]);
    }
  }
  return out;
}

/**
 * Threshold lines for a metric's chart: the constants in degrees of the faults that metric
 * measures, limited to `among` (the constants the page is about) when given.
 */
export function linesFor(metricId: string, among?: readonly string[]): Line[] {
  const names = Object.entries(FAULT_GUIDES)
    .filter(([f]) => faultMetric(f)?.id === metricId)
    .flatMap(([f, g]) => [...faultConstants(f), ...[g.why, g.fix].flatMap(quotedNames)]);
  return [...new Set(names)]
    .filter((n) => THRESHOLDS[n]?.unit === 'deg' && (!among || among.includes(n)))
    .map((n) => ({ name: n, value: THRESHOLDS[n].value }));
}

const quotedNames = (text: string): string[] => [...text.matchAll(/\{([A-Z_]+)\}/g)].map((m) => m[1]);

/** The constants a fault is decided by: the glossary's list and those its guide quotes. */
export function faultConstants(fault: string): string[] {
  const g = FAULT_GUIDES[fault as keyof typeof FAULT_GUIDES];
  return [...new Set([...FAULTS.find((f) => f.id === fault)?.constants ?? [],
    ...(g ? [g.why, g.fix].flatMap(quotedNames) : [])])];
}

/** First letter up: the metric table's labels are lower-case words. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
