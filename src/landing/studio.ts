// The laboratory's scenario panel: an athlete and a motion the visitor configures, built as a
// scenario of the Synthetic Athlete Engine (src/athlete), seen by its observer and run through
// the app's coach (src/replay/synthetic.ts). Everything here is a pure function of the
// parameters; src/landing/studio-ui.ts plays it, keeps the parameters in the address and draws.
import {
  armCircle, athlete, bodyHook, bodyUppercut, compile, cross, defaultObserver, defineScenario,
  delay, guard, hook, idle, jab, jack, lunge, observe, parseScenario, plank, pushup, repeat,
  sample, seq, serialiseScenario, slip, squat, timeScale, toPoseFrame, uppercut, weave,
  type CompiledScenario, type MotionNode, type ObserverSpec, type Scenario, type Stance, type TruthAction,
} from '../athlete';
import {
  compareScenario, MATCH_SLACK_MS, type Comparison, type Recognised,
} from '../replay/synthetic';
import type { PoseFrame } from '../vision/types';

/** The combinations and exercises the panel offers; each is one repetition of a motion tree. */
export const PRESETS = [
  { id: '1-2-3', label: 'Direkt, zadní, hák', exercise: false,
    node: () => seq(jab(), guard(250), cross(), guard(350), hook({ hand: 'lead' }), guard(700)) },
  { id: '1-2', label: 'Direkt a zadní', exercise: false,
    node: () => seq(jab(), guard(250), cross(), guard(900)) },
  { id: '1-2-3-2', label: 'Direkt, zadní, hák, zadní', exercise: false,
    node: () => seq(jab(), guard(250), cross(), guard(350), hook({ hand: 'lead' }), guard(300),
      cross(), guard(700)) },
  { id: 'body', label: 'Na tělo', exercise: false,
    node: () => seq(bodyHook({ hand: 'lead' }), guard(600), bodyUppercut({ hand: 'rear' }),
      guard(900)) },
  { id: 'defence', label: 'Úhyb a kontra', exercise: false,
    node: () => seq(slip({ toward: 'lead' }), cross(), guard(400), weave({ toward: 'rear' }),
      guard(300, { lean: 'rear' }), uppercut({ hand: 'lead' }), guard(700)) },
  { id: 'pushups', label: 'Kliky', exercise: true, node: () => pushup() },
  { id: 'squats', label: 'Dřepy', exercise: true, node: () => squat() },
  { id: 'lunges', label: 'Výpady', exercise: true,
    node: () => seq(lunge({ front: 'left' }), lunge({ front: 'right' })) },
  { id: 'jacks', label: 'Panáky', exercise: true, node: () => jack() },
  // Separate holds with a rest between them: each counts its own whole seconds.
  { id: 'plank', label: 'Plank', exercise: true, node: () => seq(plank(6000), idle(1000)) },
  { id: 'circles', label: 'Kroužení pažemi', exercise: true, node: () => armCircle() },
] as const;
export type PresetId = (typeof PRESETS)[number]['id'];

export const OCCLUSIONS = ['none', 'leadWrist', 'rearWrist'] as const;
export type Occlusion = (typeof OCCLUSIONS)[number];

export interface StudioParams {
  preset: PresetId;
  stance: Stance;
  reps: number;
  /** Tempo against the preset's own (the engine's timeScale). */
  speed: number;
  seed: number;
  /** Extra camera jitter, centimetres peak to peak. */
  noise: number;
  occlude: Occlusion;
  /** Share of frames the camera loses, per cent. */
  dropout: number;
}

export const STUDIO_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export const REPS_MAX = 10;
export const NOISE_MAX_CM = 3;
export const DROPOUT_MAX = 50;
export const STUDIO_DEFAULTS: StudioParams = { preset: '1-2-3', stance: 'orthodox', reps: 3,
  speed: 1, seed: 1885281454, noise: 0, occlude: 'none', dropout: 0 };
/** The query keys the panel owns, beside the laboratory's own. */
export const STUDIO_KEYS = ['preset', 'stance', 'reps', 'tempo', 'seed', 'jitter', 'occlude',
  'dropout', 'scenario'] as const;

const int = (x: string | null, min: number, max: number, d: number): number => {
  const n = Number(x);
  return x !== null && Number.isInteger(n) && n >= min && n <= max ? n : d;
};

/** The panel's parameters from a query string, every unknown or invalid one at its default. */
export function readStudio(search: string): StudioParams {
  const q = new URLSearchParams(search);
  const d = STUDIO_DEFAULTS;
  const preset = PRESETS.find((p) => p.id === q.get('preset'))?.id ?? d.preset;
  const speed = Number(q.get('tempo'));
  const noise = Number(q.get('jitter'));
  return {
    preset,
    stance: q.get('stance') === 'southpaw' ? 'southpaw' : 'orthodox',
    reps: int(q.get('reps'), 1, REPS_MAX, d.reps),
    speed: (STUDIO_SPEEDS as readonly number[]).includes(speed) ? speed : d.speed,
    seed: int(q.get('seed'), 0, 0xffffffff, d.seed),
    noise: q.has('jitter') && noise >= 0 && noise <= NOISE_MAX_CM && (noise * 2) % 1 === 0
      ? noise : d.noise,
    occlude: OCCLUSIONS.find((o) => o === q.get('occlude')) ?? d.occlude,
    dropout: int(q.get('dropout'), 0, DROPOUT_MAX, d.dropout),
  };
}

/** The query with the panel's parameters (and an imported scenario) set, keeping the rest. */
export function writeStudio(search: string, p: StudioParams, custom: Scenario | null): string {
  const q = new URLSearchParams(search);
  for (const k of STUDIO_KEYS) q.delete(k);
  // The presets stay beside an imported scenario, so leaving it returns to them.
  q.set('preset', p.preset);
  q.set('stance', p.stance);
  q.set('reps', String(p.reps));
  q.set('tempo', String(p.speed));
  q.set('seed', String(p.seed));
  q.set('jitter', String(p.noise));
  q.set('occlude', p.occlude);
  q.set('dropout', String(p.dropout));
  if (custom) q.set('scenario', encodeScenario(custom));
  return `?${q.toString()}`;
}

/** A scenario as URL-safe base64 of its JSON, and back (null when it is not one). */
export function encodeScenario(s: Scenario): string {
  const bytes = new TextEncoder().encode(JSON.stringify(s));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeScenario(text: string | null): Scenario | null {
  if (!text) return null;
  try {
    const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return parseScenario(JSON.parse(json));
  } catch {
    return null;
  }
}

/** The observer the panel's camera settings describe. */
export const studioObserver = (p: StudioParams): Partial<ObserverSpec> => ({
  jitter: 0.004 + p.noise / 100,
  dropout: p.dropout / 100,
  occlude: p.occlude === 'none' ? [] : [{ joint: p.occlude, visibility: 0.05 }],
});

/** The scenario the parameters describe: a lead-in, the preset `reps` times, at a tempo. */
export function studioScenario(p: StudioParams): Scenario {
  const preset = PRESETS.find((x) => x.id === p.preset)!;
  const lead: MotionNode = preset.exercise ? idle(1000) : delay(1000);
  return defineScenario({
    id: `lab-${p.preset}`,
    seed: p.seed,
    athlete: athlete({ stance: p.stance, handedness: p.stance === 'orthodox' ? 'right' : 'left',
      rest: preset.exercise ? 'stand' : 'guard' }),
    motion: seq(lead, timeScale(p.speed, repeat(p.reps, preset.node()))),
    observer: studioObserver(p),
  });
}

/** One run of a scenario: compiled, observed at 30 fps and recognised, ready to play. */
export interface StudioRun {
  compiled: CompiledScenario;
  comparison: Comparison;
  json: string;
}

export function runStudio(s: Scenario): StudioRun {
  const compiled = compile(s);
  return { compiled, comparison: compareScenario(compiled), json: serialiseScenario(s) };
}

const CLEAN = defaultObserver({ jitter: 0, visibility: 1, unmodelled: 0 });

/** What the panel shows at time t: the true pose, the observed one, and both stories. */
export interface StudioFrame {
  truth: PoseFrame | null;
  observed: PoseFrame | null;
  dropped: boolean;
  hidden: number;
  doing: TruthAction[];
  recognised: Recognised[];
  matched: number;
  missed: number;
}

export function studioFrame(r: StudioRun, t: number): StudioFrame {
  const c = r.compiled;
  const at = Math.min(Math.max(0, t), c.duration - 1e-6);
  const g = sample(c, at);
  const o = observe(g, c.scenario.observer, c.scenario.seed);
  const cmp = r.comparison;
  return {
    truth: toPoseFrame(observe(g, CLEAN, 0)),
    observed: toPoseFrame(o),
    dropped: o.quality.dropped,
    hidden: o.quality.hidden.length,
    doing: [...g.actions],
    recognised: cmp.recognised.filter((x) => x.t <= at),
    matched: cmp.matched.filter((m) => m.recognised.t <= at).length,
    // A true action is missed once its window has closed without a match.
    missed: cmp.missed.filter((a) => a.end + MATCH_SLACK_MS <= at).length,
  };
}
