// The state of the page's interactive models in the address, kept apart from the models so the
// page's first script reads it without loading them: the framing check's virtual camera
// (src/landing/viewfinder.ts: ?vf=, ?vz=, ?vx=) and the replay's camera noise
// (src/landing/evidence.ts: ?rnoise=). Each writer keeps every other parameter.
import type { Advice } from '../vision/framing';

export const VIEW_MOTIONS = [
  { id: 'circles', label: 'Točení' },
  { id: 'shadowbox', label: 'Shadowbox' },
  { id: 'pushups', label: 'Kliky' },
] as const;
export type ViewMotion = (typeof VIEW_MOTIONS)[number]['id'];

export interface ViewParams {
  motion: ViewMotion;
  /** Magnification: 1 is the demo athlete's own camera, 2 shows the athlete twice as large. */
  zoom: number;
  /** How far right of the centre the athlete stands on the (mirrored) screen, in its widths. */
  shift: number;
}

export const ZOOM = { min: 0.4, max: 2.4, step: 0.1 } as const;
export const SHIFT = { min: -0.45, max: 0.45, step: 0.05 } as const;
export const VIEW_DEFAULTS: ViewParams = { motion: 'circles', zoom: 0.8, shift: 0 };

/**
 * One-click situations, each a camera the framing check has a known answer for. Lying down the
 * check asks only for the head and the ankles, never for size or centre, so push-ups have their
 * own situations and none for "too far".
 */
export interface Preset {
  id: string;
  label: string;
  expect: Advice;
  motions: readonly ViewMotion[];
  params: Omit<ViewParams, 'motion'>;
}
const STANDING = ['circles', 'shadowbox'] as const;
export const PRESETS: readonly Preset[] = [
  { id: 'ok', label: 'Dobře', expect: 'ok', motions: [...STANDING, 'pushups'],
    params: { zoom: 0.8, shift: 0 } },
  { id: 'close', label: 'Moc blízko', expect: 'back', motions: STANDING,
    params: { zoom: 1.6, shift: 0 } },
  { id: 'far', label: 'Moc daleko', expect: 'closer', motions: STANDING,
    params: { zoom: 0.5, shift: 0 } },
  { id: 'aside', label: 'Mimo střed', expect: 'left', motions: STANDING,
    params: { zoom: 0.7, shift: 0.3 } },
  { id: 'lying-close', label: 'Moc blízko', expect: 'back', motions: ['pushups'],
    params: { zoom: 1.8, shift: 0 } },
  { id: 'lying-cut', label: 'Kotníky mimo', expect: 'back', motions: ['pushups'],
    params: { zoom: 0.8, shift: -0.3 } },
];
/** The situations that apply to a motion. */
export const presetsOf = (m: ViewMotion): Preset[] => PRESETS.filter((p) => p.motions.includes(m));

const isViewMotion = (x: unknown): x is ViewMotion => VIEW_MOTIONS.some((m) => m.id === x);
const clamp = (v: number, r: { min: number; max: number; step: number }) =>
  +Math.min(r.max, Math.max(r.min, Math.round(v / r.step) * r.step)).toFixed(2);

/** The view from a query string, else the defaults. */
export function readView(search: string): ViewParams {
  const q = new URLSearchParams(search);
  const m = q.get('vf');
  const zoom = Number(q.get('vz'));
  const shift = Number(q.get('vx'));
  return {
    motion: isViewMotion(m) ? m : VIEW_DEFAULTS.motion,
    zoom: q.has('vz') && Number.isFinite(zoom) ? clamp(zoom, ZOOM) : VIEW_DEFAULTS.zoom,
    shift: q.has('vx') && Number.isFinite(shift) ? clamp(shift, SHIFT) : VIEW_DEFAULTS.shift,
  };
}

/** The query with the view set, keeping every other parameter. */
export function writeView(search: string, p: ViewParams): string {
  const q = new URLSearchParams(search);
  q.set('vf', p.motion);
  q.set('vz', String(clamp(p.zoom, ZOOM)));
  q.set('vx', String(clamp(p.shift, SHIFT)));
  return `?${q.toString()}`;
}

/** Camera noise (cm, peak to peak on each axis) the visitor may add to the replay, and its step:
 *  far enough that counts change (tests/unit/landing-honest.test.ts holds them). */
export const REPLAY_NOISE_MAX = 10;
export const REPLAY_NOISE_STEP = 1;

/** The replay's noise from `?rnoise=`, clamped to the slider; 0 when absent or invalid. */
export function readReplayNoise(search: string): number {
  const v = Number(new URLSearchParams(search).get('rnoise'));
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(REPLAY_NOISE_MAX, Math.round(v / REPLAY_NOISE_STEP) * REPLAY_NOISE_STEP);
}

/** The query with `rnoise` set (removed at 0), keeping every other parameter. */
export function writeReplayNoise(search: string, noise: number): string {
  const q = new URLSearchParams(search);
  if (noise > 0) q.set('rnoise', String(noise));
  else q.delete('rnoise');
  const s = q.toString();
  return s ? `?${s}` : '';
}

