import { EXERCISE_FILES } from '../content';
import type { LocalizedText } from '../i18n/generated';
import { MESSAGES } from '../i18n/t';
import { EXERCISES } from '../vision/types';
import label from '../../content/postpartum/label.json' with { type: 'json' };
import data from '../../content/postpartum/programme.json' with { type: 'json' };

/**
 * The Po porodu programme (plan I051): a definition, every text a LocalizedText (ADR 0014). Its
 * moves, days, safety text and sources live in content/postpartum/programme.json, its name and one
 * sentence in content/postpartum/label.json (which the app's route table reads without the rest),
 * and the page's chrome (ui, player, status, landing) in the catalogue's postpartum namespace,
 * read back here as LocalizedText so the page reads one shape. So this
 * module only types it, checks it and works out what follows from it. A guided move (breathing,
 * the pelvic floor, mobility, kalanetika) is timed and never recognised. An exercise is counted
 * exactly when BoxER recognises it: one of the analysers' exercises, or one whose script exists
 * under content/exercises/ (ADR 0012). A script landing there turns a coming exercise on with no
 * other edit.
 */

export type { LocalizedText } from '../i18n/generated';
export { localized } from '../i18n/t';

type Texts<K extends string> = Record<K, LocalizedText>;

export interface Move {
  kind: 'guided' | 'exercise';
  /** A key of `styles`: dech, mobilita, kalanetika, joga, pilates, sila. */
  style: string;
  name: LocalizedText;
  steps: LocalizedText[];
  /** Why it is only timed, or what to watch, when there is something to say. */
  note?: LocalizedText;
  /** The exercise of the app's guides (#/navody?ex=) that explains it in full. */
  guide?: string;
}

export interface Block {
  move: string;
  seconds: number;
}

export interface Day {
  id: string;
  title: LocalizedText;
  focus: LocalizedText;
  blocks: Block[];
}

export interface Programme {
  title: LocalizedText;
  lead: LocalizedText;
  safety: Texts<'title' | 'text' | 'confirm' | 'button' | 'stored' | 'confirmed' | 'withdraw'>;
  honesty: Texts<'title' | 'timed' | 'counted' | 'coming' | 'results'>;
  leftOut: { title: LocalizedText; moves: LocalizedText[]; why: LocalizedText };
  sources: Array<{ id: string; label: LocalizedText; url: string }>;
  rules: Array<{ text: LocalizedText; source?: string }>;
  styles: Record<string, LocalizedText>;
  status: Texts<Status>;
  ui: Texts<'days' | 'day' | 'allDays' | 'rules' | 'source' | 'newTab' | 'guides'
    | 'appearance'>;
  player: Texts<'start' | 'pause' | 'resume' | 'next' | 'stop' | 'done' | 'left' | 'camera'
    | 'guide' | 'locked' | 'notSaved'>;
  moves: Record<string, Move>;
  days: Day[];
  explain: {
    intro: LocalizedText;
    howTo: LocalizedText[];
    elements: Array<{ term: LocalizedText; meaning: LocalizedText }>;
    method: LocalizedText;
    limits: LocalizedText[];
    mistakes: Array<{ mistake: LocalizedText; fix: LocalizedText }>;
    example: { text: LocalizedText; label: LocalizedText };
  };
  landing: Texts<'kicker' | 'title' | 'body' | 'open'>;
}

/** What the app does with a move: times it (guided), counts it, or shows it as coming. */
export type Status = 'timed' | 'counted' | 'coming';

/** The exercises BoxER recognises: the analysers' and those with a script in content/. */
export const recognised = (files: Readonly<Record<string, unknown>> = EXERCISE_FILES):
  Set<string> => new Set([...EXERCISES, ...Object.keys(files)]);

/** A move's status, derived: never typed in the data. */
export function statusOf(move: Move, id: string, known = recognised()): Status {
  if (move.kind === 'guided') return 'timed';
  return known.has(id) ? 'counted' : 'coming';
}

/** The moves left out on purpose (crunches, sit-ups): no move of the programme may be one. */
export const FORBIDDEN = /sklapovač|zkracovač|crunch|sit-?up|leh[- ]sed/i;

/** Every text of the data, wherever it sits, with its path: the walk the checks share. */
export function textsOf(x: unknown, path = ''): Array<[string, unknown]> {
  if (Array.isArray(x)) return x.flatMap((v, i) => textsOf(v, `${path}[${i}]`));
  if (x && typeof x === 'object') {
    if ('cs' in x || 'en' in x) return [[path, x]];
    return Object.entries(x).flatMap(([k, v]) => textsOf(v, path ? `${path}.${k}` : k));
  }
  return [];
}

const filled = (x: unknown) => typeof x === 'string' && x.trim().length > 0;

/** Every reason the data is not a sound programme; empty when it is. */
export function programmeErrors(p: Programme): string[] {
  const out: string[] = [];
  // Every text is a pair, both halves written (LocalizedText); a bare string is refused below.
  for (const [where, t] of textsOf(p)) {
    const pair = t as Partial<LocalizedText>;
    if (!filled(pair.cs) || !filled(pair.en)) out.push(`${where}: not a {cs, en} pair`);
  }
  for (const [k, v] of Object.entries({ ...p.safety, ...p.honesty, ...p.landing, ...p.player,
    ...p.status, ...p.ui })) {
    if (typeof v === 'string') out.push(`${k}: a bare string, not a {cs, en} pair`);
  }
  const left = p.leftOut.moves.map((m) => `${m.cs} ${m.en}`).join(' ');
  if (!/sklapovač/i.test(left) || !/zkracovač/i.test(left)) {
    out.push('leftOut must name crunches and sit-ups');
  }
  const sources = new Set(p.sources.map((s) => s.id));
  for (const s of p.sources) if (!/^https:\/\//.test(s.url)) out.push(`source ${s.id}: not https`);
  for (const r of p.rules) {
    if (r.source && !sources.has(r.source)) out.push(`rule "${r.text.cs}": no source ${r.source}`);
  }
  for (const [id, m] of Object.entries(p.moves)) {
    if (m.kind !== 'guided' && m.kind !== 'exercise') out.push(`move ${id}: kind ${m.kind}`);
    if (!(m.style in p.styles)) out.push(`move ${id}: no style ${m.style}`);
    if (!m.steps.length) out.push(`move ${id}: no steps`);
    if (FORBIDDEN.test(`${id} ${m.name.cs} ${m.name.en}`)) {
      out.push(`move ${id}: left out on purpose`);
    }
    if (m.guide && !(EXERCISES as readonly string[]).includes(m.guide)) {
      out.push(`move ${id}: no guide ${m.guide}`);
    }
  }
  const days = new Set<string>();
  for (const d of p.days) {
    if (days.has(d.id)) out.push(`day ${d.id}: twice`);
    days.add(d.id);
    if (!d.blocks.length) out.push(`day ${d.id}: no blocks`);
    for (const b of d.blocks) {
      if (!(b.move in p.moves)) out.push(`day ${d.id}: no move ${b.move}`);
      if (!Number.isInteger(b.seconds) || b.seconds <= 0 || b.seconds > 900) {
        out.push(`day ${d.id}: ${b.move} lasts ${b.seconds} s`);
      }
    }
  }
  if (!p.days.length) out.push('no days');
  return out;
}

/** A section of the page's chrome from the catalogue (`postpartum.<section>.<key>`), as
 *  LocalizedText by key. */
export function chrome(section: string): Record<string, LocalizedText> {
  const at = `postpartum.${section}.`;
  return Object.fromEntries([...MESSAGES].filter(([k]) => k.startsWith(at))
    .map(([k, e]) => [k.slice(at.length), { cs: e.cs, en: e.en }]));
}

export const PROGRAMME = {
  ...label, ...data,
  ui: chrome('ui'), player: chrome('player'), status: chrome('status'), landing: chrome('landing'),
} as unknown as Programme;

/** A day's length in seconds. */
export const dayLength = (d: Day): number => d.blocks.reduce((n, b) => n + b.seconds, 0);

/** The moves of the programme, in the order the days first use them, with their status. */
export function movesInUse(p: Programme = PROGRAMME, known = recognised()):
  Array<{ id: string; move: Move; status: Status }> {
  const ids = [...new Set(p.days.flatMap((d) => d.blocks.map((b) => b.move)))];
  return ids.map((id) => ({ id, move: p.moves[id], status: statusOf(p.moves[id], id, known) }));
}

/** Where the confirmation that a doctor or physiotherapist cleared the person is kept: this
 *  device only, no date, nothing else. */
export const POSTPARTUM_KEY = 'boxer.postpartum.v1';

export const isCleared = (s: Pick<Storage, 'getItem'> = localStorage): boolean =>
  s.getItem(POSTPARTUM_KEY) === 'cleared';

export function setCleared(on: boolean, s: Pick<Storage, 'setItem' | 'removeItem'> = localStorage) {
  if (on) s.setItem(POSTPARTUM_KEY, 'cleared');
  else s.removeItem(POSTPARTUM_KEY);
}

/** The app's address of the programme, and the landing's: the same page in the pink theme. */
export const POSTPARTUM_PATH = '/po-porodu';
export const POSTPARTUM_THEME = 'ruzova';
export const postpartumHref = (appBase: string): string =>
  `${appBase}?theme=${POSTPARTUM_THEME}#${POSTPARTUM_PATH}`;
