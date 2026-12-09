import {
  CIRCLE_MS, COMBO_MS, JACK_MS, LUNGE_MS, PLANK_CYCLE_MS, pose, PUSHUP_MS, SQUAT_MS, travelAt,
  type Motion,
} from '../demo/synth';
import { BONES, LM, type Exercise, type PoseFrame } from '../vision/types';

/**
 * Figures of a technique, drawn from the synthetic athlete: the poses of one drill window seen
 * from a three-quarter view, so the depth of a punch shows. The app's glossary animates them
 * and scripts/readme.mjs writes the same drawing to docs/img/technique-*.svg; nothing is drawn
 * by hand.
 */
export interface FigureSpec {
  motion: Motion;
  from: number;
  to: number;
  hand: 'left' | 'right' | null;
  /** Footwork: the foot whose path is drawn (the hand's otherwise, or the nose). */
  foot?: 'left' | 'right';
  /** The angle it is looked at from; absent: FIGURE_YAW and FIGURE_PITCH. */
  view?: readonly [yaw: number, pitch: number];
}

/** View of the figures: turned about the vertical, then tilted down (degrees). */
export const FIGURE_YAW = 35;
export const FIGURE_PITCH = 10;
/** The moment a still figure shows, 0..1 of its window: most punches are out there. */
export const FIGURE_AT = 0.55;
/** Poses per figure strip. */
export const FIGURE_STEPS = 6;

/** The box a page draws a figure in: a card's width, or (filling the screen) as wide as a page of
 *  text and as tall as the screen leaves, so the controls under it stay in sight. */
export const figureSlotClass = (max: boolean): string => `mx-auto w-full flex-1 text-gray-900
  dark:text-white [&>svg]:h-full [&>svg]:w-full ${max ? 'min-h-0 max-w-3xl'
  : 'aspect-[16/15] max-w-sm'}`;

/** One cycle of an exercise's movement (ms), the window its figure shows: the synthetic
 *  athlete's own periods, so a figure that repeats has no seam. */
const CYCLE: Record<Exercise, number> = {
  pushups: PUSHUP_MS, armCircles: CIRCLE_MS, shadowbox: COMBO_MS, squats: SQUAT_MS,
  lunges: LUNGE_MS, jumpingJacks: JACK_MS, plank: PLANK_CYCLE_MS,
};
export const cycleOf = (ex: Exercise): number => CYCLE[ex];

type P2 = [number, number];

/** A punch is drawn from the hips up, so the hand is large; a head movement with its legs. */
const bonesOf = (spec: FigureSpec) =>
  (spec.hand ? BONES.filter(([a, b]) => Math.max(a, b) < LM.lKnee) : BONES);

function project(f: PoseFrame, { motion, view = [FIGURE_YAW, FIGURE_PITCH] }: FigureSpec): P2[] {
  const [y, p] = view.map((deg) => (deg * Math.PI) / 180);
  // Footwork carries the body through the room, which the hip-centred world landmarks never show.
  const go = travelAt(motion, f.t);
  return f.world.map((w) => {
    const l = { x: w.x + go.x, y: w.y, z: w.z + go.z };
    const x1 = l.x * Math.cos(y) + l.z * Math.sin(y);
    const z1 = -l.x * Math.sin(y) + l.z * Math.cos(y);
    // The image's y carries a roll's dip that the hip-centred world cannot show.
    const dip = (f.image[LM.lHip].y + f.image[LM.rHip].y) / 2 / 0.45 - 0.52 / 0.45;
    return [x1, (l.y + dip) * Math.cos(p) - z1 * Math.sin(p)];
  });
}

/** The frames of a figure, `steps` + 1 of them evenly over its window. */
export function figureFrames(spec: FigureSpec, steps = FIGURE_STEPS): PoseFrame[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = spec.from + ((spec.to - spec.from) * i) / steps;
    return pose(spec.motion, t, t)!;
  });
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** A fitter from model space to a w x h box with a margin, shared by every frame. */
function fit(all: P2[][], bones: typeof BONES, w: number, h: number, pad = 12) {
  const joints = [...new Set(bones.flat())];
  const pts = all.flatMap((ps) => joints.map((k) => ps[k]));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((w - 2 * pad) / (x1 - x0 || 1), (h - 2 * pad) / (y1 - y0 || 1));
  const ox = (w - k * (x1 - x0)) / 2;
  const oy = (h - k * (y1 - y0)) / 2;
  return (p: P2): P2 => [r1(ox + k * (p[0] - x0)), r1(oy + k * (p[1] - y0))];
}

const skeleton = (ps: P2[], bones: typeof BONES, cls: string): string => bones.map(([a, b]) =>
  `<line class="${cls}" x1="${ps[a][0]}" y1="${ps[a][1]}" x2="${ps[b][0]}" y2="${ps[b][1]}"/>`)
  .join('') + `<circle class="${cls}" cx="${ps[LM.nose][0]}" cy="${ps[LM.nose][1]}" r="7"/>`;

export interface FigureOptions {
  width?: number;
  height?: number;
  /** The pose drawn solid, 0..1 of the window. */
  at?: number;
  title?: string;
  /** Landmarks of the solid pose to ring: the joints a page is about (a share card's figure). */
  marks?: readonly number[];
}

/**
 * One figure as SVG text: the window's poses as faint ghosts, the path of the working wrist (or
 * the nose for a head movement), and the pose at `at` drawn solid. Colours come from
 * currentColor and the classes, so the page's theme applies; the same text is a docs file.
 */
export function figureSvg(spec: FigureSpec, o: FigureOptions = {}): string {
  const w = o.width ?? 320;
  const h = o.height ?? 300;
  const bones = bonesOf(spec);
  const frames = figureFrames(spec);
  const at = o.at ?? FIGURE_AT;
  const t = spec.from + (spec.to - spec.from) * at;
  const now = pose(spec.motion, t, t)!;
  const trailFrames = figureFrames(spec, 24);
  const project1 = (fr: PoseFrame) => project(fr, spec);
  const projected = [...frames, ...trailFrames, now].map(project1);
  const f = fit(projected, bones, w, h);
  const ghosts = frames.map(project1).map((ps) => skeleton(ps.map(f), bones, 'fig-ghost'))
    .join('');
  const tip = spec.foot === 'left' ? LM.lAnkle : spec.foot === 'right' ? LM.rAnkle
    : spec.hand === 'left' ? LM.lWrist : spec.hand === 'right' ? LM.rWrist : LM.nose;
  const path = trailFrames.map(project1).map((ps) => f(ps[tip]));
  const trail = `<polyline class="fig-trail" points="${path.map((p) => p.join(',')).join(' ')}"/>`;
  const solidPts = project1(now).map(f);
  const solid = skeleton(solidPts, bones, 'fig-pose');
  const marks = (o.marks ?? []).map((k) =>
    `<circle class="fig-mark" cx="${solidPts[k][0]}" cy="${solidPts[k][1]}" r="11"/>`).join('');
  const title = o.title ? `<title>${o.title.replace(/[<&]/g, '')}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" `
    + `height="${h}" role="img" data-at="${r1(at)}">${title}<style>`
    + '.fig-ghost{stroke:#9ca3af;stroke-opacity:.35;stroke-width:3;fill:none}'
    + '.fig-trail{stroke:#65a30d;stroke-width:4;fill:none;stroke-linecap:round;'
    + 'stroke-linejoin:round}'
    + '.fig-pose{stroke:currentColor;stroke-width:5;fill:none;stroke-linecap:round}'
    + (marks ? '.fig-mark{stroke:#d95926;stroke-width:4;fill:none}' : '')
    + `</style>${ghosts}${trail}${solid}${marks}</svg>`;
}
