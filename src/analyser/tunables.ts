// The analyser laboratory's knobs: which thresholds of which exercise a visitor may turn, over
// what range, and how a tuning lives in the page's address. The defaults are the analysers' own
// constants (TUNING, src/analysis/coach.ts), so a knob at rest is the app as it counts.
import { TUNING, type TunableName, type Tuning } from '../analysis/coach';
import { formatValue, THRESHOLDS } from '../guides/catalogue';
import { EXERCISES, type Exercise } from '../vision/types';

export interface Tunable {
  name: TunableName;
  /** Czech, for the slider's label: what the threshold decides. */
  label: string;
  min: number;
  max: number;
  step: number;
}

const knob = (name: TunableName, label: string, min: number, max: number,
  step: number): Tunable => ({ name, label, min, max, step });

/** Each exercise's knobs, in the order its analyser applies them. */
export const TUNABLES: Record<Exercise, readonly Tunable[]> = {
  pushups: [
    knob('PUSHUP_UP', 'Propnuté paže: loket nad', 120, 175, 5),
    knob('PUSHUP_SHALLOW', 'Mělký klik: loket pod', 90, 160, 5),
    knob('PUSHUP_DOWN', 'Hluboký klik: loket pod', 60, 140, 5),
    knob('PUSHUP_LINE', 'Rovné tělo: linie nad', 140, 180, 1),
  ],
  armCircles: [
    knob('CIRCLING_SPEED', 'Točí se: rychlost nad', 0.5, 8, 0.5),
    knob('CIRCLE_RADIUS', 'Velký kruh: dosah nad', 0.2, 1, 0.05),
    knob('ARMS_STRAIGHT', 'Rovné paže: loket nad', 90, 180, 5),
  ],
  shadowbox: [
    knob('RETRACTED', 'V gardě: dosah pod', 0.3, 0.8, 0.05),
    knob('EXTENDED', 'Úder: dosah nad', 0.6, 1, 0.05),
    knob('STRAIGHT_ELBOW', 'Propnutý úder: loket nad', 100, 180, 5),
    knob('GUARD_REACH', 'Kryt: pěst blíž k rameni než', 0.2, 0.8, 0.05),
  ],
  squats: [
    knob('SQUAT_UP', 'Vestoje: koleno nad', 130, 178, 2),
    knob('SQUAT_SHALLOW', 'Mělký dřep: koleno pod', 90, 165, 5),
    knob('SQUAT_DOWN', 'Hluboký dřep: koleno pod', 60, 140, 5),
  ],
};

/** Thresholds whose order is the analyser's logic: each must stay below the next. */
export const ORDERS: readonly (readonly TunableName[])[] = [
  ['PUSHUP_DOWN', 'PUSHUP_SHALLOW', 'PUSHUP_UP'],
  ['SQUAT_DOWN', 'SQUAT_SHALLOW', 'SQUAT_UP'],
  ['RETRACTED', 'EXTENDED'],
];

const snap = (t: Tunable, v: number): number => {
  const k = Math.round((v - t.min) / t.step);
  return Math.min(t.max, Math.max(t.min, Number((t.min + k * t.step).toFixed(6))));
};

/** The exercise's tuning read from an address: the knobs it names, snapped to their range. */
export function readTuning(ex: Exercise, params: URLSearchParams): Partial<Tuning> {
  const out: Partial<Tuning> = {};
  for (const t of TUNABLES[ex]) {
    const raw = params.get(t.name);
    const v = raw === null || raw === '' ? NaN : Number(raw);
    if (Number.isFinite(v)) out[t.name] = snap(t, v);
  }
  return out;
}

/** The address keys of a tuning: only the knobs moved off their default; the rest removed. */
export function tuningParams(ex: Exercise, tuning: Partial<Tuning>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const t of TUNABLES[ex]) {
    const v = tuning[t.name];
    out[t.name] = v === undefined || v === TUNING[t.name] ? null : String(v);
  }
  return out;
}

/** The value a knob stands at: the tuning's, else the analyser's constant. */
export const valueOf = (tuning: Partial<Tuning>, name: TunableName): number =>
  tuning[name] ?? TUNING[name];

/** The orders a tuning breaks: thresholds the analyser can no longer tell apart in sequence. */
export const brokenOrders = (tuning: Partial<Tuning>): Array<readonly TunableName[]> =>
  ORDERS.filter((o) => o.some((n, i) => i > 0 && valueOf(tuning, o[i - 1]) >= valueOf(tuning, n)));

/** A knob's value as the guides write it: 100°, 85 %, 2 otáčky za sekundu. */
export const formatKnob = (name: TunableName, v: number): string => formatValue(name, v);

/**
 * The knobs checked against the code: each names a constant a guide may quote, its default lies
 * on its own scale, every tunable constant has exactly one knob, and every order is reachable.
 */
export function validateTunables(): string[] {
  const errors: string[] = [];
  const seen = new Map<string, Exercise>();
  for (const ex of EXERCISES) {
    for (const t of TUNABLES[ex]) {
      if (!THRESHOLDS[t.name]) errors.push(`${ex}: ${t.name} is not a threshold the guides know`);
      if (seen.has(t.name)) errors.push(`${t.name}: a knob of both ${seen.get(t.name)} and ${ex}`);
      seen.set(t.name, ex);
      const d = TUNING[t.name];
      if (d < t.min || d > t.max) errors.push(`${t.name}: default ${d} outside ${t.min}..${t.max}`);
      if (Math.abs(snap(t, d) - d) > 1e-9) errors.push(`${t.name}: default ${d} off its step`);
    }
  }
  for (const name of Object.keys(TUNING)) {
    if (!seen.has(name)) errors.push(`${name}: tunable in the analyser but no knob`);
  }
  for (const o of ORDERS) {
    for (const n of o) if (!seen.has(n)) errors.push(`order ${o.join(' < ')}: ${n} has no knob`);
  }
  return errors;
}
