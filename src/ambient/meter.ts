import { MEASURE_FRAMES, WARMUP_FRAMES } from './policy';

// What the sketch's recent frames cost and how far apart they came, as medians: one stall (a
// garbage collection, a page's own render) is not a slow device.

export const median = (xs: readonly number[]): number =>
  [...xs].sort((a, b) => a - b)[xs.length >> 1] ?? 0;

export class Meter {
  /** Frames drawn since the last reset, the warm-up included. */
  frames = 0;
  private costs: number[] = [];
  private gaps: number[] = [];

  /** One frame: the sketch's own work, and the time since the frame before it (both ms). */
  add(cost: number, gap: number): void {
    this.frames += 1;
    if (this.frames <= WARMUP_FRAMES) return;
    this.costs.push(cost);
    this.gaps.push(gap);
    if (this.costs.length > MEASURE_FRAMES) {
      this.costs.shift();
      this.gaps.shift();
    }
  }

  reset(): void {
    this.frames = 0;
    this.costs = [];
    this.gaps = [];
  }

  /** The medians so far, and how many frames they stand on. */
  read(): { costMs: number; gapMs: number; measured: number } {
    return { costMs: median(this.costs), gapMs: median(this.gaps), measured: this.costs.length };
  }
}
