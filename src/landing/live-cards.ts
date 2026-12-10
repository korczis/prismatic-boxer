// The live cards of the landing's carousel, derived at build time from the news
// (src/landing/news.ts): one card per entry whose feature record says what it plays (its
// `Plays` line), in news order, playing that, leading to the feature's place in the app (its
// `Opens` line) and to its entry of the news, named in the catalogue's words. A record that
// gains a Plays line and a feat change is a card here with no edit; nothing in this module names
// a feature.
import { TECHNIQUES } from '../analysis/techniques';
import type { Motion } from '../demo/synth';
import { GUIDES } from '../guides/catalogue';
import { MESSAGES } from '../i18n/t';
import { FIGURE_AT, FIGURE_PITCH, FIGURE_YAW } from '../ui/figure';
import { JOINT_GROUPS, type JointGroup } from '../vision/framing';
import { PRESET_VIEWS } from '../viz3d/spec';
import { planById } from '../workout/plans';
import { LOOPS } from './card-state';
import type { Clip } from './live-clip';
import { news, newsAnchor, playing, type LivePreview, type NewsEntry } from './news';
import { stillSvg } from './tiles';

/** What a card is made from: a news entry and what it plays. */
export type CardEntry = Pick<NewsEntry, 'id' | 'opens' | 'version'> & { plays: LivePreview };

export interface LiveCard {
  id: string;
  /** Where the card leads: the feature's place, under `base`. */
  href: string;
  /** The feature's entry in the landing's news (`#novinka-<id>`), and its release. */
  news: string;
  version: string;
  /** Catalogue keys: the feature's title, and the name of each thing its card plays. */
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
}

/** What a preview plays, checked against the registries it names. */
function subject(p: LivePreview, id: string): Subject {
  if (p.technique) {
    const t = TECHNIQUES.find((x) => x.id === p.technique);
    if (!t) throw new Error(`news ${id}: no technique ${p.technique}`);
    if (!MESSAGES.has(`terms.${t.id}`)) throw new Error(`news ${id}: ${t.id} has no terms name`);
    const { motion, from, to } = t.figure;
    return { technique: t.id, view: [FIGURE_YAW, FIGURE_PITCH],
      at: { motion, t: from + (to - from) * FIGURE_AT }, plays: [`terms.${t.id}`] };
  }
  const plan = p.plan ? planById(p.plan) : undefined;
  if (p.plan && !plan) throw new Error(`news ${id}: no plan ${p.plan}`);
  const list = plan ? [...new Set(plan.days[0].steps.map((s) => s.exercise))]
    : p.exercise ? [p.exercise] : [];
  if (!list.length) throw new Error(`news ${id}: its live card plays nothing`);
  const unknown = list.find((x) => !GUIDES[x]);
  if (unknown) throw new Error(`news ${id}: no exercise ${unknown}`);
  const exercises = list.map((exercise) => ({ exercise, motion: GUIDES[exercise].motion }));
  const [first] = exercises;
  return { exercises, view: GUIDES[first.exercise].view,
    at: { motion: first.motion, t: LOOPS[first.exercise].ms * LOOPS[first.exercise].still },
    plays: list.map((x) => `labels.exercise.${x}`) };
}

/** The camera preset a preview names, checked. */
function presetOf(p: LivePreview, id: string) {
  if (!p.camera) return null;
  const preset = PRESET_VIEWS[p.camera as keyof typeof PRESET_VIEWS];
  if (!preset) throw new Error(`news ${id}: no camera ${p.camera}`);
  return preset;
}

/** The joints a preview hides, every group checked. */
function hiddenOf(p: LivePreview, id: string): number[] {
  return (p.hidden ?? []).flatMap((g: JointGroup) => {
    if (!JOINT_GROUPS[g]) throw new Error(`news ${id}: no joint group ${g}`);
    return JOINT_GROUPS[g];
  });
}

/** The card of one news entry, links under `base`. */
export function liveCard(base: string, x: CardEntry): LiveCard {
  const s = subject(x.plays, x.id);
  const preset = presetOf(x.plays, x.id);
  const view = preset ? [preset.yaw, preset.pitch] as const : s.view;
  const hidden = hiddenOf(x.plays, x.id);
  return {
    id: x.id,
    href: `${base}${x.opens}`,
    news: `#${newsAnchor(x.id)}`,
    version: x.version,
    title: `showcase.feature.${x.id}.title`,
    plays: s.plays,
    clip: { ...(s.exercises ? { exercises: s.exercises } : { technique: s.technique }),
      camera: { yaw: view[0], pitch: view[1], dist: preset?.dist ?? DIST }, hidden,
      ...(x.plays.colorBy ? { colorBy: x.plays.colorBy } : {}) },
    still: stillSvg(s.at.motion, s.at.t, view, hidden),
  };
}

/** Every card: one per news entry that plays something, in news order. */
export const liveCards = (base: string, entries: readonly NewsEntry[] = news()): LiveCard[] =>
  playing(entries).map((x) => liveCard(base, x));
