// The live cards of #cviky as data, derived at build time from the app's registries: every
// exercise (EXERCISES and its guide) and every technique (TECHNIQUES). A row added there is a
// card here with no edit. The still of each card is one pose of the same motion the card plays.
import { STANCE_DEFAULT, TECHNIQUES, type Stance, type Technique } from '../analysis/techniques';
import { DRILLS, pose, type Drill, type Motion } from '../demo/synth';
import { GUIDES, pieces } from '../guides/catalogue';
import { FIGURE_AT, FIGURE_PITCH, FIGURE_YAW } from '../ui/figure';
import { BODY_TEXT, EXERCISE_NAME, FACING_TEXT, GROUP_ORDER, GROUP_TITLE } from '../ui/labels';
import { BONES, EXERCISES, LM } from '../vision/types';
import { LOOPS } from './card-state';

export type TileGroup = 'exercise' | Technique['group'];

export interface Tile {
  id: string;
  kind: 'exercise' | 'technique';
  group: TileGroup;
  name: string;
  /** A line above the name: the camera's place, or the English term. */
  kicker: string;
  text: string;
  motion: Motion;
  /** The card's own camera: degrees about the vertical and above the horizon. */
  view: readonly [yaw: number, pitch: number];
  speed: number;
  /** The stance the motion is in; null when the card is about no stance, or is one itself. */
  stance: Stance | null;
  still: string;
}

const W = 160;
const H = 120;
const PAD = 12;

/** One pose as a light SVG drawing, seen from the card's own camera, without the `hidden`
 *  landmarks (a camera at a desk does not see the legs) or a bone that ends in one. */
export function stillSvg(motion: Motion, t: number, [yaw, pitch]: Tile['view'],
  hidden: readonly number[] = []): string {
  const y = (yaw * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  const bones = BONES.filter((b) => !b.some((j) => hidden.includes(j)));
  const joints = [...new Set(bones.flat())];
  const pts = pose(motion, t, t)!.world.map((l) => [l.x * Math.cos(y) + l.z * Math.sin(y),
    l.y * Math.cos(p) - (l.z * Math.cos(y) - l.x * Math.sin(y)) * Math.sin(p)]);
  const range = (k: number) => [Math.min(...joints.map((j) => pts[j][k])),
    Math.max(...joints.map((j) => pts[j][k]))];
  const [x0, x1] = range(0);
  const [y0, y1] = range(1);
  const k = Math.min((W - 2 * PAD) / (x1 - x0), (H - 2 * PAD) / (y1 - y0));
  const at = (j: number) => [(W - k * (x1 - x0)) / 2 + k * (pts[j][0] - x0),
    (H - k * (y1 - y0)) / 2 + k * (pts[j][1] - y0)].map((v) => v.toFixed(1)).join(' ');
  const [nx, ny] = at(LM.nose).split(' ');
  return `<svg viewBox="0 0 ${W} ${H}" class="h-full w-full" aria-hidden="true" fill="none" `
    + 'stroke="#d9f63f" stroke-width="3" stroke-linecap="round">'
    + `<path d="${bones.map(([a, b]) => `M${at(a)}L${at(b)}`).join('')}"/>`
    + `<circle cx="${nx}" cy="${ny}" r="5" fill="#d9f63f"/></svg>`;
}

const plain = (text: string): string =>
  pieces(text).map((x) => ('text' in x ? x.text : x.value)).join('');

export const tiles = (): Tile[] => [
  ...EXERCISES.map((ex): Tile => {
    const g = GUIDES[ex];
    const loop = LOOPS[ex];
    return {
      id: ex, kind: 'exercise', group: 'exercise', name: EXERCISE_NAME[ex],
      kicker: `${BODY_TEXT[g.camera.body]}, ${FACING_TEXT[g.camera.facing]}`,
      text: plain(g.form[0]), motion: g.motion, view: g.view, speed: 1,
      stance: ex === 'shadowbox' ? STANCE_DEFAULT : null,
      still: stillSvg(g.motion, loop.ms * loop.still, g.view),
    };
  }),
  ...GROUP_ORDER.flatMap((group) => TECHNIQUES.filter((t) => t.group === group))
    .map((t): Tile => {
      const { motion, from, to } = t.figure;
      const view = [FIGURE_YAW, FIGURE_PITCH] as const;
      return {
        id: t.id, kind: 'technique', group: t.group, name: t.name, kicker: t.en, text: t.text,
        motion, view, speed: 0.5,
        stance: t.group === 'stance' ? null : DRILLS[motion as Drill].stance,
        still: stillSvg(motion, from + (to - from) * FIGURE_AT, view),
      };
    }),
];

/** The groups the cards are filtered by, exercises first, each with its Czech title. */
export const tileGroups = (all: readonly Tile[]): Array<{ id: TileGroup; title: string;
  count: number }> => [...new Set(all.map((t) => t.group))].map((id) => ({
  id, title: id === 'exercise' ? 'Cviky' : GROUP_TITLE[id],
  count: all.filter((t) => t.group === id).length,
}));
