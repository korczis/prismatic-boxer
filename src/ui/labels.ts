import type { Fault } from '../analysis/coach';
import { TECHNIQUES } from '../analysis/techniques';
import type { Exercise } from '../vision/types';
import type { Cue, PhaseKind } from '../workout/types';

export const EXERCISE_NAME: Record<Exercise, string> = {
  armCircles: 'Točení rukama',
  pushups: 'Kliky',
  shadowbox: 'Shadowboxing',
};

/** What an exercise counts, in the three Czech number forms: 1 klik, 2 kliky, 5 kliků. */
export const COUNT_WORDS: Record<Exercise, readonly [string, string, string]> = {
  pushups: ['klik', 'kliky', 'kliků'],
  armCircles: ['kruh', 'kruhy', 'kruhů'],
  shadowbox: ['úder', 'údery', 'úderů'],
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
};

/** Form corrections, short enough to read mid-set and to speak. */
export const FAULT_TEXT: Record<Fault, string> = {
  shallow: 'Jdi níž — loket pod 90°',
  hipsSag: 'Propadlá záda — zpevni střed',
  hipsPike: 'Zadek dolů — tělo v jedné linii',
  bentArms: 'Natáhni ruce',
  smallCircles: 'Větší kruhy',
  guardDown: 'Kryt nahoru — ruce k bradě',
  bentPunch: 'Dopnout úder',
};

export const CUE_TEXT: Record<Cue, string> = {
  countdown: 'Odpočet',
  start: 'Začátek práce',
  turn: 'Změna směru',
  rest: 'Pauza',
  ready: 'Připrav se',
  done: 'Konec',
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
  left: 'Levá',
  right: 'Pravá',
  lead: 'Přední ruka',
  rear: 'Zadní ruka',
  forward: 'Dopředu',
  backward: 'Dozadu',
  reps: 'Opakování',
  partials: 'Neúplné',
};

export const SOURCE_TEXT: Record<string, string> = {
  routine: 'Sestava',
  single: 'Cvik',
  camera: 'Kamera',
  demo: 'Ukázka',
  manual: 'Ruční zápis',
};
