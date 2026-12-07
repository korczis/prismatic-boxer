// The motion engine: validate a scenario, compile it once into an immutable tree with every
// duration, channel and action resolved, then evaluate any time of it independently of every
// other (random access, no state carried between calls). The stance, which each foot move takes
// over from the one before, is carried through the tree at compile time, never while sampling.
// Time is milliseconds; every interval is half-open, [start, end): at a shared boundary the
// later child is the one active.
import type { Vec } from '../analysis/geometry';
import { add, scale } from '../analysis/geometry';
import type { Exercise } from '../vision/types';
import {
  arms, IDLE, legs, MOTIONS, posture, type ActionSpec, type BodyPose, type LayerMotion,
  type MotionContext, type MotionDef, type Torso,
} from './motions';
import {
  MOTION_OPS, SCENARIO_SCHEMA, ScenarioError, type AnatomicalSide, type AthleteSpec,
  type Diagnostic, type MotionNode, type ObserverSpec, type Params, type Role, type Scenario,
} from './schema';
import {
  armGeometry, FOREARM, LANDMARK_NAMES, MIRROR_OF, RAD, SKELETONS, UPPER_ARM, v,
  type ArmGeometry, type FootName, type JointMap, type JointName, type LandmarkName, type SideSign,
} from './skeleton';
import { leadOf, standing, type Stand } from './stance';
import { LM } from '../vision/types';

/** The longest scenario the engine compiles (ms), and the most actions it enumerates. */
export const MAX_DURATION_MS = 3_600_000;
export const MAX_ACTIONS = 100_000;
/** The engine's version: part of a scenario's identity, with the scenario's own hash. /2: a
 *  boxing stance has heels and toes, and its feet stay on the floor when the body ducks. */
export const ENGINE_VERSION = 'boxer.athlete/2';

/** One action the athlete performs, in scenario time: the ground truth, known by construction. */
export interface TruthAction {
  at: number;
  end: number;
  motion: string;
  action: string;
  exercise: Exercise | null;
  role: Role | null;
  hand: AnatomicalSide | null;
  /** The foot a move of the feet is done by: the one that sets off first, the planted one of a
   *  pivot; null when both go at once, and for everything that is no footwork. */
  foot: AnatomicalSide | null;
  /** When a person labelling it counts it (ms), or null when it is not counted. */
  countAt: number | null;
  /** Where in the motion tree it comes from (a JSON pointer). */
  path: string;
  /** Its share of a blended pose, 1 outside any blend. */
  weight: number;
}

/** What the model actually did at one time: never what any sensor or recogniser said. */
export interface GroundTruthFrame {
  t: number;
  present: boolean;
  /** The thirteen modelled joints (m), camera-oriented: x right, y down, z away; in a boxing
   *  stance the heels and toes too. They are the body's own: `travel` places it in the room. */
  joints: Readonly<Record<JointName, Vec> & Partial<Record<FootName, Vec>>>;
  /** How far the feet have carried the body through the room (m): x to the athlete's left, z
   *  away from the camera. */
  travel: Readonly<{ x: number; z: number }>;
  /** How far the whole body sits lower in the picture (m): bent knees, a duck, a weave. */
  lift: number;
  /** The same for the ankles, heels and toes: a boxing stance keeps them on the floor. */
  footLift: number;
  /** How much of each joint the body itself leaves in view (1 everywhere it is not hidden). */
  exposure: Readonly<Record<LandmarkName, number>>;
  /** The anatomical side that leads at t: the athlete's stance, as switched so far. */
  lead: AnatomicalSide;
  /** The actions under way at t. */
  actions: readonly TruthAction[];
}

type Ctx = MotionContext;

/** A compiled node: its duration, the channels it owns, the stance it starts from and leaves
 *  (the same object when nothing in it moves the feet) and how to route time into it. */
type CNode = { dur: number; channels: ReadonlySet<string>; path: string; from: Stand;
  end: Stand } & (
  | { op: 'motion'; def: MotionDef; params: Params; ctx: Ctx }
  | { op: 'sequence'; children: CNode[]; starts: number[] }
  | { op: 'repeat'; count: number; child: CNode; rounds: CNode[] }
  | { op: 'loop'; child: CNode; rounds: CNode[] }
  | { op: 'delay' }
  | { op: 'parallel'; children: CNode[] }
  | { op: 'timeScale'; factor: number; child: CNode }
  | { op: 'mirror'; child: CNode }
  | { op: 'transform'; yaw: number; child: CNode }
  | { op: 'blend'; weight: number; children: [CNode, CNode] });

/** A scenario ready to sample: immutable, with its identity and its ground-truth actions. */
export interface CompiledScenario {
  readonly scenario: Scenario;
  readonly duration: number;
  /** FNV-1a of the canonical scenario and the engine version: equal scenarios, equal hash. */
  readonly hash: string;
  readonly actions: readonly TruthAction[];
  readonly root: unknown;
}

// ---- validation and normalisation -----------------------------------------------------------

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

class Checker {
  readonly out: Diagnostic[] = [];
  /** Nodes compiled so far: bounds the unrolling of repeated footwork. */
  nodes = 0;
  fail(path: string, code: Diagnostic['code'], message: string): void {
    this.out.push({ path, code, message });
  }
  keys(path: string, o: Record<string, unknown>, allowed: readonly string[]): void {
    for (const k of Object.keys(o)) {
      if (!allowed.includes(k)) this.fail(`${path}/${k}`, 'schema', `unknown field "${k}"`);
    }
  }
  num(path: string, x: unknown, min: number, max: number, integer = false): number {
    if (!finite(x)) {
      this.fail(path, 'type', `must be a finite number, not ${JSON.stringify(x) ?? String(x)}`);
      return min;
    }
    if (x < min || x > max || (integer && !Number.isInteger(x))) {
      this.fail(path, 'range', `must be ${integer ? 'an integer ' : ''}in [${min}, ${max}], `
        + `not ${x}`);
    }
    return x;
  }
  pick<T extends string>(path: string, x: unknown, values: readonly T[]): T {
    if (typeof x !== 'string' || !values.includes(x as T)) {
      this.fail(path, 'type', `must be one of ${values.join(', ')}, not ${JSON.stringify(x)}`);
      return values[0];
    }
    return x as T;
  }
}

export const ATHLETE_DEFAULTS: AthleteSpec = {
  id: 'athlete', skeleton: 'humanoid33', handedness: 'right', stance: 'orthodox',
  proportions: { upperArm: UPPER_ARM, forearm: FOREARM }, rest: 'guard',
};

/** The observer of a decent phone camera running a pose model. */
export const OBSERVER_DEFAULTS: ObserverSpec = {
  noise: 'hash/v1', jitter: 0.004, imageJitter: 0, depth: 1, visibility: 0.95, unmodelled: 0.1,
  occlude: [], dropout: 0, camera: { cx: 0.5, cy: 0.52, scale: 0.45 }, crop: false,
};

function athleteOf(c: Checker, x: unknown): AthleteSpec {
  if (x === undefined) return ATHLETE_DEFAULTS;
  if (!isObj(x)) {
    c.fail('/athlete', 'type', 'must be an object');
    return ATHLETE_DEFAULTS;
  }
  c.keys('/athlete', x, ['id', 'skeleton', 'handedness', 'stance', 'proportions', 'rest']);
  const handedness = x.handedness === undefined ? 'right'
    : c.pick('/athlete/handedness', x.handedness, ['left', 'right'] as const);
  const p = isObj(x.proportions) ? x.proportions : {};
  if (x.proportions !== undefined) c.keys('/athlete/proportions', p, ['upperArm', 'forearm']);
  const id = x.id ?? ATHLETE_DEFAULTS.id;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) {
    c.fail('/athlete/id', 'type', 'must be a string of 1 to 64 characters');
  }
  return {
    id: String(id),
    skeleton: x.skeleton === undefined ? 'humanoid33'
      : c.pick('/athlete/skeleton', x.skeleton, SKELETONS),
    handedness,
    // The usual stance of the stronger hand: a right-hander leads with the left.
    stance: x.stance === undefined ? (handedness === 'right' ? 'orthodox' : 'southpaw')
      : c.pick('/athlete/stance', x.stance, ['orthodox', 'southpaw'] as const),
    proportions: {
      upperArm: p.upperArm === undefined ? UPPER_ARM
        : c.num('/athlete/proportions/upperArm', p.upperArm, 0.15, 0.45),
      forearm: p.forearm === undefined ? FOREARM
        : c.num('/athlete/proportions/forearm', p.forearm, 0.15, 0.45),
    },
    rest: x.rest === undefined ? 'guard'
      : c.pick('/athlete/rest', x.rest, ['guard', 'stand'] as const),
  };
}

const JOINT_REFS = [...LANDMARK_NAMES, ...(['lead', 'rear'] as const).flatMap((r) =>
  ['Wrist', 'Elbow', 'Shoulder'].map((j) => `${r}${j}`))];

function observerOf(c: Checker, x: unknown): ObserverSpec {
  if (x === undefined) return OBSERVER_DEFAULTS;
  if (!isObj(x)) {
    c.fail('/observer', 'type', 'must be an object');
    return OBSERVER_DEFAULTS;
  }
  const d = OBSERVER_DEFAULTS;
  c.keys('/observer', x, Object.keys(d));
  const num = (k: keyof ObserverSpec, min: number, max: number) =>
    (x[k] === undefined ? d[k] as number : c.num(`/observer/${k}`, x[k], min, max));
  const cam = isObj(x.camera) ? x.camera : {};
  if (x.camera !== undefined) c.keys('/observer/camera', cam, ['cx', 'cy', 'scale',
    'distance']);
  const occ = x.occlude === undefined ? [] : Array.isArray(x.occlude) ? x.occlude : null;
  if (!occ) c.fail('/observer/occlude', 'type', 'must be an array');
  return {
    noise: x.noise === undefined ? d.noise
      : c.pick('/observer/noise', x.noise, ['hash/v1', 'sin/v1'] as const),
    jitter: num('jitter', 0, 0.5),
    imageJitter: num('imageJitter', 0, 0.5),
    depth: num('depth', 0, 1),
    visibility: num('visibility', 0, 1),
    unmodelled: num('unmodelled', 0, 1),
    occlude: (occ ?? []).map((o, i) => {
      const at = `/observer/occlude/${i}`;
      const r = isObj(o) ? o : {};
      if (!isObj(o)) c.fail(at, 'type', 'must be an object');
      c.keys(at, r, ['joint', 'visibility', 'from', 'to']);
      return {
        joint: c.pick(`${at}/joint`, r.joint, JOINT_REFS) as ObserverSpec['occlude'][0]['joint'],
        visibility: r.visibility === undefined ? 0.05 : c.num(`${at}/visibility`, r.visibility,
          0, 1),
        ...(r.from === undefined ? {} : { from: c.num(`${at}/from`, r.from, 0, MAX_DURATION_MS) }),
        ...(r.to === undefined ? {} : { to: c.num(`${at}/to`, r.to, 0, MAX_DURATION_MS) }),
      };
    }),
    dropout: num('dropout', 0, 1),
    camera: {
      cx: cam.cx === undefined ? d.camera.cx : c.num('/observer/camera/cx', cam.cx, -2, 3),
      cy: cam.cy === undefined ? d.camera.cy : c.num('/observer/camera/cy', cam.cy, -2, 3),
      scale: cam.scale === undefined ? d.camera.scale
        : c.num('/observer/camera/scale', cam.scale, 0.01, 5),
      // Absent unless given, so that a scenario written before it existed stays what it was.
      ...(cam.distance === undefined ? {}
        : { distance: c.num('/observer/camera/distance', cam.distance, 0.5, 50) }),
    },
    crop: x.crop === undefined ? d.crop : x.crop === true,
  };
}

function nodeOf(c: Checker, x: unknown, path: string): MotionNode {
  const dummy: MotionNode = { op: 'delay', ms: 1 };
  if (!isObj(x)) {
    c.fail(path, 'type', 'a motion node must be an object');
    return dummy;
  }
  if (!MOTION_OPS.includes(x.op as MotionNode['op'])) {
    c.fail(`${path}/op`, 'unknown-op', `unknown operator ${JSON.stringify(x.op)}; known: `
      + MOTION_OPS.join(', '));
    return dummy;
  }
  const kids = (k: string, min: number, max = Infinity): MotionNode[] => {
    const xs = x[k];
    if (!Array.isArray(xs)) {
      c.fail(`${path}/${k}`, 'type', 'must be an array of motion nodes');
      return [];
    }
    if (xs.length < min || xs.length > max) {
      c.fail(`${path}/${k}`, 'count', max === min ? `must hold exactly ${min} nodes`
        : `must hold at least ${min} node${min === 1 ? '' : 's'}`);
    }
    return xs.map((y, i) => nodeOf(c, y, `${path}/${k}/${i}`));
  };
  const child = () => nodeOf(c, x.child, `${path}/child`);
  switch (x.op as MotionNode['op']) {
    case 'motion': {
      c.keys(path, x, ['op', 'id', 'params']);
      const def = MOTIONS[x.id as string];
      if (typeof x.id !== 'string' || !def) {
        c.fail(`${path}/id`, 'unknown-motion', `unknown motion ${JSON.stringify(x.id)}; known: `
          + Object.keys(MOTIONS).join(', '));
        return dummy;
      }
      const given = x.params === undefined ? {} : isObj(x.params) ? x.params : null;
      if (!given) c.fail(`${path}/params`, 'type', 'must be an object');
      const params: Record<string, string | number> = {};
      for (const k of Object.keys(given ?? {})) {
        if (!def.params[k]) {
          c.fail(`${path}/params/${k}`, 'param', `${def.id} has no parameter "${k}"; it has `
            + (Object.keys(def.params).join(', ') || 'none'));
        }
      }
      for (const [k, spec] of Object.entries(def.params)) {
        const val = given?.[k];
        const at = `${path}/params/${k}`;
        if (val === undefined) params[k] = spec.default;
        else if (spec.kind === 'enum') {
          if (!spec.values.includes(val as string)) {
            c.fail(at, 'param', `${def.id}: ${k} must be one of ${spec.values.join(', ')}, not `
              + JSON.stringify(val));
          }
          params[k] = val as string;
        } else params[k] = c.num(at, val, spec.min, spec.max, spec.integer);
      }
      return { op: 'motion', id: def.id, params };
    }
    case 'sequence':
      c.keys(path, x, ['op', 'children']);
      return { op: 'sequence', children: kids('children', 1) };
    case 'parallel':
      c.keys(path, x, ['op', 'children']);
      return { op: 'parallel', children: kids('children', 1) };
    case 'blend': {
      c.keys(path, x, ['op', 'weight', 'children']);
      const k = kids('children', 2, 2);
      return { op: 'blend', weight: c.num(`${path}/weight`, x.weight, 0, 1),
        children: [k[0] ?? dummy, k[1] ?? dummy] };
    }
    case 'repeat':
      c.keys(path, x, ['op', 'count', 'child']);
      if (finite(x.count) && (x.count < 1 || !Number.isInteger(x.count))) {
        c.fail(`${path}/count`, 'count', `a repeat count is a positive integer, not ${x.count}`);
        return { op: 'repeat', count: 1, child: child() };
      }
      return { op: 'repeat', count: c.num(`${path}/count`, x.count, 1, 100000, true),
        child: child() };
    case 'loop':
      c.keys(path, x, ['op', 'ms', 'child']);
      return { op: 'loop', ms: c.num(`${path}/ms`, x.ms, 1, MAX_DURATION_MS), child: child() };
    case 'delay':
      c.keys(path, x, ['op', 'ms']);
      return { op: 'delay', ms: c.num(`${path}/ms`, x.ms, 1, MAX_DURATION_MS) };
    case 'timeScale':
      c.keys(path, x, ['op', 'factor', 'child']);
      return { op: 'timeScale', factor: c.num(`${path}/factor`, x.factor, 0.05, 20),
        child: child() };
    case 'mirror':
      c.keys(path, x, ['op', 'child']);
      return { op: 'mirror', child: child() };
    case 'transform':
      c.keys(path, x, ['op', 'yaw', 'child']);
      return { op: 'transform', yaw: c.num(`${path}/yaw`, x.yaw, -180, 180), child: child() };
  }
}

/**
 * A scenario from untrusted JSON (or a builder's output), checked against boxer.scenario/v1 and
 * completed with every default, so that its serialisation states everything it means. Throws a
 * ScenarioError listing every problem; nothing invalid is quietly replaced.
 */
export function parseScenario(x: unknown): Scenario {
  const c = new Checker();
  if (!isObj(x)) throw new ScenarioError([{ path: '', code: 'type', message: 'a scenario is an '
    + 'object' }]);
  c.keys('', x, ['schema', 'id', 'seed', 'loop', 'athlete', 'motion', 'observer']);
  if (x.schema !== SCENARIO_SCHEMA) {
    c.fail('/schema', 'schema', `must be "${SCENARIO_SCHEMA}", not ${JSON.stringify(x.schema)}`);
  }
  const id = x.id ?? 'scenario';
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) {
    c.fail('/id', 'type', 'must be a string of 1 to 64 characters');
  }
  const scenario: Scenario = {
    schema: SCENARIO_SCHEMA,
    id: String(id),
    seed: x.seed === undefined ? 0 : c.num('/seed', x.seed, 0, 0xffffffff, true),
    loop: x.loop === true,
    athlete: athleteOf(c, x.athlete),
    motion: x.motion === undefined
      ? (c.fail('/motion', 'schema', 'a scenario needs a motion'), { op: 'delay', ms: 1 })
      : nodeOf(c, x.motion, '/motion'),
    observer: observerOf(c, x.observer),
  };
  if (x.loop !== undefined && typeof x.loop !== 'boolean') {
    c.fail('/loop', 'type', 'must be true or false');
  }
  if (c.out.length) throw new ScenarioError(c.out);
  return deepFreeze(scenario);
}

// ---- compilation ------------------------------------------------------------------------------

const BODY = 'body';
/** Shared by every boxing layer: their turns, head offsets and drops add up. */
const TORSO = 'torso';
/** Owned by what moves the feet, and by a switch of stance: lead and rear change meaning under
 *  it, so nothing else that moves may share its time. */
const FEET = 'feet';
const STANCE = 'stance';
const ARM = (side: SideSign) => (side > 0 ? 'arm.left' : 'arm.right');

function compileNode(
  c: Checker, n: MotionNode, arm: ArmGeometry, from: Stand, path: string,
): CNode {
  c.nodes += 1;
  const still = { path, from, end: from };
  switch (n.op) {
    case 'motion': {
      const def = MOTIONS[n.id];
      const params = n.params ?? {};
      const ctx: Ctx = { lead: leadOf(from), arm };
      const end = def.kind === 'layer' && def.step ? def.step(params, from, 1) : from;
      const channels = new Set(def.kind === 'body' ? [BODY]
        : [TORSO, ...def.arms(params, ctx).map(ARM), ...(end === from ? [] : [FEET]),
          ...(leadOf(end) === ctx.lead ? [] : [STANCE])]);
      return { op: 'motion', def, params, ctx, dur: def.duration(params), channels, path, from,
        end };
    }
    case 'delay':
      return { op: 'delay', dur: n.ms, channels: new Set(), ...still };
    case 'sequence': {
      const starts: number[] = [];
      let at = 0;
      let end = from;
      const children = n.children.map((x, i) => {
        const k = compileNode(c, x, arm, end, `${path}/children/${i}`);
        starts.push(at);
        at += k.dur;
        end = k.end;
        return k;
      });
      return { op: 'sequence', children, starts, dur: at, channels: union(children), path, from,
        end };
    }
    case 'parallel': {
      const children = n.children.map((x, i) =>
        compileNode(c, x, arm, from, `${path}/children/${i}`));
      // Disjoint arms compose and the torso adds up; a whole body, or a switch of stance, shares
      // with nothing.
      const owner = new Map<string, string>();
      for (const k of children) {
        for (const ch of k.channels) {
          const clash = ch === BODY || ch === STANCE ? [...owner.keys()]
            : [...(ch === TORSO ? [] : [ch]), BODY, STANCE].filter((o) => owner.has(o));
          for (const other of clash) {
            c.fail(k.path, 'channel-conflict', `${describe(k)} needs "${ch}", which `
              + `${owner.get(other)} already owns in this parallel; give them different arms or `
              + 'put them in a sequence');
          }
        }
        for (const ch of k.channels) if (!owner.has(ch)) owner.set(ch, describe(k));
      }
      return { op: 'parallel', children, dur: Math.max(...children.map((k) => k.dur)),
        channels: union(children), path, from, end: mover(children)?.end ?? from };
    }
    case 'repeat': {
      const rounds = compileRounds(c, n.child, arm, from, path, () => n.count);
      const child = rounds[0];
      return { op: 'repeat', count: n.count, child, rounds, dur: child.dur * n.count,
        channels: child.channels, path, from, end: rounds[rounds.length - 1].end };
    }
    case 'loop': {
      const rounds = compileRounds(c, n.child, arm, from, path, (dur) => Math.ceil(n.ms / dur));
      const child = rounds[0];
      // The last round is cut where the loop ends, and leaves the feet where they got to.
      const end = standAt(rounds[rounds.length - 1], n.ms - (rounds.length - 1) * child.dur);
      return { op: 'loop', child, rounds, dur: n.ms, channels: child.channels, path, from, end };
    }
    case 'timeScale': {
      const child = compileNode(c, n.child, arm, from, `${path}/child`);
      return { op: 'timeScale', factor: n.factor, child, dur: child.dur / n.factor,
        channels: child.channels, path, from, end: child.end };
    }
    case 'mirror':
    case 'transform': {
      // Both act on a whole evaluated pose, so they own the whole body.
      const child = compileNode(c, n.child, arm, from, `${path}/child`);
      const channels = new Set([BODY]);
      const k: CNode = n.op === 'mirror'
        ? { op: 'mirror', child, dur: child.dur, channels, ...still }
        : { op: 'transform', yaw: n.yaw, child, dur: child.dur, channels, ...still };
      return child.end === from ? k : { ...k, end: through(k, child.end) };
    }
    case 'blend': {
      const children = n.children.map((x, i) =>
        compileNode(c, x, arm, from, `${path}/children/${i}`)) as [CNode, CNode];
      if (children[0].dur !== children[1].dur) {
        c.fail(path, 'blend', `a blend needs two motions of one duration, not ${children[0].dur} `
          + `and ${children[1].dur} ms`);
      }
      for (const k of children) {
        if (hasAbsent(k)) c.fail(k.path, 'blend', 'nobody is there to blend (body/absent)');
        if (k.end !== from) {
          c.fail(k.path, 'blend', 'a blend cannot move the feet: they would be in two places');
        }
      }
      return { op: 'blend', weight: n.weight, children, dur: children[0].dur,
        channels: new Set([BODY]), ...still };
    }
  }
}

/**
 * The rounds of a repeat or a loop. One compiled child serves them all while the feet stay put;
 * a child that moves them is compiled again for each round, from where the last one ended.
 */
function compileRounds(
  c: Checker, child: MotionNode, arm: ArmGeometry, from: Stand, path: string,
  count: (dur: number) => number,
): CNode[] {
  const rounds = [compileNode(c, child, arm, from, `${path}/child`)];
  if (rounds[0].end === from) return rounds;
  const n = count(rounds[0].dur);
  while (rounds.length < n && !c.out.length) {
    if (c.nodes > MAX_ACTIONS) {
      throw new ScenarioError([{ path, code: 'too-large', message: 'repeats its footwork into '
        + `more than ${MAX_ACTIONS} motions` }]);
    }
    rounds.push(compileNode(c, child, arm, rounds[rounds.length - 1].end, `${path}/child`));
  }
  return rounds;
}

/** The one child of a parallel that moves the feet: compile time allows no second. */
const mover = (children: CNode[]): CNode | undefined => children.find((k) => k.end !== k.from);
const round = (n: CNode & { rounds: CNode[] }, i: number): CNode =>
  n.rounds[Math.min(i, n.rounds.length - 1)];

/** The stance `t` into a node: where it started, plus the foot move under way. */
function standAt(n: CNode, t: number): Stand {
  if (n.end === n.from) return n.from;
  if (t >= n.dur) return n.end;
  switch (n.op) {
    case 'motion':
      return (n.def as LayerMotion).step!(n.params, n.from, t / n.dur);
    case 'parallel':
      return standAt(mover(n.children)!, t);
    case 'mirror':
    case 'transform':
      return through(n, standAt(n.child, t));
    default:
      return standAt(...route(n, t));
  }
}

/** A stance inside a mirror or a transform as the room sees it: what the body travelled since
 *  the node began is mirrored or turned as the pose is. */
function through(n: CNode, st: Stand): Stand {
  const { x, z } = n.from;
  const dx = st.x - x;
  const dz = st.z - z;
  if (n.op !== 'transform') return { ...st, x: x - dx };
  const a = n.yaw * RAD;
  return { ...st, x: x + dx * Math.cos(a) - dz * Math.sin(a),
    z: z + dx * Math.sin(a) + dz * Math.cos(a) };
}

const union = (xs: CNode[]): Set<string> => new Set(xs.flatMap((x) => [...x.channels]));
const describe = (k: CNode): string => (k.op === 'motion' ? `${k.def.id} at ${k.path}`
  : `the ${k.op} at ${k.path}`);
const hasAbsent = (k: CNode): boolean => (k.op === 'motion' ? k.def.id === 'body/absent'
  : 'child' in k ? hasAbsent(k.child) : 'children' in k ? k.children.some(hasAbsent) : false);

/** Every action of a node, from `at`, time stretched by `k`, cut at `until`. */
function collectActions(
  n: CNode, at: number, k: number, until: number, mirrored: boolean, weight: number,
  out: TruthAction[],
): void {
  if (at >= until) return;
  if (out.length > MAX_ACTIONS) throw new ScenarioError([{ path: n.path, code: 'too-large',
    message: `more than ${MAX_ACTIONS} actions` }]);
  switch (n.op) {
    case 'motion':
      for (const a of n.def.actions(n.params, n.ctx, k)) push(n, a, at, k, until, mirrored, weight,
        out);
      return;
    case 'delay':
      return;
    case 'sequence':
      n.children.forEach((c, i) => collectActions(c, at + n.starts[i] / k, k, until, mirrored,
        weight, out));
      return;
    case 'parallel':
      for (const c of n.children) collectActions(c, at, k, Math.min(until, at + c.dur / k),
        mirrored, weight, out);
      return;
    case 'repeat':
      for (let i = 0; i < n.count && at + (i * n.child.dur) / k < until; i++) {
        collectActions(round(n, i), at + (i * n.child.dur) / k, k, until, mirrored, weight, out);
      }
      return;
    case 'loop': {
      const end = Math.min(until, at + n.dur / k);
      for (let i = 0; at + (i * n.child.dur) / k < end; i++) {
        collectActions(round(n, i), at + (i * n.child.dur) / k, k, end, mirrored, weight, out);
      }
      return;
    }
    case 'timeScale':
      collectActions(n.child, at, k * n.factor, until, mirrored, weight, out);
      return;
    case 'mirror':
      collectActions(n.child, at, k, until, !mirrored, weight, out);
      return;
    case 'transform':
      collectActions(n.child, at, k, until, mirrored, weight, out);
      return;
    case 'blend':
      collectActions(n.children[0], at, k, until, mirrored, weight * (1 - n.weight), out);
      collectActions(n.children[1], at, k, until, mirrored, weight * n.weight, out);
  }
}

function push(
  n: CNode & { op: 'motion' }, a: ActionSpec, at: number, k: number, until: number,
  mirrored: boolean, weight: number, out: TruthAction[],
): void {
  const start = at + a.at / k;
  if (start >= until) return;
  const side = a.side === null ? null : (mirrored ? -a.side : a.side) > 0 ? 'left' : 'right';
  const countAt = a.countAt === null ? null : at + a.countAt / k;
  out.push({
    at: start,
    end: Math.min(until, start + a.dur / k),
    motion: n.def.id,
    action: (mirrored && a.mirrored) || a.action,
    exercise: n.def.exercise,
    role: a.role,
    hand: a.limb === 'foot' ? null : side,
    foot: a.limb === 'foot' ? side : null,
    countAt: countAt !== null && countAt <= until && weight >= 0.5 ? countAt : null,
    path: n.path,
    weight,
  });
}

/** A scenario compiled for sampling. Throws a ScenarioError for anything invalid. */
export function compile(source: Scenario | unknown): CompiledScenario {
  const scenario = parseScenario(source);
  const c = new Checker();
  const a = scenario.athlete;
  const arm = armGeometry(a.proportions.upperArm, a.proportions.forearm);
  const root = compileNode(c, scenario.motion, arm, standing(a.stance === 'orthodox' ? 1 : -1),
    '/motion');
  if (root.dur > MAX_DURATION_MS) {
    c.fail('/motion', 'too-large', `lasts ${root.dur} ms, more than ${MAX_DURATION_MS}`);
  }
  if (c.out.length) throw new ScenarioError(c.out);
  const actions: TruthAction[] = [];
  collectActions(root, 0, 1, root.dur, false, 1, actions);
  actions.sort((x, y) => x.at - y.at);
  return deepFreeze({
    scenario,
    duration: root.dur,
    hash: fnv1a(`${ENGINE_VERSION}\n${canonical(scenario)}`),
    actions,
    root: Object.assign(root, { arm }),
  });
}

// ---- evaluation -------------------------------------------------------------------------------

/** The time of the scenario `t` names: wrapped when it loops, refused when outside it. */
export function scenarioTime(c: CompiledScenario, t: number): number {
  if (!Number.isFinite(t)) throw new RangeError(`time must be a finite number, not ${t}`);
  if (t < 0) throw new RangeError(`time ${t} is before the scenario starts`);
  if (t < c.duration) return t;
  if (c.scenario.loop) return t % c.duration;
  throw new RangeError(`time ${t} is past the scenario's end (${c.duration} ms)`);
}

/** The ground truth at time `t` (ms). A pure function of the compiled scenario and `t`. */
export function sample(c: CompiledScenario, t: number): GroundTruthFrame {
  const local = scenarioTime(c, t);
  const root = c.root as CNode & { arm: ArmGeometry };
  const st = standAt(root, local);
  const lead = leadOf(st);
  const pose = evalPose(root, local, { st, ctx: { lead, arm: root.arm },
    rest: c.scenario.athlete.rest, follow: root.end !== root.from });
  const joints = {} as Record<LandmarkName, Vec>;
  const exposure = {} as Record<LandmarkName, number>;
  for (const name of LANDMARK_NAMES) {
    const id = LM[name];
    const p = pose.joints[id];
    if (p) joints[name] = p;
    exposure[name] = pose.exposure[id] ?? 1;
  }
  return {
    t: local,
    present: pose.present,
    joints,
    travel: { x: st.x, z: st.z },
    lift: pose.lift,
    footLift: pose.footLift,
    exposure,
    lead: lead > 0 ? 'left' : 'right',
    actions: activeAt(c.actions, local),
  };
}

/** Actions under way at t: started at or before it, not yet ended. */
function activeAt(xs: readonly TruthAction[], t: number): TruthAction[] {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid].at <= t) lo = mid + 1;
    else hi = mid;
  }
  const out: TruthAction[] = [];
  for (let i = 0; i < lo; i++) if (xs[i].end > t) out.push(xs[i]);
  return out;
}

/** Leaves active at `t` below a node whose arms compose (no whole body below it). */
function layers(n: CNode, t: number, out: Array<{ n: CNode & { op: 'motion' }; t: number }>) {
  switch (n.op) {
    case 'motion':
      out.push({ n, t });
      return;
    case 'parallel':
      for (const k of n.children) if (t < k.dur) layers(k, t, out);
      return;
    case 'delay':
      return;
    default: {
      const [k, local] = route(n, t);
      layers(k, local, out);
    }
  }
}

/** The child of a time-routing node active at `t`, and the time inside it. */
function route(n: CNode, t: number): [CNode, number] {
  switch (n.op) {
    case 'sequence': {
      let i = n.starts.length - 1;
      while (n.starts[i] > t) i--;
      return [n.children[i], t - n.starts[i]];
    }
    case 'repeat':
    case 'loop': {
      const local = t % n.child.dur;
      return [round(n, Math.round((t - local) / n.child.dur)), local];
    }
    case 'timeScale':
      return [n.child, Math.min(t * n.factor, n.child.dur * (1 - Number.EPSILON))];
    // untested-begin: only routing nodes reach here; the engine's own invariant
    default:
      throw new Error(`${n.op} does not route time`);
    // untested-end
  }
}

/** What one sample knows of the athlete: the stance at its time, the side that leads, what
 *  resting means, and whether the knees follow the feet (they do in a scenario with footwork). */
interface Now {
  st: Stand;
  ctx: Ctx;
  rest: AthleteSpec['rest'];
  follow: boolean;
}

function evalPose(n: CNode, t: number, now: Now): BodyPose {
  if (n.op === 'motion' && n.def.kind === 'body') return faced(n.def.pose(n.params, t, n.ctx), now);
  if (n.op === 'mirror') return mirror(evalPose(n.child, t, now));
  if (n.op === 'transform') return turn(evalPose(n.child, t, now), n.yaw);
  if (n.op === 'blend') {
    return blend(evalPose(n.children[0], t, now), evalPose(n.children[1], t, now), n.weight);
  }
  if (!n.channels.has(BODY)) {
    const active: Array<{ n: CNode & { op: 'motion' }; t: number }> = [];
    layers(n, t, active);
    if (!active.length) return restPose(now);
    return guardPose(now, active);
  }
  if (n.op === 'parallel') {
    // Compile time guarantees a whole-body child shares this parallel with nothing that moves.
    const k = n.children.find((x) => x.channels.has(BODY) && t < x.dur);
    return k ? evalPose(k, t, now) : restPose(now);
  }
  const [k, local] = route(n, t);
  return evalPose(k, local, now);
}

/** A pose turned as far as the feet have turned the body. */
const faced = (p: BodyPose, { st }: Now): BodyPose => (st.turn === 0 ? p : turn(p, -st.turn));

/** What the athlete does while nothing is active. */
const restPose = (now: Now): BodyPose => (now.rest === 'stand'
  ? faced(IDLE.pose({ ms: 1 }, 0, now.ctx), now) : guardPose(now, []));

/** The guard posture with the active boxing layers composed onto it. */
function guardPose(now: Now, active: Array<{ n: CNode & { op: 'motion' }; t: number }>): BodyPose {
  const torso: Torso = { yaw: 0, head: v(0, 0, 0), lift: 0, sloppy: false };
  const prog = active.map(({ n, t }) => ({ n, k: t / n.dur }));
  for (const { n, k } of prog) {
    if (n.def.kind !== 'layer') continue; // untested: compile keeps bodies out of a composition
    const d = n.def.torso(n.params, k, n.ctx);
    torso.yaw += d.yaw ?? 0;
    if (d.head) torso.head = add(torso.head, d.head);
    torso.lift += d.lift ?? 0;
    torso.sloppy ||= d.sloppy ?? false;
  }
  const { joints, posture: p } = posture(now.st, torso);
  const wrists: Partial<Record<SideSign, [Vec, Vec]>> = {};
  for (const { n, k } of prog) {
    if (n.def.kind !== 'layer') continue; // untested: compile keeps bodies out of a composition
    for (const side of n.def.arms(n.params, n.ctx)) {
      wrists[side] = n.def.wrist(n.params, k, side, p, n.ctx);
    }
  }
  arms(now.ctx, joints, p, wrists);
  const pose = faced({ present: true, joints, lift: torso.lift, footLift: 0, exposure: {} }, now);
  legs(pose.joints, now.st, now.follow);
  return pose;
}

/** The pose of the anatomically mirrored athlete: x reflected, left and right swapped. */
function mirror(p: BodyPose): BodyPose {
  const joints: JointMap = {};
  const exposure: Partial<Record<number, number>> = {};
  for (const [id, q] of Object.entries(p.joints)) {
    joints[MIRROR_OF[Number(id)]] = v(-q!.x, q!.y, q!.z);
  }
  for (const [id, e] of Object.entries(p.exposure)) exposure[MIRROR_OF[Number(id)]] = e;
  return { ...p, joints, exposure };
}

/** The pose turned by `deg` about the vertical axis through the hips (seen from above,
 *  positive turns the athlete's left shoulder away from the camera). */
function turn(p: BodyPose, deg: number): BodyPose {
  if (!p.present) return p;
  const a = deg * RAD;
  const hip = scale(add(p.joints[LM.lHip]!, p.joints[LM.rHip]!), 0.5);
  const joints: JointMap = {};
  for (const [id, q] of Object.entries(p.joints)) {
    const x = q!.x - hip.x;
    const z = q!.z - hip.z;
    joints[Number(id)] = v(hip.x + x * Math.cos(a) - z * Math.sin(a), q!.y,
      hip.z + x * Math.sin(a) + z * Math.cos(a));
  }
  return { ...p, joints };
}

/** Joint-wise interpolation of two poses: segment lengths are not kept between them. */
function blend(a: BodyPose, b: BodyPose, w: number): BodyPose {
  const ids = LANDMARK_NAMES.map((name) => LM[name]).filter((id) => a.joints[id] && b.joints[id]);
  const at = (p: Vec, q: Vec): Vec => v(p.x + (q.x - p.x) * w, p.y + (q.y - p.y) * w,
    p.z + (q.z - p.z) * w);
  const seen = (pose: BodyPose, id: number) => pose.exposure[id] ?? 1;
  return {
    present: true,
    joints: Object.fromEntries(ids.map((id) => [id, at(a.joints[id]!, b.joints[id]!)])),
    lift: a.lift + (b.lift - a.lift) * w,
    footLift: a.footLift + (b.footLift - a.footLift) * w,
    exposure: Object.fromEntries(ids.map((id) => [id, seen(a, id) + (seen(b, id) - seen(a, id))
      * w])),
  };
}

// ---- identity ---------------------------------------------------------------------------------

/** JSON with object keys sorted: one text for one meaning. */
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(',')}]`;
  if (isObj(x)) {
    return `{${Object.keys(x).sort().filter((k) => x[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
  }
  return JSON.stringify(x);
}

/** FNV-1a, 32 bits, as 8 hex digits: an identity, not a security property. */
export function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function deepFreeze<T>(x: T): T {
  if (typeof x === 'object' && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const val of Object.values(x as object)) deepFreeze(val);
  }
  return x;
}
