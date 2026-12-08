import type { Stance } from '../analysis/techniques';
import {
  CIRCLE_MS, COMBO_MS, HIGH_KNEES_MS, JACK_MS, LUNGE_MS, PLANK_CYCLE_MS, pose, PUSHUP_MS, SQUAT_MS, type Motion,
} from '../demo/synth';
import { JOINT_GROUPS, NEEDS } from '../vision/framing';
import type { Exercise, Landmark } from '../vision/types';

/**
 * What the live cards of #cviky share between the build (src/landing/tiles.ts draws the still)
 * and the browser (src/landing/cards.ts plays the clip): an exercise's clip, the settings of a
 * card, and their place in the address (?card=&cs=&cv=&cd=&ct=, ?cg=, ?cp=0, ?max=karta).
 */

/** One loop of an exercise: its length (ms) and the share of it a still shows. */
export const LOOPS: Record<Exercise, { ms: number; still: number }> = {
  armCircles: { ms: CIRCLE_MS, still: 0.25 },
  pushups: { ms: PUSHUP_MS, still: 0.5 },
  shadowbox: { ms: COMBO_MS, still: 0.05 },
  squats: { ms: SQUAT_MS, still: 0.5 },
  // The legs take turns in front.
  lunges: { ms: 2 * LUNGE_MS, still: 0.25 },
  jumpingJacks: { ms: JACK_MS, still: 0.5 },
  // The left knee at the top.
  highKnees: { ms: HIGH_KNEES_MS, still: 0.25 },
  plank: { ms: PLANK_CYCLE_MS, still: 0.5 },
};
const CLIP_MS = 1000 / 30;

const floor = (world: readonly Landmark[]) => Math.max(...world.map((l) => l.y));

/**
 * One loop of an exercise as the 3D component's frames. World landmarks are centred on the hips;
 * here the lowest joint keeps its height instead, so a squat goes down and the feet stay.
 */
export function exerciseFrames(ex: Exercise, motion: Motion): Array<{ t: number;
  joints: number[][] }> {
  const ground = floor(pose(motion, 0, 0)!.world);
  return Array.from({ length: Math.round(LOOPS[ex].ms / CLIP_MS) + 1 }, (_, i) => {
    const t = i * CLIP_MS;
    const { world } = pose(motion, t, t)!;
    const up = ground - floor(world);
    return { t, joints: world.map((l) => [l.x, l.y + up, l.z, l.visibility ?? 0]) };
  });
}

/** The joints lit on an exercise: those its analyser needs to see (src/vision/framing.ts). */
export const litJoints = (ex: Exercise): number[] => NEEDS[ex].flatMap(([g]) => JOINT_GROUPS[g]);

export const CARD_SPEEDS = [0.25, 0.5, 1, 2] as const;
/** `own` is the card's own angle, from the exercise's guide or the technique figures. */
export const CARD_VIEWS = { own: 'Výchozí', front: 'Zepředu', side: 'Z boku', top: 'Shora' };
export type CardView = keyof typeof CARD_VIEWS;
/** The flank of the athlete the camera stands at. */
export type CardSide = 'left' | 'right';

export interface CardSettings {
  speed: number;
  view: CardView;
  side: CardSide;
  /** null: the movement has no stance to choose. */
  stance: Stance | null;
}

export interface CardsState {
  card: string | null;
  group: string | null;
  paused: boolean;
  maximised: boolean;
  /** What the address changes on the open card. */
  settings: Partial<CardSettings>;
}

const KEYS = ['card', 'cg', 'cp', 'cs', 'cv', 'cd', 'ct'] as const;

/** Whether an address asks for something of the section, so it is set up at once. */
export function wantsCards(search: string): boolean {
  const q = new URLSearchParams(search);
  return KEYS.some((k) => q.has(k)) || q.get('max') === 'karta';
}

export function readCards(search: string): CardsState {
  const q = new URLSearchParams(search);
  const settings: Partial<CardSettings> = {};
  const speed = Number(q.get('cs'));
  if ((CARD_SPEEDS as readonly number[]).includes(speed)) settings.speed = speed;
  const view = q.get('cv');
  if (view && Object.hasOwn(CARD_VIEWS, view)) settings.view = view as CardView;
  if (q.get('cd') === 'right') settings.side = 'right';
  const stance = q.get('ct');
  if (stance === 'orthodox' || stance === 'southpaw') settings.stance = stance;
  return { card: q.get('card'), group: q.get('cg'), paused: q.get('cp') === '0',
    maximised: q.get('max') === 'karta', settings };
}

/** The query with the section's state; every other parameter is kept, defaults are left out. */
export function writeCards(search: string, s: CardsState, base: CardSettings | null): string {
  const q = new URLSearchParams(search);
  for (const k of KEYS) q.delete(k);
  if (q.get('max') === 'karta') q.delete('max');
  if (s.group) q.set('cg', s.group);
  if (s.paused) q.set('cp', '0');
  if (s.card && base) {
    q.set('card', s.card);
    const now = { ...base, ...s.settings };
    if (now.speed !== base.speed) q.set('cs', String(now.speed));
    if (now.view !== base.view) q.set('cv', now.view);
    if (now.side !== base.side) q.set('cd', now.side);
    if (now.stance && now.stance !== base.stance) q.set('ct', now.stance);
    if (s.maximised) q.set('max', 'karta');
  }
  const query = q.toString();
  return query ? `?${query}` : '';
}

/** Whether the view has two flanks to choose from: from the front and the top it has not. */
export const hasSides = (view: CardView): boolean => view === 'own' || view === 'side';

/** The exercise the threshold gauge shows (?gauge=). */
export const readGauge = (search: string): string | null =>
  new URLSearchParams(search).get('gauge');

export function writeGauge(search: string, ex: Exercise): string {
  const q = new URLSearchParams(search);
  q.set('gauge', ex);
  return `?${q.toString()}`;
}
