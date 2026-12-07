// The Synthetic Athlete Engine, public API (docs/athlete.md):
//   scenario  (schema.ts, build.ts)  declared: athlete + motion tree + seed + observer
//   engine    (engine.ts)            derived ground truth: compile once, sample any time
//   observer  (observe.ts)           simulated observation, then the app's own PoseFrame
// It imports nothing from the recognisers, the coach or the UI (tests/unit/athlete.test.ts
// proves it), so what it generates is never decided by what is recognised.
export {
  ATHLETE_DEFAULTS, canonical, compile, ENGINE_VERSION, MAX_ACTIONS, MAX_DURATION_MS,
  OBSERVER_DEFAULTS, parseScenario, sample, scenarioTime, type CompiledScenario,
  type GroundTruthFrame, type TruthAction,
} from './engine';
export {
  absent, angleStep, armCircle, athlete, blend, block, bodyCross, bodyHook, bodyJab, bodyUppercut,
  circle, cross, defineScenario, delay, duck, guard, hook, idle, jab, jack, loop, lunge, mirror,
  motion, overhand, parallel, parry, pendulum, pivot, plank, pushup, repeat, seq, sequence,
  serialiseScenario, shuffle, slip, squat, step, switchStance, timeScale, transform, uppercut,
  weave,
} from './build';
export {
  defaultObserver, hashNoise, legacyObserver, observe, resolveJoint, toPoseFrame,
  type ObservationFrame, type ObservationQuality,
} from './observe';
export { MOTIONS, type MotionDef, type ParamSpec } from './motions';
export {
  OBSERVER_SCHEMA, SCENARIO_SCHEMA, ScenarioError, type AthleteSpec, type Diagnostic,
  type MotionNode, type ObserverSpec, type Role, type Scenario, type Stance,
} from './schema';
export { FOOT_NAMES, JOINT_NAMES, type FootName, type JointName } from './skeleton';
