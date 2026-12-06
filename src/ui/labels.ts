import type { Fault } from '../analysis/coach';
import type { Exercise } from '../vision/types';
import type { Cue, PhaseKind } from '../workout/types';

export const EXERCISE_NAME: Record<Exercise, string> = {
  armCircles: 'Točení rukama',
  pushups: 'Kliky',
  shadowbox: 'Shadowboxing',
};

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

export const PUNCH_TEXT: Record<string, string> = {
  straight: 'Přímé',
  hook: 'Háky',
  uppercut: 'Zvedáky',
  left: 'Levá',
  right: 'Pravá',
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
