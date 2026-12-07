import { metric } from '../biomech/metrics';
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
