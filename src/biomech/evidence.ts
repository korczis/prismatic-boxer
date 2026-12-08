import {
  BUDGET_FILES, QUALITY_FILES, ratesOf, shownFrom, type BudgetFile, type QualityFile,
} from '../content';
import type { Metric } from './metrics';
import { loadPrefs, massOf } from './prefs';

/**
 * What a number on the screen may claim (I007): the class it belongs to, the error measured for
 * it against the synthetic truth, and from which pose rate it means anything at all. Nothing
 * here is typed by hand that a file already says: the classes are the four of the dossier
 * (docs/evidence/forensic-biomechanics.md, section 8b), the quantities it never lets a phone show
 * as measured are its own bullets, and the errors and rates are the quality files
 * (content/quality/, written by scripts/quality.mjs against the budgets of content/budgets/).
 */

/** A product string in both of the app's languages. */
export interface Bilingual {
  cs: string;
  en: string;
}

/** The dossier's four classes of a displayed number (section 8b). */
export type Label = 'measured' | 'estimate' | 'indicative' | 'hypothetical';

export const LABELS: Readonly<Record<Label, Bilingual>> = {
  measured: { cs: 'Měřeno', en: 'Measured' },
  estimate: { cs: 'Odhad', en: 'Estimate' },
  indicative: { cs: 'Orientačně', en: 'Indicative' },
  hypothetical: { cs: 'Hypotetické: model, předpokládaná hmotnost',
    en: 'Hypothetical: model, assumed mass' },
};

/**
 * The fist's speed towards the camera, and any speed of a fist in the pose model's world, rests on
 * monocular depth: the dossier finds it the weakest axis (section 3) and never lets it be shown as
 * measured ("Any quantity built on monocular depth", 8b). The AR pads use it only as a threshold
 * of the judge; no such speed is shown as a number.
 */
export const HYPOTHETICAL_DEPTH: Bilingual = {
  cs: 'Hypotetické: hloubka z jedné kamery',
  en: 'Hypothetical: depth from one camera',
};

/** The mass read last, and when (ms): format() asks for it for every number it writes. */
let mass = { kg: 0, at: -Infinity };

/** The body mass the models assume now (kg): the person's from Settings, else the default. */
export function assumedMass(now = Date.now()): number {
  if (now - mass.at > 1000) mass = { kg: massOf(loadPrefs()), at: now };
  return mass.kg;
}

/** The Hypothetical label with the mass it assumes: beside every force, energy and power. */
export function hypotheticalText(kg = assumedMass()): Bilingual {
  return {
    cs: `${LABELS.hypothetical.cs} ${kg.toLocaleString('cs-CZ')} kg`,
    en: `${LABELS.hypothetical.en} ${kg.toLocaleString('en-GB')} kg`,
  };
}

/** Whether a metric is a model of an assumed mass (force, energy, work, power). */
export const isHypothetical = (m: Metric): boolean => evidenceOf(m, 0).label === 'hypothetical';

/** A metric the dossier never lets a 30 fps phone show as measured, by its own bullet. */
export interface NeverMeasured {
  /** The dossier's bullet, verbatim (tests/unit/evidence-labels.test.ts holds them equal). */
  bullet: string;
  /** The class such a number is shown in instead. */
  label: Exclude<Label, 'measured'>;
  applies: (m: Metric) => boolean;
}

const PEAKS = new Set(['peakSpeed', 'sessionPeak', 'punchSpeed', 'symSpeed', 'punchFatigue']);
const FORCE_UNITS = new Set(['N']);
const ENERGY_UNITS = new Set(['J', 'W', 'kcal']);

/** Section 8b of the dossier, bullet by bullet, with the metrics each one covers. */
export const NEVER_MEASURED: readonly NeverMeasured[] = [
  // The peaks themselves, and the symmetry and the trend built on them: relative values only.
  { bullet: 'Peak punch speed as a single number.', label: 'indicative',
    applies: (m) => PEAKS.has(m.id) },
  { bullet: 'Fist acceleration.', label: 'indicative',
    applies: (m) => /\/s[²³]$/.test(m.unit) },
  { bullet: 'Punch force, impulse, rate of force development, effective mass and contact time.',
    label: 'hypothetical', applies: (m) => FORCE_UNITS.has(m.unit) || m.id === 'punchMass' },
  { bullet: 'Punch power in watts, and punch energy as "delivered".', label: 'hypothetical',
    // Every energy, work and power is a segment-mass model; the metabolic figures and the trend
    // of the power are built on them.
    applies: (m) => ENERGY_UNITS.has(m.unit) || m.estimate === 'crude' || m.id === 'repFatigue' },
  { bullet: 'Any quantity built on monocular depth (z, world-landmark depth): reach in depth, '
    + 'the speed of straight punches thrown towards the camera, and frontal-view squat depth.',
  label: 'indicative', applies: (m) => m.id === 'punchReach' },
  { bullet: 'Out-of-plane and rotational angles: forearm pronation, trunk rotation, hook path.',
    label: 'indicative',
    applies: (m) => /^(trunkRotation|shoulder|chain)/.test(m.id) },
  // A side metric reads both sides, one of which the camera sees from behind: never measured,
  // so never more than an estimate, until a view tells the near side from the far one.
  { bullet: 'Joints on the far side of the body.', label: 'estimate',
    applies: (m) => m.sided && m.group !== 'detection' },
];

/**
 * The quality file whose readings are a metric's own values: src/replay/accuracy.ts reads the
 * punch's peak from the kernel's PUNCH_SPEED slot, the metric punchSpeed's, and the circles'
 * speed from the analyser's snapshot, the telemetry circlingSpeed shows.
 */
export const GAUGE_OF: Readonly<Record<string, string>> = {
  punchSpeed: 'shadowbox.punch.peakSpeed',
  // The held and the session's peak are the same central-difference peak of the wrist's speed.
  peakSpeed: 'shadowbox.punch.peakSpeed',
  sessionPeak: 'shadowbox.punch.peakSpeed',
  circlingSpeed: 'armCircles.circle.speed',
};

/** A number whose error at the rate is larger than this many budgets carries no information. */
export const UNINFORMATIVE_BUDGETS = 2;
/** Nor does one whose error is larger than this share of the value itself. */
export const UNINFORMATIVE_SHARE = 0.5;

/**
 * The speed pulses a budget's simulation is read at (ms): a straight punch's extension, 80 to
 * 100 ms (atha1985, as content/budgets/BUDGET_PEAK_SPEED.json cites it).
 */
export const PULSES_MS: Readonly<Record<string, readonly number[]>> = {
  BUDGET_PEAK_SPEED: [80, 100],
};

/**
 * The rate each simulated budget needs, as simulatedRate() reads it from the dossier's
 * simulation. The page cannot load that text (the build's config imports this module), so the
 * value is kept here and tests/unit/evidence-labels.test.ts derives it again from
 * scripts/evidence/sim-output.txt and holds the two equal.
 */
export const SIMULATED_FPS: Readonly<Record<string, number>> = { BUDGET_PEAK_SPEED: 120 };

/** Section A of the dossier's simulation (scripts/evidence/sim-output.txt, sim-peak-recovery):
 *  the mean share of a pulse's true peak that central differences read, by pulse and rate. */
export function peakRecovery(text: string):
  Array<{ pulseMs: number; fps: number; mean: number }> {
  const part = text.slice(text.indexOf('## A'), text.indexOf('\n## ', text.indexOf('## A') + 4));
  return [...part.matchAll(/^\s*(\d+)\s+(\d+)\s+\|\s+([\d.]+)/gm)].map((r) => ({
    pulseMs: Number(r[1]), fps: Number(r[2]), mean: Number(r[3]) }));
}

/** The lowest simulated rate at which every pulse of a budget reads within it, or null. */
export function simulatedRate(b: BudgetFile, simulation: string): number | null {
  const pulses = PULSES_MS[b.name];
  if (!pulses || b.mode !== 'relative') return null;
  const rows = peakRecovery(simulation);
  const ok = (fps: number) => pulses.every((d) => rows.some((r) => r.pulseMs === d
    && r.fps === fps && r.mean >= 1 - b.value));
  return [...new Set(rows.map((r) => r.fps))].sort((x, y) => x - y).find(ok) ?? null;
}

/** What may be said of a metric's number at a pose rate. */
export interface Evidence {
  /** null: an instrument reading (frames, latency, the kernel's own timings), no biomechanics. */
  label: Label | null;
  /** The dossier's bullet that keeps it from being measured, if one does. */
  never: string | null;
  /** The quality file behind it, if any. */
  gauge: string | null;
  /** The rate (poses a second) it is shown from, when a quality file sets one. */
  minFps: number | null;
  /** Below minFps: the number is hidden and the notice says why. */
  slow: boolean;
  /** The 95th percentile of its error at the highest measured rate not above the current one. */
  error: { value: number; relative: boolean; unit: string; fps: number } | null;
  /** Its error there exceeds the budget UNINFORMATIVE_BUDGETS times, or (as a share)
   *  UNINFORMATIVE_SHARE of the value: no number is shown, only a comparison with the session. */
  uninformative: boolean;
  /** The rate the dossier's simulation needs for it to read within its budget, if it gives one. */
  needs: number | null;
}

/** The pose rate the numbers are shown at; 0 while it is unknown (no camera yet, warm-up). */
let rate = 0;

/** Tells the metric layer how many poses a second of movement the source delivers now. */
export function setPoseRate(fps: number): void {
  rate = Number.isFinite(fps) && fps > 0 ? fps : 0;
  // No rate: no source, or a new one warming up; its comparisons start afresh.
  if (rate === 0) forgetSession();
}

export const poseRate = (): number => rate;

/** The cell of the highest measured rate not above `fps`; null below every measured rate. */
function cellAt(q: QualityFile, fps: number) {
  const at = ratesOf(q).filter((r) => r <= fps).at(-1);
  return at === undefined ? null : { fps: at, cell: q.byFps[at] };
}

const memo = new Map<string, Evidence>();

/** What may be said of a metric at `fps` poses a second (0: not known). */
export function evidenceOf(m: Metric, fps = rate): Evidence {
  const key = `${m.id}@${fps}`;
  let ev = memo.get(key);
  if (!ev) {
    if (memo.size > 4096) memo.clear();
    ev = judge(m, fps);
    memo.set(key, ev);
  }
  return ev;
}

function judge(m: Metric, fps: number): Evidence {
  const id = GAUGE_OF[m.id] ?? null;
  const never = NEVER_MEASURED.find((n) => n.applies(m)) ?? null;
  const q = id ? QUALITY_FILES[id] : undefined;
  if (!q) {
    const instrument = m.group === 'detection' || m.group === 'kernel';
    return { label: never?.label ?? (instrument ? null : 'estimate'), never: never?.bullet ?? null,
      gauge: null, minFps: null, slow: false, error: null, uninformative: false, needs: null };
  }
  const shown = shownFrom(q);
  const slow = fps > 0 && shown.fps !== null && fps < shown.fps;
  const within = shown.measured && shown.fps !== null && fps >= shown.fps;
  const measured = fps > 0 ? cellAt(q, fps) : null;
  const b = BUDGET_FILES[q.budget];
  // A rate below every measured one, or one whose runs lost the events, carries nothing; at an
  // unknown rate, a number is withheld only when no measured rate carries it.
  const carries = (cell: QualityFile['byFps'][string] | undefined) => cell !== undefined
    && cell.max !== null && cell.p95abs <= UNINFORMATIVE_BUDGETS * b.value
    && !(b.mode === 'relative' && cell.p95abs > UNINFORMATIVE_SHARE);
  const uninformative = !slow && (fps > 0 ? !carries(measured?.cell)
    : !ratesOf(q).some((r) => carries(q.byFps[r])));
  return {
    label: uninformative ? 'indicative' : never?.label ?? (within ? 'measured' : 'estimate'),
    never: never?.bullet ?? null,
    gauge: id,
    minFps: shown.fps,
    slow,
    error: measured && !slow ? { value: measured.cell.p95abs, relative: b.mode === 'relative',
      unit: m.unit, fps: measured.fps } : null,
    uninformative,
    needs: SIMULATED_FPS[b.name] ?? null,
  };
}

/** Whether a value may be shown as a number: not too slow, and its error carries information,
 *  also against the value itself where the error is absolute. */
export function informative(ev: Evidence, v: number): boolean {
  if (ev.slow || ev.uninformative) return false;
  return !(ev.error && !ev.error.relative && ev.error.value > UNINFORMATIVE_SHARE * Math.abs(v));
}

/** What an uninformative number says instead: a comparison within the session. */
export const VERSUS: Readonly<Record<'above' | 'below' | 'same', Bilingual>> = {
  above: { cs: 'rychlejší než tvůj průměr', en: 'faster than your average' },
  below: { cs: 'pomalejší než tvůj průměr', en: 'slower than your average' },
  same: { cs: 'jako tvůj průměr', en: 'as your average' },
};

/** The same comparison against the previous training (the analyses page, the journal). */
export const VERSUS_PREVIOUS: Readonly<Record<'above' | 'below' | 'same', Bilingual>> = {
  above: { cs: 'rychlejší než minulý trénink', en: 'faster than the previous training' },
  below: { cs: 'pomalejší než minulý trénink', en: 'slower than the previous training' },
  same: { cs: 'jako minulý trénink', en: 'as the previous training' },
};

/**
 * Whether `x` is above, below or the same as `ref`, within the tolerance of the metric's budget
 * (a share of `ref` for a relative budget, the budget's value for an absolute one; exact for a
 * metric no budget holds). Magnitudes: a circling direction is no speed.
 */
export function compare(m: Metric, x: number, ref: number): 'above' | 'below' | 'same' {
  const q = GAUGE_OF[m.id] ? QUALITY_FILES[GAUGE_OF[m.id]] : undefined;
  const b = q ? BUDGET_FILES[q.budget] : undefined;
  const [a, r] = [Math.abs(x), Math.abs(ref)];
  const tol = !b ? 0 : b.mode === 'relative' ? b.value * r : b.value;
  return a > r + tol ? 'above' : a < r - tol ? 'below' : 'same';
}

/** Whether a stored reading of a metric, measured at a rate nobody recorded, carries nothing as
 *  a number: then it is only compared with the person's own trainings. */
export const relativeOnly = (m: Metric | null): boolean => !!m && evidenceOf(m, 0).uninformative;

/** The values seen this session, per metric and side: each new value once. */
const session = new Map<string, { last: number; sum: number; n: number }>();

/** Forgets the session's values (a new source starts a new session). */
export const forgetSession = (): void => session.clear();

/**
 * How a value compares with the session's average of the same metric and side, within the
 * budget's tolerance (a camera's bias cancels in the comparison, its noise does not): null
 * until there are two values to compare.
 */
export function versusAverage(m: Metric, side: number, v: number | null): Bilingual | null {
  if (v === null || !Number.isFinite(v)) return null;
  const key = `${m.id}:${side}`;
  const x = Math.abs(v);
  let s = session.get(key);
  if (!s || s.last !== x) {
    s = { last: x, sum: (s?.sum ?? 0) + x, n: (s?.n ?? 0) + 1 };
    session.set(key, s);
  }
  if (s.n < 2) return null;
  return VERSUS[compare(m, x, s.sum / s.n)];
}

/** Why an uninformative number is not shown: the rate the dossier needs, else its error. */
export function coarseText(ev: Evidence): Bilingual {
  if (ev.needs !== null) return slowText(ev.needs);
  return { cs: 'chyba při této frekvenci je větší, než číslo unese',
    en: 'the error at this rate is larger than the number can carry' };
}

const decimal = (v: number, lang: 'cs' | 'en') =>
  lang === 'cs' ? v.toLocaleString('cs-CZ') : v.toLocaleString('en-GB');

/** "±19 % at 30 fps": the error a number carries at the rate it was measured at. */
export function errorText(e: NonNullable<Evidence['error']>): Bilingual {
  const at = (lang: 'cs' | 'en') => {
    const v = e.relative ? Math.round(e.value * 100) : Number(e.value.toPrecision(2));
    return `±${decimal(v, lang)} ${e.relative ? '%' : e.unit}`;
  };
  return { cs: `${at('cs')} při ${e.fps} snímcích/s`, en: `${at('en')} at ${e.fps} fps` };
}

/** Why a number is hidden: the camera is slower than the rate it is shown from. */
export function slowText(minFps: number): Bilingual {
  return {
    cs: `kamera je na toto měření pomalá (potřeba ≥ ${minFps} snímků/s)`,
    en: `the camera is too slow for this measurement (needs ≥ ${minFps} fps)`,
  };
}

/** The whole line beside a number: its class and its error, or why it is hidden. */
export function evidenceText(ev: Evidence): Bilingual | null {
  if (ev.slow && ev.minFps !== null) return slowText(ev.minFps);
  if (!ev.label) return null;
  if (ev.label === 'hypothetical') return hypotheticalText();
  if (ev.uninformative) {
    const why = coarseText(ev);
    return { cs: `${LABELS.indicative.cs} · ${why.cs}`, en: `${LABELS.indicative.en} · ${why.en}` };
  }
  const label = LABELS[ev.label];
  if (!ev.error) return label;
  const err = errorText(ev.error);
  return { cs: `${label.cs} ${err.cs}`, en: `${label.en} ${err.en}` };
}
