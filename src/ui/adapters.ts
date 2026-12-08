/**
 * The seam between the views and the engine (workout, journal) and device (camera, sound)
 * modules: the app's singletons and the few compositions the views share.
 */
import type { SessionSummary } from '../analysis/coach';
import { createCuePlayer } from '../device/audio';
import type { CuePlayer } from '../device/types';
import { hideJoints } from '../demo/hide';
import { programmeAt, programmeOf, PROGRAMMES } from '../demo/synth';
import { dayKey, Journal, type NewSession } from '../store/journal';
import { CameraSource } from '../vision/camera';
import { DemoSource } from '../vision/demo';
import type { FrameSource, FrameSourceError } from '../vision/source';
import { countsReps, type Exercise, type PoseFrame } from '../vision/types';
import { bestKernel, type Kernel } from '../kernel';
import { buildProgram, COUNTDOWN_S } from '../workout/program';
import { Runner } from '../workout/runner';
import { totalsOf } from '../workout/totals';
import { COUNTS_REPS, type Block, type Routine } from '../workout/types';

export const journal = new Journal();

let player: CuePlayer | null = null;
/** The one cue player of the page, created lazily. */
export function cues(): CuePlayer {
  player ??= createCuePlayer();
  return player;
}

/** The routine the person saved (or the default one built from their settings). */
export function currentRoutine(): Routine {
  const all = journal.routines();
  return all.find((r) => r.id === 'default') ?? all[0];
}

/** A run of the saved routine, or of one exercise with the person's settings. */
export function newRunner(spec: { routine: Routine } | { exercise: Exercise }): Runner {
  if ('routine' in spec) {
    const phases = buildProgram({ routine: spec.routine }, { countdownS: COUNTDOWN_S });
    return new Runner(phases, { routineId: spec.routine.id });
  }
  const phases = buildProgram(
    { exercise: spec.exercise, settings: journal.settings },
    { countdownS: COUNTDOWN_S },
  );
  return new Runner(phases);
}

/** The training page's own state next to the runner's draft: where frames come from. */
export interface UiMeta {
  mode: 'routine' | 'single';
  ex?: Exercise;
  src: 'camera' | 'demo' | 'none';
  demo?: string;
}

const META_KEY = 'boxer.draft.ui.v1';
export const saveMeta = (m: UiMeta): void => localStorage.setItem(META_KEY, JSON.stringify(m));
export function loadMeta(): UiMeta | null {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null') as UiMeta | null;
    return m && (m.mode === 'routine' || m.mode === 'single') ? m : null;
  } catch {
    return null;
  }
}
export const clearMeta = (): void => localStorage.removeItem(META_KEY);

/** The journal record of a session the camera (or the demo athlete) recognised by itself. */
export function sessionFromSummary(
  s: SessionSummary,
  meta: { source: 'camera' | 'demo'; startedAt: Date; id?: string },
): NewSession {
  const block: Block = {
    exercise: s.exercise,
    sets: 1,
    workMs: countsReps(s.exercise) ? null : Math.round(s.durationMs),
    restMs: 0,
    reps: COUNTS_REPS.includes(s.exercise) ? s.count : null,
    detail: s.detail,
    ...(Object.keys(s.faults).length ? { faults: s.faults as Record<string, number> } : {}),
  };
  return {
    id: meta.id ?? crypto.randomUUID(),
    startedAt: meta.startedAt.toISOString(),
    day: dayKey(meta.startedAt),
    source: meta.source,
    blocks: [block],
    totals: totalsOf([block]),
  };
}

/** The camera with the pose model; `smooth` is the pose kernel's One Euro filter. `?speed=` below
 *  1 says the picture is a slowed film (the tests' fake camera): its frames are timed in the
 *  movement's own time. */
export function cameraSource(
  video: HTMLVideoElement,
  smooth?: (frame: PoseFrame) => PoseFrame,
  onError?: (error: FrameSourceError) => void,
  speed = 1,
): CameraSource {
  const assetBase = import.meta.env.BASE_URL;
  return new CameraSource({ video, assetBase, facingMode: 'user', smooth, onError, speed });
}

/** The pose kernel: Rust compiled to WebAssembly, or its TypeScript twin when that fails. */
export function poseKernel(): Promise<{ kernel: Kernel; fallback: string | null }> {
  return bestKernel(`${import.meta.env.BASE_URL}wasm/boxer_kernel.wasm`);
}

export const DEMO_NAMES = Object.keys(PROGRAMMES);

/** The demo athlete; `?speed=` in the address plays it faster (tests, impatient visitors) and
 *  still samples it 30 times a second of movement, `?fps=` is the rate of the camera it stands
 *  in for (a slow phone: the quality gate's notices), and `?hide=ankles` keeps joints out of
 *  the camera's sight. */
export function demoSource(name: string, speed = 1, hide: string[] = [], fps?: number):
  FrameSource {
  const programme = programmeOf(name);
  return new DemoSource((t) => hideJoints(programmeAt(programme, t), hide), { speed, fps });
}

/** Sound preferences kept next to the journal. */
export interface SoundPrefs {
  muted: boolean;
  speech: boolean;
}
const SOUND_KEY = 'boxer.sound.v1';
export function soundPrefs(): SoundPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(SOUND_KEY) ?? '{}') as Partial<SoundPrefs>;
    return { muted: p.muted === true, speech: p.speech !== false };
  } catch {
    return { muted: false, speech: true };
  }
}
export function setSoundPrefs(p: SoundPrefs): void {
  localStorage.setItem(SOUND_KEY, JSON.stringify(p));
  cues().muted = p.muted;
}
