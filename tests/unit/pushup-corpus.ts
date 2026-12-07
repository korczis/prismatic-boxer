import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { PushupEvent, PushupSnapshot } from '../../src/analysis/pushups';
import { DEMO, PROGRAMMES, programmeAt, programmeLength } from '../../src/demo/synth';
import { decodeFrame, readTrace } from '../../src/replay/trace';
import type { PoseFrame } from '../../src/vision/types';
import { frames, upperBody } from './helpers';
import { jitter } from './kernel-helpers';

/**
 * The push-up corpus of the content parity test (ADR 0012): every committed landmark trace and
 * the synthetic athlete (ADR 0005) in the shapes that reach every branch of the push-up machine:
 * clean, sagging, shallow, piked, a far side guessed, occluded arms, lost frames, a desk camera,
 * camera jitter and a low frame rate.
 */
export function corpus(): Record<string, Array<PoseFrame | null>> {
  const trace = readTrace(
    JSON.parse(readFileSync('tests/fixtures/traces/demo.trace.json', 'utf8')),
  );
  const programme = (name: string, fps = 30) => {
    const p = PROGRAMMES[name];
    const out: Array<PoseFrame | null> = [];
    for (let t = 0; t < programmeLength(p); t += 1000 / fps) out.push(programmeAt(p, t));
    return out;
  };
  const edit = (fs: Array<PoseFrame | null>, change: (g: PoseFrame) => void) => fs.map((f) => {
    if (!f) return f;
    const g = structuredClone(f);
    change(g);
    return g;
  });
  const pushups = frames('pushups', 20000);
  return {
    'trace:demo': trace.frames.map(decodeFrame),
    'programme:demo': programme('demo'),
    'programme:pushups': programme('pushups'),
    'programme:faults': programme('faults'),
    'programme:pushups@8fps': programme('pushups', 8),
    'programme:pushups@15fps': programme('pushups', 15),
    'motion:pushupsSag': frames('pushupsSag', 20000),
    'motion:pushupsShallow': frames('pushupsShallow', 20000),
    'motion:pushups:pike': edit(pushups, (g) => {
      for (const k of [23, 24]) {
        g.world[k].y -= 0.2;
        g.image[k].y -= 0.09;
      }
    }),
    'motion:pushups:farSideGuessed': edit(pushups, (g) => {
      g.world[28].y -= 0.3;
      g.image[28].y -= 0.14;
    }),
    'motion:pushups:armsOccluded': pushups.map((f) => {
      if (!f || Math.floor(f.t / 1500) % 3 !== 1) return f;
      const g = structuredClone(f);
      for (const id of [13, 14, 15, 16]) g.world[id].visibility = 0.1;
      return g;
    }),
    'motion:pushups:lost': pushups.map((f) => (f && f.t >= 9000 && f.t < 10000 ? null : f)),
    'motion:pushups:desk': upperBody(pushups),
    'jitter:demo': Array.from({ length: Math.ceil(programmeLength(DEMO) / (1000 / 30)) },
      (_, i) => jitter(programmeAt(DEMO, (i * 1000) / 30)!, (i * 1000) / 30)),
  };
}

/** Frames summed into one value of `Outcome.gauges`. */
const WINDOW = 30;

/**
 * What a run of the push-up analyser said on every frame. The digest covers what is discrete:
 * the events, the counts, the phase and whether each gauge is shown. The gauges themselves are
 * angles, whose last bits differ between processors (arm64, x64), so they are kept as sums over
 * WINDOW frames, [elbow, body line] each, and compared with a tolerance.
 */
export interface Outcome {
  frames: number;
  digest: string;
  gauges: Array<[number, number]>;
  events: string[];
  final: PushupSnapshot;
}

/** Feeds an analyser a corpus entry and records what it said on every frame. */
export function outcome(
  analyser: { update(f: PoseFrame | null): PushupEvent[]; snapshot(): PushupSnapshot },
  fs: Array<PoseFrame | null>,
): Outcome {
  const hash = createHash('sha256');
  const events: string[] = [];
  const gauges: Array<[number, number]> = [];
  for (const [i, f] of fs.entries()) {
    const ev = analyser.update(f);
    for (const e of ev) {
      events.push(e.type === 'rep'
        ? `rep@${Math.round(e.t)} depth ${e.depth} ${Math.round(e.durationMs)} ms`
        : `${e.fault}@${Math.round(e.t)}`);
    }
    const { elbowAngle, bodyLine, ...counts } = analyser.snapshot();
    const shown = [elbowAngle !== null, bodyLine !== null];
    hash.update(`${JSON.stringify([f?.t ?? null, ev, counts, shown])}\n`);
    if (i % WINDOW === 0) gauges.push([0, 0]);
    const sum = gauges[gauges.length - 1];
    sum[0] += elbowAngle ?? 0;
    sum[1] += bodyLine ?? 0;
  }
  return { frames: fs.length, digest: hash.digest('hex'), events, final: analyser.snapshot(),
    gauges: gauges.map(([a, b]) => [Number(a.toFixed(4)), Number(b.toFixed(4))]) };
}
