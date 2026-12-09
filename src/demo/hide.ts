import { GROUPS, JOINT_GROUPS } from '../vision/framing';
import type { PoseFrame } from '../vision/types';

/** The confidence the pose model gives a joint it only guesses. */
const GUESSED = 0.2;

/** The same pose with the named joint groups out of sight; other names hide nothing. */
export function hideJoints(f: PoseFrame | null, groups: readonly string[]): PoseFrame | null {
  if (!f || groups.length === 0) return f;
  const hidden = new Set(GROUPS.filter((g) => groups.includes(g)).flatMap((g) => JOINT_GROUPS[g]));
  const cover = (ls: PoseFrame['world']) =>
    ls.map((l, i) => (hidden.has(i) ? { ...l, visibility: GUESSED } : l));
  return { ...f, world: cover(f.world), image: cover(f.image) };
}
