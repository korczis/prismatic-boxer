// The live cards of the landing's carousel, derived at build time from the news list
// (src/landing/family.ts NEWS): one card per item, playing what the item declares, leading to
// where the item is in the app, named in the catalogue's words. An item added there is a card
// here with no edit; nothing in this module names an item.
import { TECHNIQUES } from '../analysis/techniques';
import type { Motion } from '../demo/synth';
import { techniqueKindOf } from '../entities/kinds/refs';
import { entityHref } from '../entities/route';
import { GUIDES } from '../guides/catalogue';
import { FIGURE_AT, FIGURE_PITCH, FIGURE_YAW } from '../ui/figure';
import { JOINT_GROUPS } from '../vision/framing';
import { PRESET_VIEWS } from '../viz3d/spec';
import { planById } from '../workout/plans';
import { LOOPS } from './card-state';
import { NEWS, type LivePreview, type News } from './family';
import type { Clip } from './live-clip';
import { APP_ROUTES } from './story';
import { stillSvg } from './tiles';

export interface LiveCard {
  id: string;
  /** Where the card leads: the item's first page of the app, else the page of what it plays. */
  href: string;
  /** Catalogue keys: the item's title, and the name of each thing its card plays. */
  title: string;
  plays: string[];
  clip: Clip;
  /** One pose of the same clip, the card before the 3D component mounts (and under reduced
   *  motion until the person plays it). */
  still: string;
}

/** The camera distance of every card: the side preset's, as the live cards of #cviky. */
const DIST = PRESET_VIEWS.side.dist;

interface Subject extends Pick<Clip, 'exercises' | 'technique'> {
  /** Its own angle of view: the guide's, or the figure's for a technique. */
  view: readonly [yaw: number, pitch: number];
  /** The pose of the still. */
  at: { motion: Motion; t: number };
  plays: string[];
  /** Its page in the app, for an item that names none. */
  page: { kind: string; id: string };
}

/** What a preview plays, checked against the registries it names. */
function subject(p: LivePreview, id: string): Subject {
  if (p.technique) {
    const t = TECHNIQUES.find((x) => x.id === p.technique);
    if (!t) throw new Error(`news ${id}: no technique ${p.technique}`);
    const { motion, from, to } = t.figure;
    return { technique: t.id, view: [FIGURE_YAW, FIGURE_PITCH],
      at: { motion, t: from + (to - from) * FIGURE_AT }, plays: [`terms.${t.id}`],
      page: { kind: techniqueKindOf(t), id: t.id } };
  }
  const plan = p.plan ? planById(p.plan) : undefined;
  if (p.plan && !plan) throw new Error(`news ${id}: no plan ${p.plan}`);
  const list = plan ? [...new Set(plan.days[0].steps.map((s) => s.exercise))]
    : p.exercise ? [p.exercise] : [];
  if (!list.length) throw new Error(`news ${id}: its live card plays nothing`);
  const exercises = list.map((exercise) => ({ exercise, motion: GUIDES[exercise].motion }));
  const [first] = exercises;
  return { exercises, view: GUIDES[first.exercise].view,
    at: { motion: first.motion, t: LOOPS[first.exercise].ms * LOOPS[first.exercise].still },
    plays: list.map((x) => `labels.exercise.${x}`),
    page: plan ? { kind: 'plan', id: plan.id } : { kind: 'exercise', id: first.exercise } };
}

/** The card of one news item, links under `base`. */
export function liveCard(base: string, x: News): LiveCard {
  const s = subject(x.live, x.id);
  const preset = x.live.camera ? PRESET_VIEWS[x.live.camera as keyof typeof PRESET_VIEWS] : null;
  const view = preset ? [preset.yaw, preset.pitch] as const : s.view;
  const hidden = (x.live.hidden ?? []).flatMap((g) => JOINT_GROUPS[g]);
  const route = x.routes?.[0];
  return {
    id: x.id,
    href: route ? `${base}app/${APP_ROUTES[route]}` : `${base}app/${entityHref(s.page)}`,
    title: `news.${x.id}.title`,
    plays: s.plays,
    clip: { ...(s.exercises ? { exercises: s.exercises } : { technique: s.technique }),
      camera: { yaw: view[0], pitch: view[1], dist: preset?.dist ?? DIST }, hidden,
      ...(x.live.colorBy ? { colorBy: x.live.colorBy } : {}) },
    still: stillSvg(s.at.motion, s.at.t, view, hidden),
  };
}

/** Every card, in the order of the news list. */
export const liveCards = (base: string, news: readonly News[] = NEWS): LiveCard[] =>
  news.map((x) => liveCard(base, x));
