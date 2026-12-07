// The functional face of the scenario format: small functions that build the same plain,
// immutable nodes a JSON file holds. Nothing here evaluates anything, and nothing a builder
// returns carries a function, so every built scenario serialises and parses back to itself.
import { parseScenario } from './engine';
import {
  SCENARIO_SCHEMA, type AthleteSpec, type MotionNode, type ObserverSpec, type Params, type Role,
  type Scenario,
} from './schema';

const node = <T extends MotionNode>(n: T): T => Object.freeze(n);

/** An athlete with every unspecified field at its default (right-handed, orthodox). */
export function athlete(p: Partial<Omit<AthleteSpec, 'proportions'>> & {
  proportions?: Partial<AthleteSpec['proportions']>;
} = {}): Partial<AthleteSpec> {
  return Object.freeze({ ...p }) as Partial<AthleteSpec>;
}

/** A registered motion by id, e.g. `motion('boxing/hook', { hand: 'rear' })`. */
export const motion = (id: string, params: Params = {}): MotionNode =>
  node({ op: 'motion', id, params: Object.freeze({ ...params }) });

type Opt<T> = Partial<T> & Record<string, string | number | undefined>;
const clean = (p: object): Params => Object.fromEntries(Object.entries(p)
  .filter(([, x]) => x !== undefined)) as Params;
const boxing = (id: string) => (p: Opt<{ hand: Role; ms: number }> = {}): MotionNode =>
  motion(`boxing/${id}`, clean(p));

export const jab = boxing('jab');
export const cross = boxing('cross');
export const hook = boxing('hook');
export const uppercut = boxing('uppercut');
export const bodyHook = boxing('bodyHook');
export const bodyUppercut = boxing('bodyUppercut');
export const overhand = boxing('overhand');
export const bodyJab = boxing('bodyJab');
export const bodyCross = boxing('bodyCross');
export const parry = boxing('parry');
export const block = boxing('block');
export const duck = boxing('duck');
export const slip = (p: Opt<{ toward: Role; ms: number }> = {}) => motion('boxing/slip', clean(p));
export const weave = (p: Opt<{ toward: Role; ms: number }> = {}) =>
  motion('boxing/weave', clean(p));
const footwork = (id: string) => (p: Opt<{ ms: number }> = {}): MotionNode =>
  motion(`footwork/${id}`, clean(p));
/** Moves of the feet; `to` is the way they go, `foot` the one a pivot turns on. */
export const step = footwork('step');
export const shuffle = footwork('shuffle');
export const angleStep = footwork('angleStep');
export const circle = footwork('circle');
export const pendulum = footwork('pendulum');
export const switchStance = footwork('switchStance');
export const pivot = footwork('pivot');
export const guard = (ms: number, p: Opt<{ form: string; lean: string }> = {}) =>
  motion('boxing/guard', clean({ ...p, ms }));
export const idle = (ms: number) => motion('body/idle', { ms });
export const absent = (ms: number) => motion('body/absent', { ms });
export const pushup = (p: Opt<{ ms: number; depth: string; hips: string }> = {}) =>
  motion('exercise/pushup', clean(p));
export const squat = (p: Opt<{ ms: number; depth: string }> = {}) =>
  motion('exercise/squat', clean(p));
export const lunge = (p: Opt<{ ms: number; front: string; form: string }> = {}) =>
  motion('exercise/lunge', clean(p));
export const jack = (p: Opt<{ ms: number; form: string }> = {}) =>
  motion('exercise/jumpingJack', clean(p));
export const plank = (ms: number, p: Opt<{ arms: string; hips: string }> = {}) =>
  motion('exercise/plank', clean({ ...p, ms }));
export const armCircle = (p: Opt<{ ms: number; direction: string; style: string }> = {}) =>
  motion('exercise/armCircle', clean(p));

/** Children one after another; the duration is the sum of theirs. */
export const sequence = (...children: MotionNode[]): MotionNode =>
  node({ op: 'sequence', children: Object.freeze([...children]) });
export const seq = sequence;
/** Children at once from the same start: disjoint arms compose, the torso adds up. */
export const parallel = (...children: MotionNode[]): MotionNode =>
  node({ op: 'parallel', children: Object.freeze([...children]) });
/** `count` times, back to back. */
export const repeat = (count: number, child: MotionNode): MotionNode =>
  node({ op: 'repeat', count, child });
/** The child over and over for exactly `ms`, the last time cut where `ms` ends. */
export const loop = (ms: number, child: MotionNode): MotionNode => node({ op: 'loop', ms, child });
/** Nothing active for `ms`: the athlete rests (in guard, or standing). */
export const delay = (ms: number): MotionNode => node({ op: 'delay', ms });
/** Faster (factor > 1) or slower: the duration and every action's time divided by `factor`. */
export const timeScale = (factor: number, child: MotionNode): MotionNode =>
  node({ op: 'timeScale', factor, child });
/** As done by the anatomically mirrored athlete: left and right swapped. */
export const mirror = (child: MotionNode): MotionNode => node({ op: 'mirror', child });
/** The whole pose turned about the vertical axis through the hips. */
export const transform = (t: { yaw: number }, child: MotionNode): MotionNode =>
  node({ op: 'transform', yaw: t.yaw, child });
/** `weight` of the way from `a` to `b`, joint by joint; both last equally long. */
export const blend = (weight: number, a: MotionNode, b: MotionNode): MotionNode =>
  node({ op: 'blend', weight, children: Object.freeze([a, b]) as unknown as [MotionNode,
    MotionNode] });

/** A complete, validated scenario: every default filled in, frozen. Throws a ScenarioError. */
export function defineScenario(s: {
  motion: MotionNode;
  athlete?: Partial<AthleteSpec>;
  seed?: number;
  id?: string;
  loop?: boolean;
  observer?: Partial<ObserverSpec>;
}): Scenario {
  return parseScenario({ schema: SCENARIO_SCHEMA, ...s });
}

/** The scenario as JSON text, two-space indented. */
export const serialiseScenario = (s: Scenario): string => `${JSON.stringify(s, null, 2)}\n`;
