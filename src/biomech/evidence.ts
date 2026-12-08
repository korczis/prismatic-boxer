import { BUDGET_FILES, QUALITY_FILES, ratesOf, shownFrom, type QualityFile } from '../content';
import type { Metric } from './metrics';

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
  circlingSpeed: 'armCircles.circle.speed',
};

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
}

/** The pose rate the numbers are shown at; 0 while it is unknown (no camera yet, warm-up). */
let rate = 0;

/** Tells the metric layer how many poses a second of movement the source delivers now. */
export function setPoseRate(fps: number): void {
  rate = Number.isFinite(fps) && fps > 0 ? fps : 0;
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
      gauge: null, minFps: null, slow: false, error: null };
  }
  const shown = shownFrom(q);
  const slow = fps > 0 && shown.fps !== null && fps < shown.fps;
  const within = shown.measured && shown.fps !== null && fps >= shown.fps;
  const measured = fps > 0 ? cellAt(q, fps) : null;
  const b = BUDGET_FILES[q.budget];
  return {
    label: never?.label ?? (within ? 'measured' : 'estimate'),
    never: never?.bullet ?? null,
    gauge: id,
    minFps: shown.fps,
    slow,
    error: measured && !slow ? { value: measured.cell.p95abs, relative: b.mode === 'relative',
      unit: m.unit, fps: measured.fps } : null,
  };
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
  const label = LABELS[ev.label];
  if (!ev.error) return label;
  const err = errorText(ev.error);
  return { cs: `${label.cs} ${err.cs}`, en: `${label.en} ${err.en}` };
}
