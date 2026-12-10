import type { Fault } from '../analysis/coach';
import { EXERCISES, LM, type Exercise, type Landmark, type PoseFrame } from './types';

/**
 * Framing: whether the camera's picture holds what the analysers need, and what the person
 * should do about it (step back, come closer, move sideways). It reads the image landmarks of
 * one frame only; the training view draws its answer over the video.
 */

/** Landmark confidence from which a joint counts as seen (the analysers' own floor). */
export const SEEN_VISIBILITY = 0.5;
/** A joint nearer than this share of the picture to its edge is leaving it. */
export const EDGE = 0.02;
/**
 * Arm length (shoulder to wrist) as a multiple of shoulder width. A forearm pointing at the
 * camera looks short, so the reach drawn around a shoulder is never less than this; the unit
 * suite checks it against the synthetic athlete's proportions.
 */
export const ARM_TO_SHOULDERS = 1.5;
/** Share of an arm's reach that may leave the picture before the person is told to step back. */
export const REACH_SLACK = 0.1;
/** Shoulder width, as a share of the picture's width, under which the person is too far. */
export const MIN_SHOULDERS = 0.08;
/** How far (share of the width) the shoulders' midpoint may sit from the centre. */
export const CENTRE_BAND = 0.22;
/** Torso tilt (degrees) from which the person lies: push-ups are framed side on, whole body. */
export const LYING_TILT = 55;

export type JointGroup = 'head' | 'shoulders' | 'elbows' | 'wrists' | 'hips' | 'knees' | 'ankles';

/** The joints shown to the person, by group, in the order a body is read top to bottom. */
export const JOINT_GROUPS: Record<JointGroup, readonly number[]> = {
  head: [LM.nose],
  shoulders: [LM.lShoulder, LM.rShoulder],
  elbows: [LM.lElbow, LM.rElbow],
  wrists: [LM.lWrist, LM.rWrist],
  hips: [LM.lHip, LM.rHip],
  knees: [LM.lKnee, LM.rKnee],
  ankles: [LM.lAnkle, LM.rAnkle],
};
export const GROUPS = Object.keys(JOINT_GROUPS) as JointGroup[];

/** A joint group an exercise needs: how many of its joints the picture should show, how many of
 *  them the count reads, and the cues that need all of those shown when the count does not. */
export type Need = readonly [
  group: JointGroup, shown: number, counted: number, cues?: readonly Fault[],
];

/**
 * What each analyser needs in the picture: one arm suffices for arm circles; a punch shows both
 * shoulders to tell the hands apart, and counts by one arm alone, as in a side-on stance; a push-up
 * is judged on one side, shoulder to ankle (the body line), and counts without the ankles. A unit
 * test hides every group and proves that the analysers read what `counted` says.
 */
export const NEEDS: Record<Exercise, readonly Need[]> = {
  armCircles: [['shoulders', 1, 1], ['elbows', 1, 1], ['wrists', 1, 1]],
  shadowbox: [['shoulders', 2, 1, ['guardDown']], ['elbows', 1, 1], ['wrists', 1, 1]],
  pushups: [['shoulders', 1, 1], ['elbows', 1, 1], ['wrists', 1, 1], ['hips', 1, 1],
    ['ankles', 1, 0, ['hipsSag', 'hipsPike']]],
  squats: [['shoulders', 1, 1], ['hips', 1, 1], ['knees', 1, 1], ['ankles', 1, 1]],
  lunges: [['shoulders', 1, 1], ['hips', 2, 2], ['knees', 2, 2], ['ankles', 2, 2]],
  jumpingJacks: [['shoulders', 2, 1], ['elbows', 2, 1], ['wrists', 2, 1], ['hips', 2, 2],
    ['ankles', 2, 2]],
  plank: [['shoulders', 1, 1], ['elbows', 1, 1], ['wrists', 1, 1], ['hips', 1, 1],
    ['ankles', 1, 1]],
};

/** The joint groups an exercise should show and `landmarks` do not; `seen` says what is a joint
 *  in sight, by default its confidence alone. */
export function missingIn(
  landmarks: readonly Landmark[], ex: Exercise, seen: (l: Landmark | undefined) => boolean = sure,
): JointGroup[] {
  return NEEDS[ex].filter(([g, n]) =>
    JOINT_GROUPS[g].filter((i) => seen(landmarks[i])).length < n).map(([g]) => g);
}

/** The joints of one arm and of one leg: a count that reads one joint of each reads one limb. */
const LIMB_GROUPS: ReadonlyArray<readonly JointGroup[]> =
  [['shoulders', 'elbows', 'wrists'], ['hips', 'knees', 'ankles']];

/** The joint groups the count of an exercise reads and `landmarks` do not show: on the side that
 *  shows more of the limb, or on both where both are read. */
export function uncountable(landmarks: readonly Landmark[], ex: Exercise): JointGroup[] {
  return LIMB_GROUPS.flatMap((limb) => {
    const read = NEEDS[ex].filter(([g, , counted]) => counted > 0 && limb.includes(g));
    const [left, right] = [0, 1].map((side) => read.filter(([g, , counted]) =>
      JOINT_GROUPS[g].some((j, i) => (counted === 2 || i === side) && !sure(landmarks[j]))));
    return (left.length <= right.length ? left : right).map(([g]) => g);
  });
}

export type Advice = 'nobody' | 'back' | 'closer' | 'left' | 'right' | 'ok';

/** A circle an arm sweeps around its shoulder, in display coordinates (0..1 each axis). */
export interface Reach {
  side: 'left' | 'right';
  cx: number;
  cy: number;
  /** Radius as a share of the picture's width and of its height. */
  rx: number;
  ry: number;
  /** Share of the radius that sticks out of the picture (0 = the whole circle fits). */
  overflow: number;
}

export interface Framing {
  advice: Advice;
  /** How many joints of each group are seen. */
  seen: Record<JointGroup, number>;
  /** Mean raw model visibility for each group (0..1); null when the model returned no value. */
  confidence: Record<JointGroup, number | null>;
  /** What each exercise still misses, by group; empty when the picture suffices for it. */
  missing: Record<Exercise, JointGroup[]>;
  reach: Reach[];
  lying: boolean;
  /** Shoulder width as a share of the picture's width, null with fewer than two shoulders. */
  shoulders: number | null;
}

const inside = (l: Landmark) =>
  l.x >= EDGE && l.x <= 1 - EDGE && l.y >= EDGE && l.y <= 1 - EDGE;
function sure(l: Landmark | undefined): l is Landmark {
  return !!l && Number.isFinite(l.visibility) && (l.visibility ?? 0) >= SEEN_VISIBILITY;
}
const isSeen = (l: Landmark | undefined): l is Landmark => sure(l) && inside(l);

/**
 * Judges one frame. `aspect` is the picture's width over its height (a 1280x720 camera: 16/9),
 * `mirror` whether it is shown mirrored, as a selfie preview is: directions are then the
 * person's own, so "move right" moves their picture to the right of the screen.
 */
export function assessFraming(frame: PoseFrame | null, aspect = 4 / 3, mirror = true): Framing {
  const seen = Object.fromEntries(GROUPS.map((g) => [g, 0])) as Record<JointGroup, number>;
  const img = frame?.image ?? [];
  const confidence = Object.fromEntries(GROUPS.map((g) => {
    const values = JOINT_GROUPS[g].map((i) => img[i]?.visibility)
      .filter((v): v is number => Number.isFinite(v));
    return [g, values.length ? values.reduce((a, b) => a + b, 0) / values.length : null];
  })) as Record<JointGroup, number | null>;
  for (const g of GROUPS) seen[g] = JOINT_GROUPS[g].filter((i) => isSeen(img[i])).length;
  const missing = Object.fromEntries(EXERCISES.map((ex) => [ex,
    missingIn(img, ex, isSeen)])) as Record<Exercise, JointGroup[]>;
  if (!frame || seen.shoulders === 0) {
    return { advice: 'nobody', seen, confidence, missing, reach: [], lying: false, shoulders: null };
  }

  const show = (l: Landmark) => ({ x: mirror ? 1 - l.x : l.x, y: l.y });
  // Distances in units of the picture's height, so x and y measure alike.
  const d = (a: Landmark, b: Landmark) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const [ls, rs] = [img[LM.lShoulder], img[LM.rShoulder]];
  const both = isSeen(ls) && isSeen(rs);
  const width = both ? d(ls, rs) : null;
  const hip = [img[LM.lHip], img[LM.rHip]].find(isSeen);
  const shoulder = isSeen(ls) ? ls : rs;
  const lying = !!hip && Math.atan2(Math.abs(shoulder.x - hip.x) * aspect,
    Math.abs(shoulder.y - hip.y)) * 180 / Math.PI >= LYING_TILT;

  const reach: Reach[] = [];
  for (const side of ['left', 'right'] as const) {
    const [s, e, w] = side === 'left'
      ? [img[LM.lShoulder], img[LM.lElbow], img[LM.lWrist]]
      : [img[LM.rShoulder], img[LM.rElbow], img[LM.rWrist]];
    // Lying down (a push-up) the hands stay on the floor: there is no reach to judge.
    if (lying || !isSeen(s)) continue;
    const measured = e && w ? d(s, e) + d(e, w) : 0;
    const r = Math.max(measured, (width ?? 0) * ARM_TO_SHOULDERS);
    if (r <= 0) continue;
    const c = show(s);
    const rx = r / aspect;
    // A desk may hide the lowest part of a circle: only the top and the sides must fit.
    const out = Math.max(0, rx - c.x, c.x + rx - 1) / rx;
    const top = Math.max(0, r - c.y) / r;
    reach.push({ side, cx: c.x, cy: c.y, rx, ry: r, overflow: Math.max(out, top) });
  }
  const shoulders = width === null ? null : width / aspect;
  let advice: Advice = 'ok';
  const centre = both ? show({ x: (ls.x + rs.x) / 2, y: 0, z: 0 }).x : show(shoulder).x;
  if (reach.some((r) => r.overflow > REACH_SLACK)) advice = 'back';
  else if (!lying && shoulders !== null && shoulders < MIN_SHOULDERS) advice = 'closer';
  else if (lying && (seen.ankles === 0 || seen.head === 0)) advice = 'back';
  else if (!lying && centre < 0.5 - CENTRE_BAND) advice = 'right';
  else if (!lying && centre > 0.5 + CENTRE_BAND) advice = 'left';
  return { advice, seen, confidence, missing, reach, lying, shoulders };
}
