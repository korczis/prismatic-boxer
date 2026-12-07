// What the background may cost on this device and for this person: the decision is pure, so the
// unit tests can hold every branch; src/ambient/index.ts reads the environment into it.

export type Mode = 'live' | 'still' | 'css' | 'off';
export type Tier = 'full' | 'lite';
export type Reason =
  | 'ok' | 'user-off' | 'reduced-motion' | 'save-data' | 'low-end' | 'slow' | 'busy' | 'error';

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

/** The layer's own work per frame may average this much before it steps down a tier. */
export const FRAME_BUDGET_MS = 4;
/**
 * With no touch, pointer, key or scroll (and no live pose) for this long, the animation rests
 * until the next one: a page nobody looks at should not spend a battery.
 */
export const IDLE_MS = 30_000;
/** Frames measured before the average is trusted. */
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
 * A page that is itself heavy (the training view runs the pose model and live charts) leaves
 * the main thread to its own work: a full-tier animation takes the lite tier there.
 */
export function lighten(p: Plan): Plan {
  return p.mode === 'live' && p.tier === 'full' ? plan('live', 'lite', 'busy') : p;
}

/**
 * After a measured run: the full tier steps down to lite when its frames cost more than the
 * budget, and lite steps down to a still. Null keeps the plan.
 */
export function degrade(current: Plan, avgMs: number, frames: number): Plan | null {
  if (current.mode !== 'live' || frames < MEASURE_FRAMES || avgMs <= FRAME_BUDGET_MS) return null;
  return current.tier === 'full' ? plan('live', 'lite', 'slow') : plan('still', 'lite', 'slow');
}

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
  'busy': `Trénink sám vytěžuje procesor (model pózy, grafy), proto pozadí běží úsporně: `
    + `${tierText('lite')}.`,
  'slow': 'Snímky byly na tomto zařízení příliš drahé, proto pozadí přešlo na úspornější režim.',
  'error': 'Kreslení selhalo, proto se pozadí vypnulo. Aplikace běží dál beze změny.',
};
