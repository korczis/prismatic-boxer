import { DRILLS, pose, type Move } from '../demo/synth';
import type { PoseFrame } from '../vision/types';
import type { PadKind, PlannedPad } from './pads';

/**
 * The demo athlete as a sparring partner for the pads: it waits in an orthodox guard and throws
 * the punch each pad asks for, a reaction time after the pad goes up. Its poses are the drill
 * `boxOrthodox` of the synthetic athlete (src/demo/synth.ts), cut at the punch it needs, so the
 * judge reads exactly what the camera training's tests read.
 */

/** The drills a partner can throw from: the same moves at the same times, in either stance, or
 *  squarely at the lens, which loses most of the depth. */
export type Partner = 'boxOrthodox' | 'boxSouthpaw' | 'boxFrontal';

/** The move of the boxOrthodox drill that throws each pad's punch. */
const MOVE_OF: Record<PadKind, Move> = {
  jab: 'jab', cross: 'cross', hook: 'leadHook', uppercut: 'rearUppercut',
};
/** Where that move starts in the drill's cycle, and how long it lasts (ms). */
const moveOf = (k: PadKind) => DRILLS.boxOrthodox.moves.find((m) => m.move === MOVE_OF[k])!;
/** A moment of the drill with no punch in it: the athlete in guard. */
const GUARD_AT = 2500;
/** The partner never starts a punch before the previous one is back plus this (ms). */
const GAP = 50;

/**
 * Reaction times (ms) of the partner, pad after pad, round and round. The seventh is slow on
 * purpose: past a normal pad's time, so the demo misses one and shows what a miss looks like.
 */
export const REACTIONS = [380, 450, 520, 420, 600, 480, 1350, 400] as const;

/** When the partner throws each pad's punch, in drill time (ms after the drill starts). */
export function throwsOf(
  plan: PlannedPad[],
): Array<{ kind: PadKind; from: number; to: number }> {
  const out: Array<{ kind: PadKind; from: number; to: number }> = [];
  for (const p of plan) {
    const prev = out.at(-1);
    const from = Math.max(p.at + REACTIONS[p.index % REACTIONS.length], prev ? prev.to + GAP : 0);
    out.push({ kind: p.kind, from, to: from + moveOf(p.kind).dur });
  }
  return out;
}

/**
 * The partner's pose at source time t: in guard until the drill runs, then each punch by the
 * drill's own clock (`ArSession.clockAt`), so a pause stops the pads and the partner together.
 */
export function sparringAt(
  plan: PlannedPad[], clockAt: (t: number) => number | null, drill: Partner = 'boxOrthodox',
): (t: number) => PoseFrame | null {
  const throws = throwsOf(plan);
  return (t) => {
    const d = clockAt(t);
    const th = d === null ? undefined : throws.find((x) => d >= x.from && d < x.to);
    return th ? pose(drill, moveOf(th.kind).at + d! - th.from, t) : pose(drill, GUARD_AT, t);
  };
}
