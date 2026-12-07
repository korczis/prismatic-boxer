import { DEMO, pose, PROGRAMMES, truthCount, type Segment } from '../demo/synth';
import type { PoseFrame } from '../vision/types';
import { record, type Trace, type TraceLabel } from './trace';

/** The frame rate the demo athlete is recorded at: a phone camera's. */
export const DEMO_FPS = 30;

/** The demo athlete's committed traces (tests/fixtures/traces/<name>.trace.json). */
export const DEMO_TRACES: Record<string, Segment[]> = { demo: DEMO, body: PROGRAMMES.body };

/**
 * The demo athlete's programme as a trace, labelled with the truth of each motion. CI replays
 * the committed recording (tests/fixtures/traces/demo.trace.json); this function is how it was
 * made, and a test proves the recording is still what it makes.
 */
export function demoTrace(programme: Segment[] = DEMO, fps = DEMO_FPS, name = 'demo'): Trace {
  const labels: TraceLabel[] = [];
  const frames: Array<{ t: number; frame: PoseFrame | null }> = [];
  let from = 0;
  let at = 0;
  for (const seg of programme) {
    labels.push({ ...truthCount(seg.motion, seg.ms), from, to: from + seg.ms });
    for (; at < from + seg.ms; at += 1000 / fps) {
      frames.push({ t: at, frame: pose(seg.motion, at - from, at) });
    }
    from += seg.ms;
  }
  return record({ source: 'synthetic', name, fps, labels }, frames);
}
