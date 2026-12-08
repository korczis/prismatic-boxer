import { DEMO, PROGRAMMES, programmeAt, truthCount, type Segment } from '../demo/synth';
import {
  DEFAULT_PUSHUP_DEFINITION, DEFAULT_PUSHUP_DEFINITIONS, resolvePushupDefinition,
  type PushupDefinitions,
} from '../demo/pushup-definition';
import type { PoseFrame } from '../vision/types';
import { record, type Trace, type TraceLabel } from './trace';

/** The frame rate the demo athlete is recorded at: a phone camera's. */
export const DEMO_FPS = 30;

/**
 * The demo athlete's programme as a trace, labelled with the truth of each motion. CI replays
 * the committed recording (tests/fixtures/traces/demo.trace.json); this function is how it was
 * made, and a test proves the recording is still what it makes.
 */
export function demoTrace(programme: Segment[] = DEMO, fps = DEMO_FPS, name = 'demo',
  definitions: PushupDefinitions = DEFAULT_PUSHUP_DEFINITIONS): Trace {
  const labels: TraceLabel[] = [];
  const frames: Array<{ t: number; frame: PoseFrame | null }> = [];
  let from = 0;
  let at = 0;
  for (const seg of programme) {
    if (seg.definitionId && !seg.motion.startsWith('pushups')) {
      throw new Error(`Motion ${seg.motion} cannot use push-up definition id "${seg.definitionId}"`);
    }
    const definition = seg.definitionId
      ? resolvePushupDefinition(seg.definitionId, definitions) : DEFAULT_PUSHUP_DEFINITION;
    labels.push({ ...truthCount(seg.motion, seg.ms, definition), from, to: from + seg.ms });
    for (; at < from + seg.ms; at += 1000 / fps) {
      frames.push({ t: at, frame: programmeAt(programme, at, definitions) });
    }
    from += seg.ms;
  }
  return record({ source: 'synthetic', name, fps, labels }, frames);
}

/**
 * Every committed synthetic recording, by trace name (tests/fixtures/traces/<name>.trace.json).
 * The squats trace (I022): full squats, a rest, shallow squats that must not count, and push-ups
 * after them that must not be read as squats. The body trace (I027): lunges, jumping jacks and a
 * plank with pauses. The knees trace: high knees with the arms held still, then pumping.
 */
export const RECORDINGS: Record<string, Segment[]> = {
  demo: DEMO,
  body: PROGRAMMES.body,
  knees: [
    { motion: 'idle', ms: 2000 },
    { motion: 'highKnees', ms: 8000 },
    // Longer than a session lasts without the exercise: the pumping arms open their own.
    { motion: 'idle', ms: 10000 },
    { motion: 'highKneesRun', ms: 8000 },
    { motion: 'idle', ms: 8000 },
  ],
  squats: [
    { motion: 'idle', ms: 1000 },
    { motion: 'squats', ms: 15000 },
    { motion: 'idle', ms: 8000 },
    { motion: 'squatsShallow', ms: 7500 },
    { motion: 'idle', ms: 8000 },
    { motion: 'pushups', ms: 6000 },
    { motion: 'idle', ms: 8000 },
  ],
};
