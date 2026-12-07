import { at, S } from '../kernel/biomech';
import { METRICS, type ChartRole, type Metric } from './metrics';
import { EMPTY } from './telemetry';

/** How often the live charts sample the 30-60 fps stream (Hz), and how much they keep (s). */
export const CHART_HZ = 12;
export const WINDOW_S = 20;

/** One line of a chart: a metric and a side. */
export interface Channel {
  key: string;
  metric: Metric;
  side: number;
  /** The legend's text. */
  name: string;
}

/** The channels each chart plots, derived from the metric table's `chart` roles. */
export function channels(role: ChartRole): Channel[] {
  return METRICS.filter((m) => m.chart === role).flatMap((m) => (m.sided ? [0, 1] : [0])
    .map((side) => ({
      key: `${m.id}:${side}`,
      metric: m,
      side,
      name: m.sided ? `${m.label} ${side ? 'P' : 'L'}` : m.label,
    })));
}

/** A punch, as a marked point on the speed chart. */
export interface PunchMark {
  t: number;
  side: number;
  speed: number;
  force: number;
}

/**
 * Decimates the frame stream to CHART_HZ samples and keeps WINDOW_S seconds of every chart
 * channel in fixed rings, plus every punch's force as a mark. No allocation per frame.
 */
export class Recorder {
  readonly cap: number;
  readonly t: Float64Array;
  readonly values = new Map<string, Float32Array>();
  readonly punches: PunchMark[] = [];
  private readonly all: Channel[];
  private head = 0;
  private n = 0;
  private last = -Infinity;
  private counts = [0, 0];

  constructor(readonly hz = CHART_HZ, readonly windowS = WINDOW_S) {
    this.cap = Math.ceil(hz * windowS);
    this.t = new Float64Array(this.cap);
    this.all = (['speed', 'angle', 'energy', 'force', 'phase'] as const).flatMap(channels);
    for (const c of this.all) this.values.set(c.key, new Float32Array(this.cap));
  }

  get size(): number {
    return this.n;
  }

  /** Offers a frame's output at time t (ms); true when it was sampled. Punches are recorded on
   *  every frame, so none is lost to the decimation; a fast hand outside boxing is no punch. */
  push(tMs: number, out: ArrayLike<number>, boxing = true): boolean {
    for (let side = 0; side < 2; side++) {
      const n = out[at(S.PUNCH_COUNT_L + side)];
      if (boxing && n > this.counts[side]) {
        this.punches.push({
          t: tMs,
          side,
          speed: out[at(S.PUNCH_SPEED_L + side)],
          force: out[at(S.PUNCH_FORCE_L + side)],
        });
      }
      this.counts[side] = n;
    }
    while (this.punches.length && this.punches[0].t < tMs - this.windowS * 1000) {
      this.punches.shift();
    }
    if (tMs - this.last < 1000 / this.hz) return false;
    this.last = tMs;
    this.t[this.head] = tMs;
    for (const c of this.all) {
      this.values.get(c.key)![this.head] = c.metric.value(out, c.side, EMPTY) ?? Number.NaN;
    }
    this.head = (this.head + 1) % this.cap;
    this.n = Math.min(this.cap, this.n + 1);
    return true;
  }

  /** [t (s), value] pairs of a channel, oldest first, for ECharts. */
  series(key: string): Array<[number, number]> {
    const v = this.values.get(key);
    if (!v) return [];
    const out: Array<[number, number]> = [];
    for (let i = 0; i < this.n; i++) {
      const k = (this.head - this.n + i + this.cap) % this.cap;
      out.push([this.t[k] / 1000, v[k]]);
    }
    return out;
  }

  /** [x, y] pairs of two channels against each other (a phase plot). */
  phase(xKey: string, yKey: string): Array<[number, number]> {
    const x = this.series(xKey);
    const y = this.series(yKey);
    return x.map(([, v], i) => [v, y[i][1]]);
  }

  clear(): void {
    this.head = this.n = 0;
    this.last = -Infinity;
    this.counts = [0, 0];
    this.punches.length = 0;
  }
}

