import type { Fault } from '../analysis/coach';
import { EXERCISE_FILES } from '../content';
import { LUNGE_DOWN } from '../analysis/lunges';
import { PUSHUP_DOWN } from '../analysis/pushups';
import { SQUAT_DOWN } from '../analysis/squats';
import { TECHNIQUES, type Technique } from '../analysis/techniques';
import type { Exercise } from '../vision/types';
import type { Cue, PhaseKind } from '../workout/types';

export const EXERCISE_NAME: Record<Exercise, string> = {
  armCircles: 'Točení rukama',
  pushups: 'Kliky',
  shadowbox: 'Shadowboxing',
  squats: 'Dřepy',
  lunges: 'Výpady',
  jumpingJacks: 'Panáky',
  plank: 'Plank',
};

/** What an exercise counts, in the three Czech number forms: 1 klik, 2 kliky, 5 kliků. */
export const COUNT_WORDS: Record<Exercise, readonly [string, string, string]> = {
  pushups: ['klik', 'kliky', 'kliků'],
  armCircles: ['kruh', 'kruhy', 'kruhů'],
  shadowbox: ['úder', 'údery', 'úderů'],
  squats: ['dřep', 'dřepy', 'dřepů'],
  lunges: ['výpad', 'výpady', 'výpadů'],
  jumpingJacks: ['panák', 'panáky', 'panáků'],
  /** A plank counts the seconds it was held with the body in line. */
  plank: ['sekunda', 'sekundy', 'sekund'],
};

/** The counted word that agrees with n (Czech: 1, 2-4, everything else including 0). */
export function countWord(ex: Exercise, n: number): string {
  const [one, few, many] = COUNT_WORDS[ex];
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}

export const EXERCISE_TAG: Record<Exercise, string> = {
  armCircles: 'Mobilita',
  pushups: 'Síla',
  shadowbox: 'Box',
  squats: 'Nohy',
  lunges: 'Nohy',
  jumpingJacks: 'Kondice',
  plank: 'Střed těla',
};

/** Form corrections, short enough to read mid-set and to speak. */
export const FAULT_TEXT: Record<Fault, string> = {
  shallow: `Jdi níž — loket pod ${PUSHUP_DOWN}°`,
  hipsSag: 'Propadlá záda — zpevni střed',
  hipsPike: 'Zadek dolů — tělo v jedné linii',
  bentArms: 'Natáhni ruce',
  smallCircles: 'Větší kruhy',
  guardDown: 'Kryt nahoru — ruce k bradě',
  bentPunch: 'Dopnout úder',
  shallowSquat: `Níž do dřepu — koleno pod ${SQUAT_DOWN}°`,
  lungeShallow: `Jdi níž — přední koleno k ${LUNGE_DOWN}°`,
  kneeForward: 'Koleno nad kotník, ne před špičku',
  kneeValgus: 'Koleno ven — nepadat dovnitř',
  torsoLean: 'Trup zpříma',
  armsLow: 'Ruce až nad hlavu',
  feetNarrow: 'Nohy víc od sebe',
  plankSag: 'Boky nahoru — zpevni břicho',
  plankPike: 'Boky dolů — tělo v jedné linii',
};

export const CUE_TEXT: Record<Cue, string> = {
  countdown: 'Odpočet',
  start: 'Začátek práce',
  turn: 'Změna směru',
  rest: 'Pauza',
  ready: 'Připrav se',
  done: 'Konec',
  padHit: 'AR lapa: zásah',
  padMiss: 'AR lapa: minuto',
};

export const PHASE_TEXT: Record<PhaseKind, string> = {
  countdown: 'Připrav se',
  work: 'Práce',
  rest: 'Pauza',
  ready: 'Čeká na tebe',
};

export const DIRECTION_TEXT = { forward: 'dopředu', backward: 'dozadu' } as const;

/** Names of the recognition details: the glossary's names for techniques, plain words else. */
export const PUNCH_TEXT: Record<string, string> = {
  ...Object.fromEntries(TECHNIQUES.map((t) => [t.kind && !t.numbers ? t.kind : t.id, t.name])),
  straight: 'Přímé',
  hook: 'Háky',
  uppercut: 'Zvedáky',
  bodyStraight: 'Přímé na tělo',
  left: 'Levá',
  right: 'Pravá',
  lead: 'Přední ruka',
  rear: 'Zadní ruka',
  forward: 'Dopředu',
  backward: 'Dozadu',
  reps: 'Opakování',
  partials: 'Neúplné',
  padTargets: 'AR lapy',
  padHits: 'Zásahy lap',
  padMisses: 'Minuté lapy',
  padReactionMs: 'Reakce (ms)',
  padAccuracy: 'Přesnost (%)',
  heldS: 'Výdrž (s)',
  bestS: 'Nejdelší výdrž (s)',
};

export const SOURCE_TEXT: Record<string, string> = {
  routine: 'Sestava',
  single: 'Cvik',
  camera: 'Kamera',
  demo: 'Ukázka',
  manual: 'Ruční zápis',
};

/** Other counted words, in the three Czech number forms. */
export const UNIT_WORDS = {
  set: ['série', 'série', 'sérií'],
  round: ['kolo', 'kola', 'kol'],
  training: ['trénink', 'tréninky', 'tréninků'],
  week: ['týden', 'týdny', 'týdnů'],
  /** Genitive, after "z": "1 z 1 týdne", "2 z 5 týdnů". */
  weekOf: ['týdne', 'týdnů', 'týdnů'],
  /** Genitive, after "z": "1 z 3 tréninků", "0 z 1 tréninku". */
  trainingOf: ['tréninku', 'tréninků', 'tréninků'],
  minute: ['minuta', 'minuty', 'minut'],
  plan: ['plán', 'plány', 'plánů'],
  day: ['den', 'dny', 'dní'],
  /** Accusative: "hlídá 1 chybu, 2 chyby, 5 chyb". */
  fault: ['chybu', 'chyby', 'chyb'],
} as const satisfies Record<string, readonly [string, string, string]>;

/** "1 série", "3 kola", "5 tréninků": the number and the word that agrees with it. */
export function counted(unit: keyof typeof UNIT_WORDS, n: number): string {
  const [one, few, many] = UNIT_WORDS[unit];
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

/** "3 kliky", "12 kliků": an exercise's count with its counted word. */
export const countOf = (ex: Exercise, n: number): string => `${n} ${countWord(ex, n)}`;

export const LEVEL_TEXT = {
  beginner: 'Lehký',
  intermediate: 'Střední',
  advanced: 'Náročný',
  break: 'Krátký',
} as const;

export const CAMERA_TEXT = {
  desk: 'Kamera na stole stačí',
  room: 'Celé tělo, kamera v místnosti',
} as const;

export const BODY_TEXT = { upper: 'Horní polovina těla', full: 'Celé tělo' } as const;
export const FACING_TEXT = { front: 'čelem ke kameře', side: 'bokem ke kameře' } as const;

export const JOINT_TEXT = {
  head: 'Hlava',
  shoulders: 'Ramena',
  elbows: 'Lokty',
  wrists: 'Zápěstí',
  hips: 'Boky',
  knees: 'Kolena',
  ankles: 'Kotníky',
} as const;

/** The technique groups in Czech: the guides, the 3D gallery and the footwork chart. */
export const GROUP_TITLE: Record<Technique['group'], string> = {
  punch: 'Údery',
  combo: 'Kombinace',
  defence: 'Obrana',
  footwork: 'Práce nohou',
  pivot: 'Otočky',
  stance: 'Postoj',
};

/** The order the groups are listed in. */
export const GROUP_ORDER: readonly Technique['group'][] = [
  'punch', 'combo', 'defence', 'footwork', 'pivot', 'stance',
];

/** What the framing overlay tells the person. */
export const ADVICE_TEXT = {
  nobody: 'Nikoho nevidím: postav se před kameru',
  back: 'Ustup dál, ať jsi celý v záběru',
  closer: 'Pojď blíž, v obraze jsi moc malý',
  left: 'Posuň se doleva',
  right: 'Posuň se doprava',
  ok: 'Záběr sedí',
} as const;

/** The exercises a Rhai script counts (ADR 0012), in the order of content/exercises. */
const SCRIPTED = Object.keys(EXERCISE_FILES) as Exercise[];

/** Czech enumeration: kliky, dřepy a výpady. */
const enumerate = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} a ${xs[xs.length - 1]}`;

/**
 * Shown when the exercise scripts did not load or failed (ADR 0012); app/index.html says more.
 * It names every exercise a script counts, so a definition added under content/exercises is
 * named here with no edit.
 */
export const KERNEL_FAILED = {
  title: (([t, ...rest]) => `${t.toUpperCase()}${rest.join('')} se teď nepočítají`)(
    enumerate(SCRIPTED.map((x) => EXERCISE_NAME[x].toLowerCase()))),
  text: 'Jejich skript se nenačetl nebo selhal. Ostatní cviky běží dál. Když za to může '
    + 'připojení, zkouší se to znovu samo; jinak obnov stránku.',
  loading: `Načítám počítání ${enumerate(SCRIPTED.map((x) => COUNT_WORDS[x][2]))}…`,
} as const;
