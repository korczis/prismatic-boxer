// What the background may cost on this device and for this person: the decision is pure, so the
// unit tests can hold every branch; src/ambient/index.ts reads the environment into it.

export type Mode = 'live' | 'still' | 'css' | 'off';
export type Tier = 'full' | 'lite';
export type Reason =
  | 'ok' | 'user-off' | 'reduced-motion' | 'save-data' | 'low-end' | 'slow' | 'busy' | 'pose'
  | 'missing' | 'error';

/** What of the page's own needs the device: nothing, a 3D view, or the recognition of a pose. */
export type Busy = 'no' | '3d' | 'pose';

export interface Env {
  /** The person's choice in the settings. */
  enabled: boolean;
  reducedMotion: boolean;
  saveData: boolean;
  /** navigator.hardwareConcurrency, when the browser tells. */
  cores?: number;
  /** navigator.deviceMemory in GB, when the browser tells. */
  memoryGb?: number;
}

export interface Plan {
  mode: Mode;
  tier: Tier;
  /** Canvas pixels per CSS pixel. */
  scale: number;
  /** Frame-rate cap. */
  fps: number;
  particles: number;
  /** CSS blur over the upscaled canvas, in CSS pixels. */
  blurPx: number;
  reason: Reason;
}

/** A device with at most this many cores, or this much memory, gets the lite tier. */
export const LOW_CORES = 2;
export const LOW_MEMORY_GB = 2;

export const TIERS: Record<Tier, Pick<Plan, 'scale' | 'fps' | 'particles' | 'blurPx'>> = {
  full: { scale: 1 / 4, fps: 30, particles: 220, blurPx: 10 },
  lite: { scale: 1 / 8, fps: 20, particles: 90, blurPx: 0 },
};

/** The layer's own work per frame may take this much (the median) before it steps down a tier. */
export const FRAME_BUDGET_MS = 4;
/**
 * Frames this many times further apart than the tier asks also step it down: the blur is the
 * compositor's work, which the sketch's own clock cannot see.
 */
export const LATE_FACTOR = 2;
/** The first frames are not measured: they compile the sketch and fill its caches. */
export const WARMUP_FRAMES = 10;
/**
 * With no touch, pointer, key or scroll for this long, the animation rests
 * until the next one: a page nobody looks at should not spend a battery.
 */
export const IDLE_MS = 30_000;
/** The median is taken over this many latest frames, and trusted once there are as many. */
export const MEASURE_FRAMES = 45;

const plan = (mode: Mode, tier: Tier, reason: Reason): Plan => ({ mode, tier, ...TIERS[tier],
  reason });

export function decide(env: Env): Plan {
  if (!env.enabled) return plan('off', 'lite', 'user-off');
  // Save-data: the animation's code is not downloaded at all; CSS paints a still.
  if (env.saveData) return plan('css', 'lite', 'save-data');
  const low = (env.cores !== undefined && env.cores <= LOW_CORES)
    || (env.memoryGb !== undefined && env.memoryGb <= LOW_MEMORY_GB);
  if (env.reducedMotion) return plan('still', low ? 'lite' : 'full', 'reduced-motion');
  return low ? plan('live', 'lite', 'low-end') : plan('live', 'full', 'ok');
}

/**
 * The page's own work outranks decoration (src/ambient/app.ts: busyAt()). Beside a 3D view the
 * animation stands, as one still without the blur. Where a pose is recognised there is no layer
 * at all: even a still is composited again under every frame of the camera.
 */
export function makeWay(p: Plan, busy: Busy): Plan {
  if (busy === 'pose') return plan('off', 'lite', 'pose');
  return busy === '3d' && p.mode === 'live' ? plan('still', 'lite', 'busy') : p;
}

/**
 * After a measured run: the full tier steps down to lite when its frames cost more than the
 * budget or come late, and lite steps down to a still. Null keeps the plan.
 */
export function degrade(current: Plan, m: { costMs: number; gapMs: number; measured: number }):
  Plan | null {
  if (current.mode !== 'live' || m.measured < MEASURE_FRAMES) return null;
  if (m.costMs <= FRAME_BUDGET_MS && m.gapMs <= LATE_FACTOR * 1000 / current.fps) return null;
  return current.tier === 'full' ? plan('live', 'lite', 'slow') : plan('still', 'lite', 'slow');
}

/** The animation's code did not arrive (offline before its first use): CSS paints a still. */
export const missing = (): Plan => plan('css', 'lite', 'missing');

/** How much a plan asks of the device. */
const weight = (p: Plan): number =>
  (p.mode === 'live' ? (p.tier === 'full' ? 4 : 3) : { still: 2, css: 1, off: 0 }[p.mode]);

/** A fresh decision never asks more than what the device has already shown it can do. */
export const limit = (p: Plan, learned: Plan | null): Plan =>
  (learned && weight(p) > weight(learned) ? learned : p);

/** Czech: what a tier draws, from its numbers. */
export const tierText = (t: Tier): string => `rozlišení 1/${Math.round(1 / TIERS[t].scale)} `
  + `obrazovky, nejvýš ${TIERS[t].fps} snímků za sekundu, ${TIERS[t].particles} částic`;

/** Czech: what the background does now and why, for the settings. */
export const REASON_TEXT: Record<Reason, string> = {
  'ok': `Běží naplno: ${tierText('full')}.`,
  'user-off': 'Vypnuto v nastavení. Stránka má klidné jednobarevné pozadí.',
  'reduced-motion': 'Systém žádá omezený pohyb, proto se ukáže jen jeden rozmazaný statický '
    + 'snímek.',
  'save-data': 'Prohlížeč šetří data, proto se animace nestahuje a pozadí je jen barevný '
    + 'přechod.',
  'low-end': `Slabší zařízení, proto úsporně: ${tierText('lite')}.`,
  'busy': '3D pohled potřebuje výkon zařízení, proto tu pozadí stojí jako jeden statický snímek.',
  'pose': 'Rozpoznávání pohybu potřebuje celý výkon zařízení, proto je tu pozadí vypnuté.',
  'missing': 'Animace se nestáhla, třeba jsi bez připojení, proto je pozadí jen barevný přechod. '
    + 'Až budeš zase online, zkusí se to znovu.',
  'slow': 'Snímky byly na tomto zařízení příliš drahé nebo chodily pozdě, proto pozadí přešlo na '
    + 'úspornější režim.',
  'error': 'Kreslení selhalo, proto se pozadí vypnulo. Aplikace běží dál beze změny.',
};
