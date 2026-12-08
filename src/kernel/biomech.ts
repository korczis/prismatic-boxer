import { LANDMARK_COUNT, type PoseFrame } from '../vision/types';

/**
 * The biomechanics kernel's TypeScript twin. The Rust module (crates/kernel/src/biomech.rs) runs
 * in WebAssembly; this file is its fallback and its oracle: every constant, output slot and
 * table row below is mirrored there, a test reads the Rust source to hold both equal, and
 * another runs both on the same jittered frames. What each slot means, how it is shown and how
 * it is derived is the metric table, src/biomech/metrics.ts.
 */

export const JOINTS = LANDMARK_COUNT;
/** Values read per step: 33 world landmarks x (x, y, z), then 33 visibilities. */
export const BIO_INPUTS = 132;
/** Angles of ANGLE_TABLE (src/kernel/index.ts): every pair is (left, right). */
export const ANGLE_COUNT = 10;
export const GRAVITY = 9.80665;
export const DEFAULT_MASS_KG = 75.0;
export const MIN_MASS_KG = 20.0;
export const MAX_MASS_KG = 300.0;
export const VEL_CUTOFF_HZ = 5.0;
export const ACC_CUTOFF_HZ = 3.0;
export const JERK_CUTOFF_HZ = 2.0;
export const VIS_CUTOFF_HZ = 2.0;
export const MAX_GAP_MS = 250.0;
export const SEEN = 0.5;
export const PUNCH_ON = 2.5;
export const PUNCH_OFF = 0.8;
export const PUNCH_REFRACTORY_MS = 200.0;
export const JUMP_SPEED = 12.0;
export const SETTLE_MS = 60.0;
export const SPAN_MS = 25.0;
/**
 * The longest span, as a share of the stroke's duration, whose loss the peak speed is corrected
 * for: a frame's speed is its mean, which misses the peak of a stroke that lasts few frames.
 */
export const SAMPLING_MAX = 0.4;
export const REACH_BACK = 0.6;
export const CHAIN_WINDOW_MS = 400.0;
export const CHAIN_MIN_RATE = 100.0;
export const PEAK_HOLD_MS = 1500.0;
export const PEAK_DECAY = 2.0;
export const REP_RISE_M = 0.08;
export const REP_DROP_M = 0.03;
export const REP_SETTLE_MS = 1000.0;
export const TOP_BAND_M = 0.01;
export const PLANK_RATIO = 1.5;
export const SET_GAP_MS = 6000.0;
export const CADENCE_WEIGHT = 0.3;
export const SWAY_TAU_S = 2.0;
export const MET_TAU_S = 10.0;
export const EFFICIENCY = 0.25;
export const MET_W_PER_KG = 1.163;
export const J_PER_KCAL = 4184.0;
export const CHAIN_RING = 64;
export const RING_COLS = 34;

/** One body segment: from the midpoint of `from` to the midpoint of `to`. */
export interface Segment {
  name: string;
  /** Czech, for the in-app help. */
  label: string;
  from: readonly [number, number];
  to: readonly [number, number];
  /** Share of body mass, %. */
  massPct: number;
  /** Centre of mass from the proximal point, % of the segment's length. */
  comPct: number;
}

/**
 * de Leva (1996), Zatsiorsky-Seluyanov parameters adjusted, male. The pose model has no
 * cervicale, vertex or third metacarpal, so the trunk is his mid-shoulder to mid-hip row (Table
 * 4, alternative endpoints), the head sits at the nose, and the hands and feet at the wrists and
 * ankles. Mirrors SEGMENT_TABLE.
 */
export const SEGMENTS: readonly Segment[] = [
  { name: 'head', label: 'hlava', from: [0, 0], to: [0, 0], massPct: 6.94, comPct: 0 },
  { name: 'trunk', label: 'trup', from: [11, 12], to: [23, 24], massPct: 43.46, comPct: 43.1 },
  { name: 'upperArmLeft', label: 'paže L', from: [11, 11], to: [13, 13], massPct: 2.71,
    comPct: 57.72 },
  { name: 'upperArmRight', label: 'paže P', from: [12, 12], to: [14, 14], massPct: 2.71,
    comPct: 57.72 },
  { name: 'forearmLeft', label: 'předloktí L', from: [13, 13], to: [15, 15], massPct: 1.62,
    comPct: 45.74 },
  { name: 'forearmRight', label: 'předloktí P', from: [14, 14], to: [16, 16], massPct: 1.62,
    comPct: 45.74 },
  { name: 'handLeft', label: 'ruka L', from: [15, 15], to: [15, 15], massPct: 0.61, comPct: 0 },
  { name: 'handRight', label: 'ruka P', from: [16, 16], to: [16, 16], massPct: 0.61, comPct: 0 },
  { name: 'thighLeft', label: 'stehno L', from: [23, 23], to: [25, 25], massPct: 14.16,
    comPct: 40.95 },
  { name: 'thighRight', label: 'stehno P', from: [24, 24], to: [26, 26], massPct: 14.16,
    comPct: 40.95 },
  { name: 'shankLeft', label: 'bérec L', from: [25, 25], to: [27, 27], massPct: 4.33,
    comPct: 44.59 },
  { name: 'shankRight', label: 'bérec P', from: [26, 26], to: [28, 28], massPct: 4.33,
    comPct: 44.59 },
  { name: 'footLeft', label: 'chodidlo L', from: [27, 27], to: [27, 27], massPct: 1.37,
    comPct: 0 },
  { name: 'footRight', label: 'chodidlo P', from: [28, 28], to: [28, 28], massPct: 1.37,
    comPct: 0 },
];

const segment = (name: string) => SEGMENTS.find((s) => s.name === name)!;
const FOREARM = segment('forearmLeft');
const HAND = segment('handLeft');
/** The punching mass, forearm plus hand of one side, % of body mass. */
export const PUNCH_MASS_PCT = FOREARM.massPct + HAND.massPct;

/** The body joints whose confidence is averaged into VIS_MEAN. */
export const BODY_JOINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28] as const;

/** The output buffer, block by block (offsets into the kernel's f32 output). */
export const OUT = {
  VEL: 0,
  ACC: 99,
  SPEED: 198,
  ANGLE: 231,
  OMEGA: 241,
  ALPHA: 251,
  ROM_MIN: 261,
  ROM_MAX: 271,
  VIS: 281,
  KE: 314,
  SCALARS: 328,
} as const;

/** Named scalars, offsets from OUT.SCALARS; a sided one holds the right side at +1. */
export const S = {
  WRIST_SPEED_L: 0,
  PEAK_SPEED_L: 2,
  SESSION_PEAK_L: 4,
  JERK_L: 6,
  PUNCH_COUNT_L: 8,
  PUNCH_SPEED_L: 10,
  PUNCH_FORCE_L: 12,
  PUNCH_ENERGY_L: 14,
  PUNCH_REACH_L: 16,
  RETRACT_MS_L: 18,
  COM_X: 20,
  COM_Y: 21,
  COM_Z: 22,
  COM_HEIGHT: 23,
  SWAY: 24,
  FEET_SEEN: 25,
  TRUNK_ROTATION: 26,
  TRUNK_ROTATION_VEL: 27,
  HIPS_SEEN: 28,
  CHAIN_HIP_MS: 29,
  CHAIN_HIP_OK: 30,
  CHAIN_SHOULDER_MS: 31,
  CHAIN_SHOULDER_OK: 32,
  PUNCH_CADENCE: 33,
  PUNCH_FATIGUE: 34,
  REP_COUNT: 35,
  REP_WORK: 36,
  REP_POWER: 37,
  REP_TEMPO_MS: 38,
  REP_CADENCE: 39,
  REP_FATIGUE: 40,
  PLANK: 41,
  MASS: 42,
  PUNCH_MASS: 43,
  SESSION_PEAK: 44,
  KE_TOTAL: 45,
  MECH_WORK: 46,
  MET: 47,
  KCAL: 48,
  SYM_SPEED: 49,
  SYM_ELBOW_ROM: 50,
  VIS_MEAN: 51,
  STEPS: 52,
  RESETS: 53,
  SESSION_MS: 54,
  JUMPS: 55,
} as const;
export const SCALARS = 56;
export const OUT_LEN = OUT.SCALARS + SCALARS;
/** The absolute offset of a named scalar. */
export const at = (s: number): number => OUT.SCALARS + s;

/** The angles the module tracks: ANGLE_TABLE's rows, (first, vertex, last). */
export const ANGLE_ROWS = [
  [11, 13, 15], [12, 14, 16], [13, 11, 23], [14, 12, 24], [11, 23, 25], [12, 24, 26],
  [23, 25, 27], [24, 26, 28], [11, 23, 27], [12, 24, 28],
] as const;

/** The biomechanics, Rust or TypeScript: one step per frame, read from a typed array. */
export interface Biomech {
  readonly kind: 'wasm' | 'ts';
  /** Steps on a frame's world landmarks; the returned view stays valid until the next call. */
  step(frame: PoseFrame): Float32Array;
  /** The last output, without stepping. */
  readonly out: Float32Array;
  setMass(kg: number): void;
  reset(): void;
}

/** Writes a frame's world coordinates and visibilities into `buf` at `offset` (f32). */
export function packWorld(frame: PoseFrame, buf: Float32Array, offset = 0): void {
  for (let i = 0; i < JOINTS; i++) {
    const l = frame.world[i];
    buf[offset + i * 3] = l?.x ?? Number.NaN;
    buf[offset + i * 3 + 1] = l?.y ?? Number.NaN;
    buf[offset + i * 3 + 2] = l?.z ?? Number.NaN;
    buf[offset + 99 + i] = l?.visibility ?? Number.NaN;
  }
}

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);
const decay = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);

/**
 * A joint's confidence in 0..1 (confidence() in biomech.rs): 0 for a joint without a finite
 * position, or with a confidence that is missing (NaN) or not finite. Unknown is not seen, as
 * the analysers' visibility() reads it.
 */
export const confidence = (placed: boolean, v: number): number =>
  placed && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;

export function wrap180(a: number): number {
  let x = a;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

/** Symmetry index (%): 0 when both sides agree, 200 when one of them is zero. */
export const symmetry = (l: number, r: number): number =>
  (l + r > 0 ? (200 * Math.abs(l - r)) / (l + r) : 0);

/** A least-squares trend over a set: its change over the set as a share of its mean (%). */
export class Trend {
  n = 0;
  sx = 0;
  sy = 0;
  sxy = 0;
  sxx = 0;
  lastT = 0;

  add(t: number, y: number): void {
    if (this.n > 0 && t - this.lastT > SET_GAP_MS) this.clear();
    const x = this.n;
    this.n += 1;
    this.sx += x;
    this.sy += y;
    this.sxy += x * y;
    this.sxx += x * x;
    this.lastT = t;
  }

  clear(): void {
    this.n = this.sx = this.sy = this.sxy = this.sxx = this.lastT = 0;
  }

  percent(): number {
    const d = this.n * this.sxx - this.sx * this.sx;
    if (this.n < 3 || d === 0 || this.sy === 0) return 0;
    const slope = (this.n * this.sxy - this.sx * this.sy) / d;
    return (100 * slope * (this.n - 1)) / (this.sy / this.n);
  }
}

/** An average interval between events, as events per minute. */
export class Cadence {
  last = 0;
  interval = 0;
  seen = false;

  add(t: number): void {
    if (this.seen) {
      const gap = t - this.last;
      if (gap > SET_GAP_MS) this.interval = 0;
      else if (this.interval === 0) this.interval = gap;
      else this.interval += CADENCE_WEIGHT * (gap - this.interval);
    }
    this.last = t;
    this.seen = true;
  }

  clear(): void {
    this.last = this.interval = 0;
    this.seen = false;
  }

  perMinute(): number {
    return this.interval > 0 ? 60000 / this.interval : 0;
  }
}

/** The TypeScript biomechanics: the maths of crates/kernel/src/biomech.rs, f64 with f32 I/O. */
export function createTsBiomech(massKg = DEFAULT_MASS_KG): Biomech {
  const input = new Float32Array(BIO_INPUTS);
  const out = new Float32Array(OUT_LEN);
  const p = new Float64Array(99);
  const x = new Float64Array(99);
  const xSeen = new Float64Array(99);
  const tSeen = new Float64Array(JOINTS);
  const live = new Uint8Array(JOINTS);
  const hiddenT = new Float64Array(JOINTS).fill(-Infinity);
  const ok = new Uint8Array(JOINTS);
  const v = new Float64Array(99);
  const a = new Float64Array(99);
  const vis = new Float64Array(JOINTS);
  const visRaw = new Float64Array(JOINTS);
  const jerk = new Float64Array(6);
  const ang = new Float64Array(ANGLE_COUNT);
  const angNow = new Float64Array(ANGLE_COUNT);
  const omega = new Float64Array(ANGLE_COUNT);
  const alph = new Float64Array(ANGLE_COUNT);
  const angSeen = new Float64Array(ANGLE_COUNT);
  const angT = new Float64Array(ANGLE_COUNT);
  const angLive = new Uint8Array(ANGLE_COUNT);
  const romSeen = new Uint8Array(ANGLE_COUNT);
  const romMin = new Float64Array(ANGLE_COUNT);
  const romMax = new Float64Array(ANGLE_COUNT);
  const com = new Float64Array(3);
  const comMean = new Float64Array(2);
  const ring = new Float64Array(CHAIN_RING * RING_COLS);
  const chain = new Float64Array(4);
  const speed = new Float64Array(2);
  const move = new Float64Array(3);
  const peak = new Float64Array(2);
  const peakT = new Float64Array(2);
  const sidePeak = new Float64Array(2);
  const active = [false, false];
  const retracting = [false, false];
  const blocked = [false, false];
  const onset = new Float64Array(2);
  const ended = new Float64Array(2).fill(-Infinity);
  const curSpeed = new Float64Array(2);
  const fastT = new Float64Array(2);
  const fastSpan = new Float64Array(2);
  const fastStep = new Float64Array(2);
  const curEnergy = new Float64Array(2);
  const stroke = new Float64Array(2);
  const curReach = new Float64Array(2);
  const reachT = new Float64Array(2);
  const punches = new Float64Array(2);
  const lastSpeed = new Float64Array(2);
  const lastForce = new Float64Array(2);
  const lastEnergy = new Float64Array(2);
  const lastReach = new Float64Array(2);
  const retractMs = new Float64Array(2);
  const ke = new Float64Array(SEGMENTS.length);
  const sc = new Float64Array(SCALARS);
  const punchCadence = new Cadence();
  const punchTrend = new Trend();
  const repCadence = new Cadence();
  const repTrend = new Trend();
  const st = {
    mass: DEFAULT_MASS_KG, primed: false, tPrev: 0, comVar: 0, height: 0, feet: false,
    plank: false, trunk: 0, trunkVel: 0, hipsSeen: false, ringHead: 0, ringLen: 0,
    sessionPeak: 0, repState: 0, repTop: 0, repTopT: 0, repLo: 0, repLoH: 0, repLoT: 0,
    repHi: 0, repEnd: 0, repEndT: 0, repDescT: 0, reps: 0, repWork: 0, repGain: 0, repPower: 0,
    repTempo: 0, keTotal: 0, mechWork: 0, mechPower: 0, kcal: 0, steps: 0, resets: 0, jumps: 0,
    sessionMs: 0,
  };
  const fresh = { ...st };

  const punchMass = () => (st.mass * PUNCH_MASS_PCT) / 100;
  const len3 = (b: Float64Array, k: number) =>
    Math.sqrt(b[k * 3] * b[k * 3] + b[k * 3 + 1] * b[k * 3 + 1] + b[k * 3 + 2] * b[k * 3 + 2]);
  const midAx = (i: number, j: number, ax: number) => (x[i * 3 + ax] + x[j * 3 + ax]) / 2;
  const dist = (i: number, j: number) => Math.sqrt((x[i * 3] - x[j * 3]) ** 2
    + (x[i * 3 + 1] - x[j * 3 + 1]) ** 2 + (x[i * 3 + 2] - x[j * 3 + 2]) ** 2);

  function angleAt(ai: number, bi: number, ci: number): number {
    const ux = x[ai * 3] - x[bi * 3];
    const uy = x[ai * 3 + 1] - x[bi * 3 + 1];
    const uz = x[ai * 3 + 2] - x[bi * 3 + 2];
    const vx = x[ci * 3] - x[bi * 3];
    const vy = x[ci * 3 + 1] - x[bi * 3 + 1];
    const vz = x[ci * 3 + 2] - x[bi * 3 + 2];
    const nu = Math.sqrt(ux * ux + uy * uy + uz * uz);
    const nv = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (nu === 0 || nv === 0) return 0;
    const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / (nu * nv)));
    return (Math.acos(cos) * 180) / Math.PI;
  }

  function anglesNow(): void {
    for (let k = 0; k < ANGLE_COUNT; k++) {
      const r = ANGLE_ROWS[k];
      angNow[k] = angleAt(r[0], r[1], r[2]);
    }
  }

  function comNow(): void {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let total = 0;
    for (const s of SEGMENTS) {
      const px = midAx(s.from[0], s.from[1], 0);
      const py = midAx(s.from[0], s.from[1], 1);
      const pz = midAx(s.from[0], s.from[1], 2);
      cx += (px + ((midAx(s.to[0], s.to[1], 0) - px) * s.comPct) / 100) * s.massPct;
      cy += (py + ((midAx(s.to[0], s.to[1], 1) - py) * s.comPct) / 100) * s.massPct;
      cz += (pz + ((midAx(s.to[0], s.to[1], 2) - pz) * s.comPct) / 100) * s.massPct;
      total += s.massPct;
    }
    com[0] = cx / total;
    com[1] = cy / total;
    com[2] = cz / total;
  }

  const heightOf = () => (x[15 * 3 + 1] + x[16 * 3 + 1]) / 2 - com[1];

  function plankNow(): boolean {
    const dx = midAx(27, 28, 0) - midAx(11, 12, 0);
    const dy = midAx(27, 28, 1) - midAx(11, 12, 1);
    const dz = midAx(27, 28, 2) - midAx(11, 12, 2);
    const wrists = (x[15 * 3 + 1] + x[16 * 3 + 1]) / 2;
    return Math.sqrt(dx * dx + dz * dz) > PLANK_RATIO * Math.abs(dy) && wrists > midAx(11, 12, 1);
  }

  const yaw = (i: number, j: number) =>
    (Math.atan2(x[j * 3 + 2] - x[i * 3 + 2], x[j * 3] - x[i * 3]) * 180) / Math.PI;

  function reachOf(side: number): number {
    const armLen = dist(13 + side, 11 + side) + dist(15 + side, 13 + side);
    return armLen > 0 ? dist(15 + side, 11 + side) / armLen : 0;
  }

  const seen = (k: number) => ok[k] === 1;

  /** Which joints to believe: visible, and for SETTLE_MS, because the smoothing before this kernel
   *  still drags a joint back from where it was guessed while hidden. */
  function seenStep(t: number): void {
    for (let k = 0; k < JOINTS; k++) {
      if (visRaw[k] < SEEN) hiddenT[k] = t;
      ok[k] = t - hiddenT[k] > SETTLE_MS ? 1 : 0;
    }
  }

  /** A segment moves only while the model sees both its ends: a guessed leg burns nothing. */
  function kinetic(row: number): number {
    const seg = SEGMENTS[row];
    if (!(live[seg.from[0]] && live[seg.from[1]] && live[seg.to[0]] && live[seg.to[1]])) return 0;
    let v2 = 0;
    for (let ax = 0; ax < 3; ax++) {
      const p0 = (v[seg.from[0] * 3 + ax] + v[seg.from[1] * 3 + ax]) / 2;
      const d0 = (v[seg.to[0] * 3 + ax] + v[seg.to[1] * 3 + ax]) / 2;
      const c = p0 + ((d0 - p0) * seg.comPct) / 100;
      v2 += c * c;
    }
    return ((0.5 * st.mass * seg.massPct) / 100) * v2;
  }

  function prime(t: number): void {
    x.set(p);
    xSeen.set(p);
    tSeen.fill(t);
    for (let k = 0; k < JOINTS; k++) live[k] = seen(k) ? 1 : 0;
    v.fill(0);
    a.fill(0);
    vis.set(visRaw);
    jerk.fill(0);
    angLive.fill(0);
    omega.fill(0);
    alph.fill(0);
    anglesStep(t);
    comNow();
    st.feet = false;
    swayStep(0);
    st.height = heightOf();
    st.plank = plankNow();
    st.hipsSeen = false;
    st.trunk = 0;
    trunkStep(1, 1);
    st.ringLen = 0;
    ringPush(t);
    speed.fill(0);
    active[0] = active[1] = false;
    retracting[0] = retracting[1] = blocked[0] = blocked[1] = false;
    st.repState = 0;
    st.repTop = st.height;
    st.repDescT = t;
    ke.fill(0);
    st.keTotal = 0;
    st.tPrev = t;
    st.primed = true;
  }

  /** Velocity, acceleration and jerk of joint k. They come from the frames that see the joint: a
   *  hidden one keeps its motion for MAX_GAP_MS, then stands still until it is seen again. */
  function jointStep(k: number, t: number): void {
    const gap = t - tSeen[k];
    if (live[k] && gap > MAX_GAP_MS) {
      live[k] = 0;
      for (let i = k * 3; i < k * 3 + 3; i++) v[i] = a[i] = 0;
      if (k === 15 || k === 16) jerk.fill(0, (k - 15) * 3, (k - 15) * 3 + 3);
    }
    if (seen(k)) {
      if (live[k]) {
        const dt = gap / 1000;
        const av = alpha(VEL_CUTOFF_HZ, dt);
        const aa = alpha(ACC_CUTOFF_HZ, dt);
        const aj = alpha(JERK_CUTOFF_HZ, dt);
        for (let i = k * 3; i < k * 3 + 3; i++) {
          const vn = v[i] + av * ((p[i] - xSeen[i]) / dt - v[i]);
          const an = a[i] + aa * ((vn - v[i]) / dt - a[i]);
          if (k === 15 || k === 16) jerk[i - 45] += aj * ((an - a[i]) / dt - jerk[i - 45]);
          a[i] = an;
          v[i] = vn;
        }
      }
      live[k] = 1;
      tSeen[k] = t;
      for (let i = k * 3; i < k * 3 + 3; i++) xSeen[i] = p[i];
    }
    for (let i = k * 3; i < k * 3 + 3; i++) x[i] = p[i];
  }

  /** Every angle; its rates and its range only from frames that see all three joints. */
  function anglesStep(t: number): void {
    anglesNow();
    ang.set(angNow);
    for (let k = 0; k < ANGLE_COUNT; k++) {
      const gap = t - angT[k];
      if (angLive[k] && gap > MAX_GAP_MS) angLive[k] = omega[k] = alph[k] = 0;
      const r = ANGLE_ROWS[k];
      if (!(seen(r[0]) && seen(r[1]) && seen(r[2]))) continue;
      if (angLive[k]) {
        const dt = gap / 1000;
        const wn = omega[k] + alpha(VEL_CUTOFF_HZ, dt) * ((ang[k] - angSeen[k]) / dt - omega[k]);
        alph[k] += alpha(ACC_CUTOFF_HZ, dt) * ((wn - omega[k]) / dt - alph[k]);
        omega[k] = wn;
      }
      angLive[k] = 1;
      angSeen[k] = ang[k];
      angT[k] = t;
      if (!romSeen[k] || ang[k] < romMin[k]) romMin[k] = ang[k];
      if (!romSeen[k] || ang[k] > romMax[k]) romMax[k] = ang[k];
      romSeen[k] = 1;
    }
  }

  /** Sway of the centre of mass over the feet: the world frame rides on the hips, so the ankles
   *  are the only still point in it. */
  function swayStep(dt: number): void {
    if (!(live[23] && live[24] && live[27] && live[28])) {
      st.feet = false;
      st.comVar = 0;
      return;
    }
    if (!(seen(23) && seen(24) && seen(27) && seen(28))) return;
    const cx = com[0] - midAx(27, 28, 0);
    const cz = com[2] - midAx(27, 28, 2);
    if (!st.feet) {
      st.feet = true;
      comMean[0] = cx;
      comMean[1] = cz;
      st.comVar = 0;
      return;
    }
    const ks = decay(dt, SWAY_TAU_S);
    const dx = cx - comMean[0];
    const dz = cz - comMean[1];
    comMean[0] += ks * dx;
    comMean[1] += ks * dz;
    st.comVar += ks * (dx * dx + dz * dz - st.comVar);
  }

  function trunkStep(dt: number, av: number): void {
    const was = st.hipsSeen;
    st.hipsSeen = seen(23) && seen(24);
    if (!st.hipsSeen) {
      st.trunkVel = 0;
      return;
    }
    const r = wrap180(yaw(11, 12) - yaw(23, 24));
    // What turned while the hips were hidden did not turn in this frame.
    st.trunkVel = was ? st.trunkVel + av * (wrap180(r - st.trunk) / dt - st.trunkVel) : 0;
    st.trunk = r;
  }

  /** Adds this frame to the ring: time; hip and shoulder turn rate; wrist speeds; wrists and hips
   *  seen; hip and shoulder heading; landmarks 11 to 16 (from 10); wrist moves (from 28). */
  function ringPush(t: number): void {
    const o = st.ringHead * RING_COLS;
    ring.fill(0, o, o + RING_COLS);
    ring[o] = t;
    ring[o + 5] = seen(15) ? 1 : 0;
    ring[o + 6] = seen(16) ? 1 : 0;
    ring[o + 7] = st.hipsSeen ? 1 : 0;
    ring[o + 8] = yaw(23, 24);
    ring[o + 9] = yaw(11, 12);
    for (let i = 0; i < 18; i++) ring[o + 10 + i] = x[33 + i];
    st.ringHead = (st.ringHead + 1) % CHAIN_RING;
    if (st.ringLen < CHAIN_RING) st.ringLen += 1;
  }

  /** Where the row `n` frames back starts in the ring (0: this frame). */
  const rowAt = (n: number) => ((st.ringHead + 2 * CHAIN_RING - 1 - n) % CHAIN_RING) * RING_COLS;

  /** The newest row at least `ms` back whose column `col` is set, or -1. */
  function rowBefore(t: number, ms: number, col: number): number {
    for (let n = 1; n < st.ringLen; n++) {
      const o = rowAt(n);
      if (t - ring[o] > MAX_GAP_MS) return -1;
      if (t - ring[o] >= ms && ring[o + col] > 0) return o;
    }
    return -1;
  }

  /** How fast the hips and the shoulders turn, over the same span as the wrists' speed. */
  function turnRates(t: number): void {
    const o = rowAt(0);
    const b = rowBefore(t, SPAN_MS, 7);
    if (b >= 0 && ring[o + 7] > 0) {
      ring[o + 1] = Math.abs(wrap180(ring[o + 8] - ring[b + 8])) / ((t - ring[b]) / 1000);
    }
    const s = rowBefore(t, SPAN_MS, 0);
    if (s >= 0) {
      ring[o + 2] = Math.abs(wrap180(ring[o + 9] - ring[s + 9])) / ((t - ring[s]) / 1000);
    }
  }

  /** Distance from the shoulder to the wrist of a side in a ring row. */
  function armOf(o: number, side: number): number {
    const s = o + 10 + side * 3;
    const w = s + 12;
    return Math.sqrt((ring[w] - ring[s]) ** 2 + (ring[w + 1] - ring[s + 1]) ** 2
      + (ring[w + 2] - ring[s + 2]) ** 2);
  }

  /** Distance a wrist moved between two ring rows. */
  function pathOf(o: number, b: number, side: number): number {
    const w = 22 + side * 3;
    return Math.sqrt((ring[o + w] - ring[b + w]) ** 2 + (ring[o + w + 1] - ring[b + w + 1]) ** 2
      + (ring[o + w + 2] - ring[b + w + 2]) ** 2);
  }

  /** When the hips and the shoulders turned fastest before the wrist did, over this punch. */
  function chainOf(side: number): void {
    let from = onset[side] - CHAIN_WINDOW_MS;
    for (let h = 0; h < 2; h++) {
      if (ended[h] > from && ended[h] <= onset[side]) from = ended[h];
    }
    for (let c = 0; c < 2; c++) {
      let best = 0;
      let when = 0;
      for (let n = st.ringLen - 1; n >= 0; n--) {
        const o = rowAt(n);
        if (ring[o] >= from && ring[o + 1 + c] > best) {
          best = ring[o + 1 + c];
          when = ring[o];
        }
      }
      const ok = best >= CHAIN_MIN_RATE;
      chain[c * 2] = ok ? fastT[side] - when : 0;
      chain[c * 2 + 1] = ok ? 1 : 0;
    }
  }

  function peaks(side: number, t: number, dt: number): void {
    const sp = speed[side];
    if (sp >= peak[side]) {
      peak[side] = sp;
      peakT[side] = t;
    } else if (t - peakT[side] > PEAK_HOLD_MS) {
      peak[side] = Math.max(peak[side] - PEAK_DECAY * dt, sp);
    }
    if (sp > sidePeak[side]) sidePeak[side] = sp;
    if (sp > st.sessionPeak) st.sessionPeak = sp;
  }

  /** The path of the stroke up to this frame: back while the hand was fast and going out. */
  function strokeSoFar(side: number): number {
    let path = 0;
    for (let n = 0; n + 1 < st.ringLen; n++) {
      const o = rowAt(n);
      const b = rowAt(n + 1);
      if (ring[o + 3 + side] < PUNCH_OFF || armOf(b, side) >= armOf(o, side)) break;
      path += pathOf(o, b, side);
    }
    return path;
  }

  /** A wrist's mean speed over the last SPAN_MS or more, and the punch it belongs to. Nothing is
   *  low-passed: a filter slow enough to calm a derivative is slower than a punch. */
  function punch(side: number, t: number, dt: number): void {
    const o = rowAt(0);
    const b = ring[o + 5 + side] > 0 ? rowBefore(t, SPAN_MS, 5 + side) : -1;
    speed[side] = 0;
    if (b < 0) {
      if (t - tSeen[15 + side] > MAX_GAP_MS) active[side] = retracting[side] = false;
      peaks(side, t, dt);
      return;
    }
    const span = (t - ring[b]) / 1000;
    const w = 22 + side * 3;
    const e = w - 6;
    let energy = 0;
    let along = 0;
    for (let ax = 0; ax < 3; ax++) {
      move[ax] = ring[o + w + ax] - ring[b + w + ax];
      const ve = (ring[o + e + ax] - ring[b + e + ax]) / span;
      const vw = move[ax] / span;
      const vf = ve + ((vw - ve) * FOREARM.comPct) / 100;
      energy += ((0.5 * st.mass) / 100) * (FOREARM.massPct * vf * vf + HAND.massPct * vw * vw);
      along += move[ax] * ring[b + 28 + side * 3 + ax];
      ring[o + 28 + side * 3 + ax] = move[ax];
    }
    const sp = pathOf(o, b, side) / span;
    speed[side] = sp;
    ring[o + 3 + side] = sp;
    peaks(side, t, dt);
    const reach = reachOf(side);
    if (retracting[side]) {
      if (reach > curReach[side]) {
        curReach[side] = reach;
        reachT[side] = t;
        lastReach[side] = reach;
      } else if (reach < REACH_BACK) {
        retractMs[side] = t - reachT[side];
        retracting[side] = false;
      }
    }
    if (!active[side]) {
      const out = sp > PUNCH_ON && armOf(o, side) > armOf(b, side);
      // A stroke already under way when the rest ends is not half a punch.
      blocked[side] = out && (blocked[side] || t - ended[side] < PUNCH_REFRACTORY_MS);
      if (out && !blocked[side]) {
        active[side] = true;
        retracting[side] = false;
        onset[side] = t;
        curSpeed[side] = sp;
        fastT[side] = t;
        fastSpan[side] = span;
        fastStep[side] = dt;
        curEnergy[side] = energy;
        stroke[side] = strokeSoFar(side);
        curReach[side] = reach;
        reachT[side] = t;
      }
      return;
    }
    if (reach > curReach[side]) {
      curReach[side] = reach;
      reachT[side] = t;
    }
    // The stroke is over when the hand slows down or turns back on its last move; a fast return
    // turns between two frames, so waiting for a slow frame would join it to the punch. A circling
    // hand does neither: it bends its way a little every frame.
    if (along >= 0 && sp >= PUNCH_OFF) {
      stroke[side] += pathOf(o, rowBefore(t, 0, 5 + side), side);
      if (energy > curEnergy[side]) curEnergy[side] = energy;
      if (sp > curSpeed[side]) {
        curSpeed[side] = sp;
        fastT[side] = t;
        fastSpan[side] = span;
        fastStep[side] = dt;
      }
      return;
    }
    active[side] = false;
    retracting[side] = true;
    punches[side] += 1;
    const k = peakOfMean(curSpeed[side], fastSpan[side], fastStep[side], stroke[side]);
    lastSpeed[side] = curSpeed[side] * k;
    lastEnergy[side] = curEnergy[side] * k * k;
    // a record is never below a punch it saw
    sidePeak[side] = Math.max(sidePeak[side], lastSpeed[side]);
    st.sessionPeak = Math.max(st.sessionPeak, lastSpeed[side]);
    // The energy goes into the arm and out of it again along the stroke.
    lastForce[side] = stroke[side] > 0 ? (2 * lastEnergy[side]) / stroke[side] : 0;
    lastReach[side] = curReach[side];
    punchCadence.add(t);
    punchTrend.add(t, curSpeed[side]);
    chainOf(side);
    ended[side] = t;
  }

  /** Closes the rep whose rise ended at repEndT. Its power is the mean between the last moment
   *  at the bottom and that end, so a pause at either end is no part of it. */
  function repDone(): void {
    st.reps += 1;
    st.repWork = st.mass * GRAVITY * (st.repHi - st.repLo);
    const rise = (st.repEndT - st.repLoT) / 1000;
    st.repPower = (st.mass * GRAVITY * (st.repEnd - st.repLoH)) / rise;
    st.repTempo = st.repEndT - st.repDescT;
    st.repGain = st.repWork;
    repCadence.add(st.repEndT);
    repTrend.add(st.repEndT, st.repPower);
    st.repState = 0;
    st.repTop = st.repHi;
    st.repDescT = st.repTopT;
  }

  function rep(t: number): void {
    const h = st.height;
    if (!st.plank) {
      if (st.repState === 2) repDone();
      st.repState = 0;
      st.repTop = h;
      return;
    }
    if (st.repState === 0) {
      if (h > st.repTop) st.repTop = h;
      if (h >= st.repTop - TOP_BAND_M) st.repDescT = t;
      if (h < st.repTop - REP_RISE_M) {
        st.repState = 1;
        st.repLo = h;
        st.repLoH = h;
        st.repLoT = t;
      }
    } else if (st.repState === 1) {
      if (h < st.repLo) st.repLo = h;
      if (h <= st.repLo + TOP_BAND_M) {
        st.repLoH = h;
        st.repLoT = t;
      }
      if (h > st.repLo + REP_RISE_M) {
        st.repState = 2;
        st.repHi = st.repEnd = h;
        st.repTopT = st.repEndT = t;
      }
    } else {
      if (h > st.repHi) st.repHi = h;
      if (h >= st.repHi - TOP_BAND_M) st.repTopT = t;
      if (h > st.repEnd + TOP_BAND_M) {
        st.repEnd = h;
        st.repEndT = t;
      }
      if (h < st.repHi - REP_DROP_M || t - st.repEndT > REP_SETTLE_MS) repDone();
    }
  }

  const met = () => 1 + st.mechPower / EFFICIENCY / (MET_W_PER_KG * st.mass);

  function energy(dt: number): void {
    let total = 0;
    for (let row = 0; row < SEGMENTS.length; row++) {
      ke[row] = kinetic(row);
      total += ke[row];
    }
    const gain = Math.max(total - st.keTotal, 0) + st.repGain;
    st.repGain = 0;
    st.keTotal = total;
    st.mechWork += gain;
    st.mechPower += decay(dt, MET_TAU_S) * (gain / dt - st.mechPower);
    st.kcal += (met() * MET_W_PER_KG * st.mass * dt) / J_PER_KCAL;
  }

  function write(): void {
    for (let i = 0; i < 99; i++) {
      out[OUT.VEL + i] = v[i];
      out[OUT.ACC + i] = a[i];
    }
    for (let k = 0; k < JOINTS; k++) {
      out[OUT.SPEED + k] = len3(v, k);
      out[OUT.VIS + k] = vis[k];
    }
    out.set(ang, OUT.ANGLE);
    out.set(omega, OUT.OMEGA);
    out.set(alph, OUT.ALPHA);
    out.set(romMin, OUT.ROM_MIN);
    out.set(romMax, OUT.ROM_MAX);
    out.set(ke, OUT.KE);
    const pm = punchMass();
    sc.fill(0);
    for (let side = 0; side < 2; side++) {
      sc[S.WRIST_SPEED_L + side] = speed[side];
      sc[S.PEAK_SPEED_L + side] = peak[side];
      sc[S.SESSION_PEAK_L + side] = sidePeak[side];
      const j = side * 3;
      sc[S.JERK_L + side] = Math.sqrt(jerk[j] * jerk[j] + jerk[j + 1] * jerk[j + 1]
        + jerk[j + 2] * jerk[j + 2]);
      sc[S.PUNCH_COUNT_L + side] = punches[side];
      sc[S.PUNCH_SPEED_L + side] = lastSpeed[side];
      sc[S.PUNCH_FORCE_L + side] = lastForce[side];
      sc[S.PUNCH_ENERGY_L + side] = lastEnergy[side];
      sc[S.PUNCH_REACH_L + side] = lastReach[side];
      sc[S.RETRACT_MS_L + side] = retractMs[side];
    }
    sc[S.COM_X] = com[0];
    sc[S.COM_Y] = com[1];
    sc[S.COM_Z] = com[2];
    sc[S.COM_HEIGHT] = st.height;
    sc[S.SWAY] = Math.sqrt(st.comVar);
    sc[S.FEET_SEEN] = st.feet ? 1 : 0;
    sc[S.TRUNK_ROTATION] = st.trunk;
    sc[S.TRUNK_ROTATION_VEL] = st.trunkVel;
    sc[S.HIPS_SEEN] = st.hipsSeen ? 1 : 0;
    sc[S.CHAIN_HIP_MS] = chain[0];
    sc[S.CHAIN_HIP_OK] = chain[1];
    sc[S.CHAIN_SHOULDER_MS] = chain[2];
    sc[S.CHAIN_SHOULDER_OK] = chain[3];
    sc[S.PUNCH_CADENCE] = punchCadence.perMinute();
    sc[S.PUNCH_FATIGUE] = punchTrend.percent();
    sc[S.REP_COUNT] = st.reps;
    sc[S.REP_WORK] = st.repWork;
    sc[S.REP_POWER] = st.repPower;
    sc[S.REP_TEMPO_MS] = st.repTempo;
    sc[S.REP_CADENCE] = repCadence.perMinute();
    sc[S.REP_FATIGUE] = repTrend.percent();
    sc[S.PLANK] = st.plank ? 1 : 0;
    sc[S.MASS] = st.mass;
    sc[S.PUNCH_MASS] = pm;
    sc[S.SESSION_PEAK] = st.sessionPeak;
    sc[S.KE_TOTAL] = st.keTotal;
    sc[S.MECH_WORK] = st.mechWork;
    sc[S.MET] = met();
    sc[S.KCAL] = st.kcal;
    sc[S.SYM_SPEED] = symmetry(sidePeak[0], sidePeak[1]);
    sc[S.SYM_ELBOW_ROM] = symmetry(romMax[0] - romMin[0], romMax[1] - romMin[1]);
    let visSum = 0;
    for (const k of BODY_JOINTS) visSum += vis[k];
    sc[S.VIS_MEAN] = visSum / BODY_JOINTS.length;
    sc[S.STEPS] = st.steps;
    sc[S.RESETS] = st.resets;
    sc[S.SESSION_MS] = st.sessionMs;
    sc[S.JUMPS] = st.jumps;
    out.set(sc, OUT.SCALARS);
  }

  function setMass(kg: number): void {
    st.mass = Number.isFinite(kg) && kg >= MIN_MASS_KG && kg <= MAX_MASS_KG
      ? kg : DEFAULT_MASS_KG;
    out[at(S.MASS)] = st.mass;
    out[at(S.PUNCH_MASS)] = punchMass();
  }

  /** One step over the f32 values in `input`: world coordinates, then visibilities. */
  function stepRaw(t: number): void {
    for (let i = 0; i < 99; i++) {
      const val = input[i];
      p[i] = Number.isFinite(val) ? val : st.primed ? x[i] : 0;
    }
    for (let k = 0; k < JOINTS; k++) {
      const val = input[99 + k];
      const placed = Number.isFinite(input[k * 3]) && Number.isFinite(input[k * 3 + 1])
        && Number.isFinite(input[k * 3 + 2]);
      visRaw[k] = confidence(placed, val);
    }
    if (!st.primed) {
      seenStep(t);
      prime(t);
      write();
      return;
    }
    const gap = t - st.tPrev;
    if (!(gap > 0)) return;
    seenStep(t);
    if (gap > MAX_GAP_MS) {
      st.resets += 1;
      st.mechPower *= Math.exp(-gap / 1000 / MET_TAU_S);
      prime(t);
      write();
      return;
    }
    const dt = gap / 1000;
    let jump = 0;
    for (const k of BODY_JOINTS) {
      // A hidden joint is the model's guess (legs under a desk): its leaps restart nothing, and
      // a joint seen again after a while may be anywhere.
      if (!seen(k) || !live[k] || t - tSeen[k] > MAX_GAP_MS) continue;
      const dx = p[k * 3] - xSeen[k * 3];
      const dy = p[k * 3 + 1] - xSeen[k * 3 + 1];
      const dz = p[k * 3 + 2] - xSeen[k * 3 + 2];
      const ms = Math.max(t - tSeen[k], SPAN_MS);
      jump = Math.max(jump, Math.sqrt(dx * dx + dy * dy + dz * dz) / (ms / 1000));
    }
    if (jump > JUMP_SPEED) {
      st.jumps += 1;
      prime(t);
      write();
      return;
    }
    st.tPrev = t;
    st.steps += 1;
    st.sessionMs += gap;
    const avis = alpha(VIS_CUTOFF_HZ, dt);
    for (let k = 0; k < JOINTS; k++) {
      jointStep(k, t);
      vis[k] += avis * (visRaw[k] - vis[k]);
    }
    anglesStep(t);
    comNow();
    swayStep(dt);
    st.height = heightOf();
    st.plank = plankNow();
    trunkStep(dt, alpha(VEL_CUTOFF_HZ, dt));
    ringPush(t);
    turnRates(t);
    for (let side = 0; side < 2; side++) punch(side, t, dt);
    rep(t);
    energy(dt);
    write();
  }

  setMass(massKg);
  return {
    kind: 'ts',
    out,
    step(frame) {
      packWorld(frame, input);
      stepRaw(frame.t);
      return out;
    },
    setMass,
    reset() {
      const kg = st.mass;
      Object.assign(st, fresh);
      for (const b of [x, xSeen, tSeen, live, v, a, vis, visRaw, jerk, ang, angSeen, angT,
        angLive, omega, alph, romSeen, romMin, romMax, com, comMean, ring, chain, speed, peak,
        peakT, sidePeak, onset, curSpeed, fastT, curEnergy, stroke, curReach, reachT,
        punches, lastSpeed, lastForce, lastEnergy, lastReach, retractMs, ke]) {
        b.fill(0);
      }
      ended.fill(-Infinity);
      hiddenT.fill(-Infinity);
      active[0] = active[1] = retracting[0] = retracting[1] = blocked[0] = blocked[1] = false;
      for (const c of [punchCadence, repCadence, punchTrend, repTrend]) c.clear();
      out.fill(0);
      setMass(kg);
    },
  };
}

/** How far a minimum-jerk movement has gone at share `u` of its time. */
function minJerk(u: number): number {
  const q = Math.min(1, Math.max(0, u));
  return q * q * q * (10 - 15 * q + 6 * q * q);
}

/**
 * The mean, over where the frames fall, of the fastest mean speed of a minimum-jerk stroke as a
 * share of its peak speed, for means over `h` of the stroke's duration taken every `step` of it.
 */
export function sampledShare(h: number, step: number): number {
  const phases = 16;
  let sum = 0;
  for (let j = 0; j < phases; j++) {
    let best = 0;
    for (let a = -h - ((j + 0.5) / phases) * step; a < 1; a += step) {
      best = Math.max(best, (minJerk(a + h) - minJerk(a)) / h);
    }
    sum += best;
  }
  return sum / phases / 1.875;
}

/**
 * The factor from the fastest mean speed `mean` (m/s, over `span` s, one every `step` s) to the stroke's
 * expected peak speed, for a stroke `path` metres long: a minimum-jerk stroke of that path and
 * peak lasts 1.875 · path / peak, which says how much of the peak a frame of `span` averages
 * away. 1 when there is no path; the span is never taken as over SAMPLING_MAX of the stroke.
 */
export function peakOfMean(mean: number, span: number, step: number, path: number): number {
  if (!(mean > 0) || !(span > 0) || !(step > 0) || !(path > 0)) return 1;
  let peak = mean;
  for (let i = 0; i < 8; i++) {
    const duration = (1.875 * path) / peak;
    const h = Math.min(SAMPLING_MAX, span / duration);
    peak = mean / sampledShare(h, (h * step) / span);
  }
  return peak / mean;
}
