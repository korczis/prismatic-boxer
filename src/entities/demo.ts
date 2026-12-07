import { metric, METRICS } from '../biomech/metrics';
import { EMPTY } from '../biomech/telemetry';
import { pose, type Motion } from '../demo/synth';
import { createTsBiomech } from '../kernel/biomech';

/**
 * The live source of the entity pages' demo charts: the synthetic athlete's motion, frame by
 * frame at the camera's rate, through the TypeScript twin of the biomechanics kernel. The page
 * advances it on a timer; the tests advance it by hand, so both read the very same numbers.
 */
export const DEMO_FPS = 30;
/** How much of the stream a chart keeps on screen (s). */
export const DEMO_WINDOW_S = 8;

export class DemoStream {
  private readonly bio = createTsBiomech();
  private readonly tel;
  t = 0;

  constructor(readonly motion: Motion, boxing: boolean) {
    this.tel = { ...EMPTY, boxing: boxing ? 1 : 0, present: 1 };
  }

  /** Steps one frame; returns false when the motion has no pose at this moment. */
  step(): boolean {
    this.t += 1000 / DEMO_FPS;
    const f = pose(this.motion, this.t, this.t);
    if (!f) return false;
    this.bio.step(f);
    return true;
  }

  /** A metric's current value for a side (0 left, 1 right), null while it means nothing. */
  value(id: string, side: number): number | null {
    const v = metric(id).value(this.bio.out, side, this.tel);
    return v === null || !Number.isFinite(v) ? null : v;
  }
}

/** `seconds` of a metric on a motion, one [t, value] per frame: what the chart draws. */
export function demoSeries(motion: Motion, boxing: boolean, id: string, side: number,
  seconds: number): Array<[number, number | null]> {
  const s = new DemoStream(motion, boxing);
  const out: Array<[number, number | null]> = [];
  for (let i = 0; i < seconds * DEMO_FPS; i++) {
    s.step();
    out.push([s.t, s.value(id, side)]);
  }
  return out;
}

/** How long a motion is watched to see which metrics it moves (s): past the first punches. */
const WATCH_S = 12;
const spanCache = new Map<Motion, Map<string, number>>();

/**
 * How far a motion moves each kernel metric within the last window of a longer run, rounded as
 * the metric is shown; a sided metric by its stiller side. Zero: the chart would be a flat line
 * or empty.
 */
export function spans(motion: Motion, boxing: boolean): Map<string, number> {
  const known = spanCache.get(motion);
  if (known) return known;
  const rows = METRICS.filter((m) => m.source === 'kernel')
    .flatMap((m) => (m.sided ? [0, 1] : [0]).map((side) => ({ m, side, lo: Infinity,
      hi: -Infinity })));
  const s = new DemoStream(motion, boxing);
  for (let i = 0; i < WATCH_S * DEMO_FPS; i++) {
    s.step();
    if (i < (WATCH_S - DEMO_WINDOW_S) * DEMO_FPS) continue;
    for (const r of rows) {
      const v = s.value(r.m.id, r.side);
      if (v === null) continue;
      r.lo = Math.min(r.lo, v);
      r.hi = Math.max(r.hi, v);
    }
  }
  const out = new Map<string, number>();
  for (const { m, lo, hi } of rows) {
    const span = Number(Math.max(0, hi - lo).toFixed(m.digits));
    out.set(m.id, Math.min(span, out.get(m.id) ?? span));
  }
  spanCache.set(motion, out);
  return out;
}

/** The y axis around a chart's data and its threshold lines, ends rounded to a fifth of the
 *  range's power of ten: ECharts fits an axis to the data only and would leave a line outside. */
export function axisOf(values: readonly number[]): { min: number; max: number } | null {
  const seen = values.filter(Number.isFinite);
  if (!seen.length) return null;
  const [lo, hi] = [Math.min(...seen), Math.max(...seen)];
  if (lo === hi) return { min: lo - 1, max: hi + 1 };
  const step = 10 ** Math.floor(Math.log10(hi - lo)) / 5;
  const round = (v: number) => Number(v.toFixed(6));
  return { min: round(Math.floor(lo / step) * step), max: round(Math.ceil(hi / step) * step) };
}
