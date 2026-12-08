import type { PunchKind } from './techniques';

/**
 * Grading ("hodnost"): a technique score of every punch from form the landmarks can measure, a
 * school grade of a session from the mean score of its punches, and a rank from the journal's
 * history. The score is how well the app reads the form, never a judge's verdict.
 */

/** Elbow angle (degrees) at full reach of a straight punch: none below MIN, full from FULL. */
export const EXTENSION_MIN = 120;
export const EXTENSION_FULL = 165;
/** A bent-arm punch (hook, uppercut, body shot) is best with the elbow in this range (degrees). */
export const BENT_BEST_MIN = 70;
export const BENT_BEST_MAX = 115;
/** How far (degrees) outside that range the bent-arm score falls to zero. */
export const BENT_TOLERANCE = 40;
/** Time (ms) from the punch to the fist back in guard: full score until FAST, none after SLOW. */
export const RETURN_FAST = 250;
export const RETURN_SLOW = 800;
/** Turn of the shoulder line (degrees) into the punch: none below MIN, full from FULL. */
export const ROTATION_MIN = 5;
export const ROTATION_FULL = 25;
/** Peak wrist speed (m/s) of the punch: none below SLOW, full from FAST. */
export const SPEED_SLOW = 1.5;
export const SPEED_FAST = 4;

export type ScorePart = 'extension' | 'retraction' | 'rotation' | 'cover' | 'speed';

/** The parts of a technique score: what each measures and how much of the 100 it is worth. */
export const SCORE_PARTS: ReadonlyArray<{
  id: ScorePart;
  name: string;
  weight: number;
  text: string;
  constants: readonly string[];
  experimental?: string;
}> = [
  {
    id: 'extension',
    name: 'Propnutí',
    weight: 0.25,
    text: 'Přímé údery a overhand: jak se loket otevře na plném dosahu. Háky a zvedáky: jak '
      + 'blízko je úhel lokte rozmezí, ve kterém úder nese váhu.',
    constants: ['EXTENSION_MIN', 'EXTENSION_FULL', 'BENT_BEST_MIN', 'BENT_BEST_MAX',
      'BENT_TOLERANCE'],
  },
  {
    id: 'retraction',
    name: 'Návrat do gardy',
    weight: 0.2,
    text: 'Za jak dlouho po úderu je pěst zpátky u brady.',
    constants: ['RETURN_FAST', 'RETURN_SLOW'],
  },
  {
    id: 'rotation',
    name: 'Rotace ramen',
    weight: 0.2,
    text: 'O kolik se linie ramen otočí do úderu: síla jde z nohou a trupu, ne z paže.',
    constants: ['ROTATION_MIN', 'ROTATION_FULL'],
    experimental: 'Otočení ramen se čte z jejich hloubky, nejslabší osy modelu pózy.',
  },
  {
    id: 'cover',
    name: 'Kryt druhé ruky',
    weight: 0.2,
    text: 'Podíl času úderu, kdy druhá ruka zůstala u brady.',
    constants: ['GUARD_REACH'],
  },
  {
    id: 'speed',
    name: 'Rychlost',
    weight: 0.15,
    text: 'Nejvyšší rychlost zápěstí během úderu.',
    constants: ['SPEED_SLOW', 'SPEED_FAST'],
    experimental: 'Model pózy vyhlazuje rychlé pohyby, takže skutečná rychlost pěsti je vyšší.',
  },
];

/** What was measured of one punch. */
export interface PunchMeasure {
  kind: PunchKind;
  /** Elbow angle at full reach (straight, overhand) or at the moment of the punch (degrees). */
  elbow: number;
  /** Time back to guard (ms), null when the fist did not come back within RETURN_SLOW. */
  returnMs: number | null;
  /** Largest turn of the shoulder line during the punch (degrees). */
  rotation: number;
  /** Share of the punch with the other hand up, 0..1. */
  cover: number;
  /** Peak wrist speed (m/s). */
  speed: number;
}

export interface PunchScore {
  score: number;
  parts: Record<ScorePart, number>;
}

/** 0 at lo, 1 at hi, linear between and clamped. */
export const ramp = (x: number, lo: number, hi: number): number =>
  Math.min(1, Math.max(0, (x - lo) / (hi - lo)));

const STRAIGHT_ARMED: readonly PunchKind[] = ['straight', 'overhand', 'bodyStraight'];

/** The technique score of one punch, 0..100, and each part 0..1. */
export function scorePunch(m: PunchMeasure): PunchScore {
  const off = Math.max(0, BENT_BEST_MIN - m.elbow, m.elbow - BENT_BEST_MAX);
  const parts: Record<ScorePart, number> = {
    extension: STRAIGHT_ARMED.includes(m.kind)
      ? ramp(m.elbow, EXTENSION_MIN, EXTENSION_FULL)
      : 1 - ramp(off, 0, BENT_TOLERANCE),
    retraction: m.returnMs === null ? 0 : 1 - ramp(m.returnMs, RETURN_FAST, RETURN_SLOW),
    rotation: ramp(m.rotation, ROTATION_MIN, ROTATION_FULL),
    cover: Math.min(1, Math.max(0, m.cover)),
    speed: ramp(m.speed, SPEED_SLOW, SPEED_FAST),
  };
  const sum = SCORE_PARTS.reduce((s, p) => s + p.weight * parts[p.id], 0);
  return { score: Math.round(100 * sum), parts };
}

/** School grades of a session (the Czech scale, 1 best), by the mean technique score. */
export const GRADES: ReadonlyArray<{ grade: number; name: string; min: number }> = [
  { grade: 1, name: 'výborně', min: 85 },
  { grade: 2, name: 'chvalitebně', min: 70 },
  { grade: 3, name: 'dobře', min: 55 },
  { grade: 4, name: 'dostatečně', min: 40 },
  { grade: 5, name: 'nedostatečně', min: 0 },
];

export const gradeOf = (score: number): (typeof GRADES)[number] =>
  GRADES.find((g) => score >= g.min) ?? GRADES[GRADES.length - 1];

/** The mean technique score of a block's detail (formPoints / graded), or null. */
export function sessionScore(detail: Record<string, number> | undefined): number | null {
  const n = detail?.graded ?? 0;
  return n > 0 ? Math.round((detail!.formPoints ?? 0) / n) : null;
}

/** How many of the latest graded sessions the rank's form is the mean of. */
export const RANK_RECENT = 5;

/**
 * Ranks, lowest first: each needs both a volume of graded punches over the whole journal and a
 * mean technique score over the latest RANK_RECENT graded sessions.
 */
export const RANKS: ReadonlyArray<{ id: string; name: string; punches: number; form: number;
  text: string }> = [
  { id: 'novacek', name: 'Nováček', punches: 1, form: 0,
    text: 'Každý začíná tady: stačí první hodnocený úder.' },
  { id: 'ucen', name: 'Učeň', punches: 200, form: 50,
    text: 'Pár set úderů a technika, která drží aspoň na polovinu bodů.' },
  { id: 'amater', name: 'Amatér', punches: 1000, form: 60,
    text: 'Tisíc úderů a forma, která se drží i na konci kola.' },
  { id: 'borec', name: 'Borec', punches: 3000, form: 70,
    text: 'Tři tisíce úderů, rotace i návrat do gardy jako zvyk.' },
  { id: 'mistr', name: 'Mistr techniky', punches: 8000, form: 80,
    text: 'Osm tisíc úderů s formou, která se dá ukazovat.' },
];

export interface RankState {
  /** Null until a punch was graded: no rank without a measurement. */
  rank: (typeof RANKS)[number] | null;
  next: (typeof RANKS)[number] | null;
  /** Graded punches over the whole history. */
  punches: number;
  /** Mean technique score of the latest RANK_RECENT graded sessions, null with none. */
  form: number | null;
  /** What the next rank still needs. */
  missing: { punches: number; form: number } | null;
}

/** The rank of a history of graded sessions, oldest first. */
export function rankOf(history: ReadonlyArray<{ graded: number; formPoints: number }>): RankState {
  const graded = history.filter((h) => h.graded > 0);
  const punches = graded.reduce((s, h) => s + h.graded, 0);
  const recent = graded.slice(-RANK_RECENT);
  const n = recent.reduce((s, h) => s + h.graded, 0);
  const form = n > 0 ? Math.round(recent.reduce((s, h) => s + h.formPoints, 0) / n) : null;
  const holds = (r: (typeof RANKS)[number]) => punches >= r.punches && (form ?? 0) >= r.form;
  let i = 0;
  while (i + 1 < RANKS.length && holds(RANKS[i + 1])) i++;
  const next = RANKS[i + 1] ?? null;
  return {
    rank: punches > 0 ? RANKS[i] : null,
    next,
    punches,
    form,
    missing: next
      ? { punches: Math.max(0, next.punches - punches), form: Math.max(0, next.form - (form ?? 0)) }
      : null,
  };
}
