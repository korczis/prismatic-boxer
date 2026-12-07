// The observer: what a virtual camera and pose model report of the true pose. It adds the
// sensor's faults (jitter, squeezed depth, hidden joints, lost frames, a picture that crops the
// body) and never touches the motion: a hidden wrist here is not a dropped guard there. Its
// output is a simulated observation, not a MediaPipe inference: `quality.synthetic` says so.
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame } from '../vision/types';
import type { GroundTruthFrame } from './engine';
import { OBSERVER_DEFAULTS } from './engine';
import { OBSERVER_SCHEMA, type JointRef, type ObserverSpec } from './schema';
import { LANDMARK_NAMES, type LandmarkName } from './skeleton';

export interface ObservationQuality {
  /** Always true: these landmarks were simulated, not inferred from a picture. */
  synthetic: true;
  observer: typeof OBSERVER_SCHEMA;
  /** The frame was lost: the camera delivered nothing. */
  dropped: boolean;
  /** Modelled joints reported with visibility below 0.5. */
  hidden: LandmarkName[];
}

/** What the virtual sensor reported at one time. */
export interface ObservationFrame {
  t: number;
  present: boolean;
  world: Landmark[];
  image: Landmark[];
  quality: ObservationQuality;
}

/** Observer settings with every unspecified one at its default. */
export const defaultObserver = (over: Partial<ObserverSpec> = {}): ObserverSpec =>
  ({ ...OBSERVER_DEFAULTS, ...over });

/** The observer the demo athlete always had: the seedless sin hash, 4 mm of jitter. */
export const legacyObserver = (over: Partial<ObserverSpec> = {}): ObserverSpec =>
  defaultObserver({ noise: 'sin/v1', ...over });

/** The seedless hash the demo athlete always used, in [-0.5, 0.5). */
function sinNoise(t: number, k: number): number {
  const s = Math.sin(t * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
}

function fmix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Integer-keyed noise in [-0.5, 0.5): seed, time (to the microsecond) and channel. */
export function hashNoise(seed: number, t: number, k: number): number {
  const time = Math.round(t * 1000) | 0;
  const h = fmix((fmix(fmix(seed ^ 0x9e3779b9) ^ time) + Math.imul(k, 0x27d4eb2f)) | 0);
  return h / 4294967296 - 0.5;
}

/** A pinhole camera sees nothing nearer than this (m), nor behind itself. */
const NEAR = 0.1;

/** The anatomical joint a reference names, for an athlete leading with `lead`. */
export function resolveJoint(ref: JointRef, lead: 'left' | 'right'): LandmarkName {
  const m = /^(lead|rear)(Wrist|Elbow|Shoulder)$/.exec(ref);
  if (!m) return ref as LandmarkName;
  const left = (m[1] === 'lead') === (lead === 'left');
  return `${left ? 'l' : 'r'}${m[2]}` as LandmarkName;
}

const NAME_OF: Record<number, LandmarkName> = Object.fromEntries(
  LANDMARK_NAMES.map((n) => [LM[n], n]));

/**
 * The observation of a ground-truth frame. `seed` keys the `hash/v1` noise; `stamp` is the time
 * the frame carries and keys the noise too (the scenario time unless the caller restamps it).
 * Pure: the same truth, observer, seed and stamp give the same observation.
 */
export function observe(
  truth: GroundTruthFrame, o: ObserverSpec = defaultObserver(), seed = 0, stamp = truth.t,
): ObservationFrame {
  const noise = o.noise === 'sin/v1' ? (k: number) => sinNoise(stamp, k)
    : (k: number) => hashNoise(seed, stamp, k);
  const quality: ObservationQuality = { synthetic: true, observer: OBSERVER_SCHEMA,
    dropped: false, hidden: [] };
  if (!truth.present) return { t: stamp, present: false, world: [], image: [], quality };
  if (o.dropout > 0 && noise(5000) + 0.5 < o.dropout) {
    return { t: stamp, present: true, world: [], image: [], quality: { ...quality,
      dropped: true } };
  }
  const occluded = new Map<LandmarkName, number>();
  for (const x of o.occlude) {
    if (truth.t >= (x.from ?? 0) && truth.t < (x.to ?? Infinity)) {
      occluded.set(resolveJoint(x.joint, truth.lead), x.visibility);
    }
  }
  const j = truth.joints;
  const hip = { x: (j.lHip.x + j.rHip.x) * 0.5, y: (j.lHip.y + j.rHip.y) * 0.5,
    z: (j.lHip.z * o.depth + j.rHip.z * o.depth) * 0.5 };
  const world: Landmark[] = [];
  const image: Landmark[] = [];
  const hipZ = (j.lHip.z + j.rHip.z) * 0.5;
  const { cx, cy, scale, distance } = o.camera;
  for (let i = 0; i < LANDMARK_COUNT; i++) {
    const name = j[NAME_OF[i]] && NAME_OF[i];
    // Landmarks the pose does not model are reported at the nose, barely visible.
    const p = j[name ?? 'nose']!;
    let visibility = name ? Math.min(o.visibility, truth.exposure[name]) : o.unmodelled;
    if (name && occluded.has(name)) visibility = occluded.get(name)!;
    const n = (k: number) => noise(i * 3 + k) * o.jitter;
    const w = { x: p.x - hip.x + n(0), y: p.y - hip.y + n(1), z: p.z * o.depth - hip.z + n(2) };
    const m = (k: number) => (o.imageJitter > 0 ? noise(1000 + i * 3 + k) * o.imageJitter : 0);
    const lift = i >= LM.lAnkle ? truth.footLift : truth.lift;
    let k = scale;
    let across = w.x;
    if (distance !== undefined) {
      const away = distance + truth.travel.z + p.z - hipZ;
      if (away < NEAR) visibility = 0;
      k = (scale * distance) / Math.max(NEAR, away);
      across += truth.travel.x;
    }
    const x = cx + across * k + m(0);
    const y = cy + (w.y + lift) * k + m(1);
    if (o.crop && (x < 0 || x > 1 || y < 0 || y > 1)) visibility = 0;
    if (name && visibility < 0.5) quality.hidden.push(name);
    world.push({ ...w, visibility });
    image.push({ x, y, z: w.z, visibility });
  }
  return { t: stamp, present: true, world, image, quality };
}

/** The observation as the frame the analysers read; null when nobody was seen or the frame was
 *  lost. */
export function toPoseFrame(o: ObservationFrame): PoseFrame | null {
  if (!o.present || o.quality.dropped) return null;
  return { t: o.t, world: o.world, image: o.image };
}
