/**
 * The replay behind the MCP tool `boxer_replay_score`: a landmark trace (boxer.trace/v1,
 * docs/replay.md) through the coach the app ships, scored against its labels by the same code the
 * replay harness and its baseline use (src/replay/score.ts). Throws, naming what is wrong, on a
 * document that is not a trace.
 */
import { score, type Report } from '../replay/score';
import { readTrace } from '../replay/trace';

/** The score of a parsed trace, with the number of frames it held. */
export function scoreTrace(data: unknown): Report & { frames: number } {
  const raw = data as { frames?: unknown; labels?: unknown; joints?: unknown };
  if (!raw || typeof raw !== 'object') throw new Error('a trace is a JSON object');
  if (![raw.frames, raw.labels, raw.joints].every(Array.isArray)) {
    throw new Error('a trace holds joints, labels and frames, each an array');
  }
  const trace = readTrace(data);
  return { ...score(trace), frames: trace.frames.length };
}
