import type { Fault } from '../analysis/coach';
import { EXERCISE_FILES } from '../content';
import { LUNGE_DOWN } from '../analysis/lunges';
import { PUSHUP_DOWN } from '../analysis/pushups';
import { SQUAT_DOWN } from '../analysis/squats';
import { TECHNIQUES, type Technique } from '../analysis/techniques';
import type { Exercise } from '../vision/types';
import type { Cue, PhaseKind } from '../workout/types';
import { intlTag } from '../i18n/locale';
import { t, translate } from '../i18n/t';

// Every word here is the catalogue's (content/i18n/labels.json, ADR 0014), in the page's
// language; the tables keep their shapes, so the views read them as before.

/** One message per key of `keys`, under `prefix`: `{ pushups: t('labels.exercise.pushups') }`. */
function table<K extends string>(prefix: string, keys: readonly K[]): Record<K, string> {
  return Object.fromEntries(keys.map((k) => [k, translate(`${prefix}.${k}`)])) as Record<K, string>;
}

const EXERCISES = ['armCircles', 'pushups', 'shadowbox', 'squats', 'lunges', 'jumpingJacks',
  'plank'] as const satisfies readonly Exercise[];

export const EXERCISE_NAME: Record<Exercise, string> = table('labels.exercise', EXERCISES);

/** The counted word of an exercise for `n`, by the plural rules (1 klik, 2 kliky, 5 kliků). */
const countMessage = (ex: Exercise, n: number) =>
  t(`labels.count.${ex}` as 'labels.count.pushups', { n });

/** What an exercise counts in three forms, for 1, for 2 to 4 and for 5 or more (Czech: 1 klik,
 *  2 kliky, 5 kliků; English: push-up, push-ups, push-ups). */
export const COUNT_WORDS: Record<Exercise, readonly [string, string, string]> =
  Object.fromEntries(EXERCISES.map((ex) => [ex, [1, 2, 5].map((n) => countMessage(ex, n))])) as
    unknown as Record<Exercise, readonly [string, string, string]>;

/** The counted word that agrees with n, by the language's plural rules. */
export function countWord(ex: Exercise, n: number): string {
  return countMessage(ex, n);
}

export const EXERCISE_TAG: Record<Exercise, string> = table('labels.tag', EXERCISES);

/** Form corrections, short enough to read mid-set and to speak. */
export const FAULT_TEXT: Record<Fault, string> = {
  ...table('labels.fault', ['hipsSag', 'hipsPike', 'bentArms', 'smallCircles', 'guardDown',
    'bentPunch', 'kneeForward', 'kneeValgus', 'torsoLean', 'armsLow', 'feetNarrow', 'plankSag',
    'plankPike'] as const),
  shallow: t('labels.fault.shallow', { deg: PUSHUP_DOWN }),
  shallowSquat: t('labels.fault.shallowSquat', { deg: SQUAT_DOWN }),
  lungeShallow: t('labels.fault.lungeShallow', { deg: LUNGE_DOWN }),
};

export const CUE_TEXT: Record<Cue, string> = table('labels.cue', ['countdown', 'start', 'turn',
  'rest', 'ready', 'done', 'padHit', 'padMiss'] as const);

export const PHASE_TEXT: Record<PhaseKind, string> = table('labels.phase', ['countdown', 'work',
  'rest', 'ready'] as const);

export const DIRECTION_TEXT = table('labels.direction', ['forward', 'backward'] as const);

/** Names of the recognition details: the glossary's names for techniques, plain words else. */
export const PUNCH_TEXT: Record<string, string> = {
  ...Object.fromEntries(TECHNIQUES.map((t) => [t.kind && !t.numbers ? t.kind : t.id, t.name])),
  ...table('labels.detail', ['straight', 'hook', 'uppercut', 'bodyStraight', 'left', 'right',
    'lead', 'rear', 'forward', 'backward', 'reps', 'partials', 'padTargets', 'padHits',
    'padMisses', 'padReactionMs', 'padAccuracy', 'heldS', 'bestS'] as const),
};

export const SOURCE_TEXT: Record<string, string> = table('labels.source', ['routine', 'single',
  'camera', 'demo', 'manual'] as const);

const UNITS = ['set', 'round', 'training', 'week', 'weekOf', 'trainingOf', 'minute', 'plan',
  'day', 'fault'] as const;
type Unit = (typeof UNITS)[number];

/** "1 série", "3 kola", "5 tréninků": the number and the word that agrees with it. */
export function counted(unit: Unit, n: number): string {
  return t(`labels.unit.${unit}` as 'labels.unit.set', { n });
}

/** Other counted words in three forms, for 1, for 2 to 4 and for 5 or more; `weekOf` and
 *  `trainingOf` follow "z" / "of", `fault` is the Czech accusative ("hlídá 1 chybu"). */
export const UNIT_WORDS = Object.fromEntries(UNITS.map((u) => [u,
  [1, 2, 5].map((n) => counted(u, n).replace(/^\S+\s/, ''))])) as
  unknown as Record<Unit, readonly [string, string, string]>;

/** "3 kliky", "12 kliků": an exercise's count with its counted word. */
export const countOf = (ex: Exercise, n: number): string => `${n} ${countWord(ex, n)}`;

export const LEVEL_TEXT = table('labels.level', ['beginner', 'intermediate', 'advanced',
  'break'] as const);

export const CAMERA_TEXT = table('labels.camera', ['desk', 'room'] as const);

export const BODY_TEXT = table('labels.body', ['upper', 'full'] as const);
export const FACING_TEXT = table('labels.facing', ['front', 'side'] as const);

export const JOINT_TEXT = table('labels.joint', ['head', 'shoulders', 'elbows', 'wrists', 'hips',
  'knees', 'ankles'] as const);

/** The technique groups: the guides, the 3D gallery and the footwork chart. */
export const GROUP_TITLE: Record<Technique['group'], string> = table('labels.group', ['punch',
  'combo', 'defence', 'footwork', 'pivot', 'stance'] as const);

/** The order the groups are listed in. */
export const GROUP_ORDER: readonly Technique['group'][] = [
  'punch', 'combo', 'defence', 'footwork', 'pivot', 'stance',
];

/** What the framing overlay tells the person. */
export const ADVICE_TEXT = table('labels.advice', ['nobody', 'back', 'closer', 'left', 'right',
  'ok'] as const);

/** The exercises a Rhai script counts (ADR 0012), in the order of content/exercises. */
const SCRIPTED = Object.keys(EXERCISE_FILES) as Exercise[];

/** A list in the page's language: "kliky, dřepy a výpady", "push-ups, squats and lunges". */
export const enumerate = (xs: readonly string[]): string =>
  new Intl.ListFormat(intlTag(), { type: 'conjunction' }).format(xs);

/** The first letter capitalised. */
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Shown when the exercise scripts did not load or failed (ADR 0012); app/index.html says more.
 * It names every exercise a script counts, so a definition added under content/exercises is
 * named here with no edit.
 */
export const KERNEL_FAILED = {
  title: capital(t('labels.kernel.title', {
    list: enumerate(SCRIPTED.map((x) => EXERCISE_NAME[x].toLowerCase())),
  })),
  text: t('labels.kernel.text'),
  loading: t('labels.kernel.loading', {
    list: enumerate(SCRIPTED.map((x) => COUNT_WORDS[x][2])),
  }),
} as const;
