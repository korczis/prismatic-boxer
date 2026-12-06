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
export const PUNCH_ON = 2.0;
export const PUNCH_OFF = 0.8;
export const PUNCH_REFRACTORY_MS = 300.0;
export const JUMP_SPEED = 12.0;
export const REACH_BACK = 0.6;
export const CHAIN_WINDOW_MS = 400.0;
export const PEAK_HOLD_MS = 1500.0;
export const PEAK_DECAY = 2.0;
export const REP_RISE_M = 0.08;
export const REP_TOP_SPEED = 0.05;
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
 * cervicale, vertex or third metacarpal, so the trunk runs from the shoulders' midpoint, the
 * head sits at the nose, and the hands and feet at the wrists and ankles. Mirrors SEGMENT_TABLE.
 */
export const SEGMENTS: readonly Segment[] = [
  { name: 'head', label: 'hlava', from: [0, 0], to: [0, 0], massPct: 6.94, comPct: 0 },
  { name: 'trunk', label: 'trup', from: [11, 12], to: [23, 24], massPct: 43.46, comPct: 44.86 },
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
/** The punching mass, forearm plus hand of one side, % of body mass. */
export const PUNCH_MASS_PCT = segment('forearmLeft').massPct + segment('handLeft').massPct;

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
  PUNCH_POWER_L: 14,
  PUNCH_ENERGY_L: 16,
  PUNCH_REACH_L: 18,
  RETRACT_MS_L: 20,
  FORCE_NOW_L: 22,
  COM_X: 24,
  COM_Y: 25,
  COM_Z: 26,
  COM_HEIGHT: 27,
  COM_VUP: 28,
  SWAY: 29,
  TRUNK_ROTATION: 30,
  TRUNK_ROTATION_VEL: 31,
  HIPS_SEEN: 32,
  CHAIN_HIP_MS: 33,
  CHAIN_SHOULDER_MS: 34,
  CHAIN_ELBOW_MS: 35,
  CHAIN_ORDERED: 36,
  PUNCH_CADENCE: 37,
  PUNCH_FATIGUE: 38,
  REP_COUNT: 39,
  REP_WORK: 40,
  REP_POWER: 41,
  REP_TEMPO_MS: 42,
  REP_CADENCE: 43,
  REP_FATIGUE: 44,
  PLANK: 45,
  MASS: 46,
  PUNCH_MASS: 47,
  SESSION_PEAK: 48,
  KE_TOTAL: 49,
  MECH_WORK: 50,
  MET: 51,
  KCAL: 52,
  SYM_SPEED: 53,
  SYM_ELBOW_ROM: 54,
  VIS_MEAN: 55,
  STEPS: 56,
  RESETS: 57,
  SESSION_MS: 58,
  JUMPS: 59,
} as const;
export const SCALARS = 60;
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
  const v = new Float64Array(99);
  const a = new Float64Array(99);
  const vis = new Float64Array(JOINTS);
  const visRaw = new Float64Array(JOINTS);
  const jerk = new Float64Array(6);
  const ang = new Float64Array(ANGLE_COUNT);
  const angNow = new Float64Array(ANGLE_COUNT);
  const omega = new Float64Array(ANGLE_COUNT);
  const alph = new Float64Array(ANGLE_COUNT);
  const romMin = new Float64Array(ANGLE_COUNT);
  const romMax = new Float64Array(ANGLE_COUNT);
  const com = new Float64Array(3);
  const comMean = new Float64Array(2);
  const ring = new Float64Array(CHAIN_RING * 7);
  const chain = new Float64Array(4);
  const peak = new Float64Array(2);
  const peakT = new Float64Array(2);
  const sidePeak = new Float64Array(2);
  const active = [false, false];
  const retracting = [false, false];
  const onset = new Float64Array(2);
  const ended = new Float64Array(2).fill(-Infinity);
  const curSpeed = new Float64Array(2);
  const curDecel = new Float64Array(2);
  const curPower = new Float64Array(2);
  const curReach = new Float64Array(2);
  const reachT = new Float64Array(2);
  const punches = new Float64Array(2);
  const lastSpeed = new Float64Array(2);
  const lastForce = new Float64Array(2);
  const lastPower = new Float64Array(2);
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
    mass: DEFAULT_MASS_KG, primed: false, tPrev: 0, romSeen: false, comVar: 0, height: 0,
    vup: 0, plank: false, trunk: 0, trunkVel: 0, hipYaw: 0, shoulderYaw: 0, hipRate: 0,
    shoulderRate: 0, hipsSeen: false, ringHead: 0, ringLen: 0, sessionPeak: 0, repState: 0,
    repTop: 0, repLo: 0, repLoT: 0, repHi: 0, repHiT: 0, repDescT: 0, reps: 0, repWork: 0,
    repGain: 0,
    repPower: 0, repTempo: 0, keTotal: 0, mechWork: 0, mechPower: 0, kcal: 0, steps: 0,
    resets: 0, jumps: 0, sessionMs: 0,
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

  function kinetic(row: number): number {
    const seg = SEGMENTS[row];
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
    v.fill(0);
    a.fill(0);
    vis.set(visRaw);
    jerk.fill(0);
    anglesNow();
    ang.set(angNow);
    omega.fill(0);
    alph.fill(0);
    if (!st.romSeen) {
      romMin.set(ang);
      romMax.set(ang);
      st.romSeen = true;
    }
    comNow();
    comMean[0] = com[0];
    comMean[1] = com[2];
    st.comVar = 0;
    st.height = heightOf();
    st.vup = 0;
    st.plank = plankNow();
    st.hipsSeen = Math.min(visRaw[23], visRaw[24]) >= SEEN;
    st.hipYaw = yaw(23, 24);
    st.shoulderYaw = yaw(11, 12);
    st.trunk = st.hipsSeen ? wrap180(st.shoulderYaw - st.hipYaw) : 0;
    st.trunkVel = st.hipRate = st.shoulderRate = 0;
    st.ringLen = 0;
    active[0] = active[1] = false;
    retracting[0] = retracting[1] = false;
    st.repState = 0;
    st.repTop = st.height;
    st.repDescT = t;
    ke.fill(0);
    st.keTotal = 0;
    st.tPrev = t;
    st.primed = true;
  }

  function trunkStep(dt: number, av: number): void {
    const hy = yaw(23, 24);
    const sy = yaw(11, 12);
    st.hipRate += av * (wrap180(hy - st.hipYaw) / dt - st.hipRate);
    st.shoulderRate += av * (wrap180(sy - st.shoulderYaw) / dt - st.shoulderRate);
    st.hipYaw = hy;
    st.shoulderYaw = sy;
    st.hipsSeen = Math.min(visRaw[23], visRaw[24]) >= SEEN;
    if (st.hipsSeen) {
      const r = wrap180(sy - hy);
      st.trunkVel += av * (wrap180(r - st.trunk) / dt - st.trunkVel);
      st.trunk = r;
    } else {
      st.trunkVel += av * (0 - st.trunkVel);
    }
  }

  function chainPush(t: number): void {
    const o = st.ringHead * 7;
    ring[o] = t;
    ring[o + 1] = Math.abs(st.hipRate);
    ring[o + 2] = Math.abs(st.shoulderRate);
    ring[o + 3] = Math.abs(omega[0]);
    ring[o + 4] = Math.abs(omega[1]);
    ring[o + 5] = len3(v, 15);
    ring[o + 6] = len3(v, 16);
    st.ringHead = (st.ringHead + 1) % CHAIN_RING;
    if (st.ringLen < CHAIN_RING) st.ringLen += 1;
  }

  function chainOf(side: number): void {
    const from = onset[side] - CHAIN_WINDOW_MS;
    const cols = [1, 2, 3 + side, 5 + side];
    const best = [-Infinity, -Infinity, -Infinity, -Infinity];
    const when = [0, 0, 0, 0];
    for (let n = 0; n < st.ringLen; n++) {
      const o = ((st.ringHead + CHAIN_RING - st.ringLen + n) % CHAIN_RING) * 7;
      if (ring[o] < from) continue;
      for (let c = 0; c < 4; c++) {
        if (ring[o + cols[c]] > best[c]) {
          best[c] = ring[o + cols[c]];
          when[c] = ring[o];
        }
      }
    }
    const wrist = when[3];
    chain[0] = st.hipsSeen ? wrist - when[0] : 0;
    chain[1] = wrist - when[1];
    chain[2] = wrist - when[2];
    const ordered = (!st.hipsSeen || when[0] <= when[1]) && when[1] <= when[2]
      && when[2] <= wrist;
    chain[3] = ordered ? 1 : 0;
  }

  function peaks(side: number, t: number, dt: number): void {
    const sp = len3(v, 15 + side);
    if (sp >= peak[side]) {
      peak[side] = sp;
      peakT[side] = t;
    } else if (t - peakT[side] > PEAK_HOLD_MS) {
      peak[side] = Math.max(peak[side] - PEAK_DECAY * dt, sp);
    }
    if (sp > sidePeak[side]) sidePeak[side] = sp;
    if (sp > st.sessionPeak) st.sessionPeak = sp;
  }

  function punch(side: number, t: number): void {
    const w = (15 + side) * 3;
    const s = (11 + side) * 3;
    const sp = len3(v, 15 + side);
    const rx = x[w] - x[s];
    const ry = x[w + 1] - x[s + 1];
    const rz = x[w + 2] - x[s + 2];
    const rn = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const radial = rn > 0
      ? ((v[w] - v[s]) * rx + (v[w + 1] - v[s + 1]) * ry + (v[w + 2] - v[s + 2]) * rz) / rn
      : 0;
    const av = a[w] * v[w] + a[w + 1] * v[w + 1] + a[w + 2] * v[w + 2];
    const power = punchMass() * av;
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
      const rested = t - ended[side] >= PUNCH_REFRACTORY_MS;
      if (sp > PUNCH_ON && radial > 0 && rested && visRaw[15 + side] >= SEEN) {
        active[side] = true;
        retracting[side] = false;
        onset[side] = t;
        curSpeed[side] = sp;
        curDecel[side] = 0;
        curPower[side] = Math.max(power, 0);
        curReach[side] = reach;
        reachT[side] = t;
      }
      return;
    }
    if (sp > curSpeed[side]) curSpeed[side] = sp;
    else {
      const decel = -av / sp;
      if (decel > curDecel[side]) curDecel[side] = decel;
    }
    if (power > curPower[side]) curPower[side] = power;
    if (reach > curReach[side]) {
      curReach[side] = reach;
      reachT[side] = t;
    }
    if (sp < PUNCH_OFF) {
      const pm = punchMass();
      active[side] = false;
      retracting[side] = true;
      ended[side] = t;
      punches[side] += 1;
      lastSpeed[side] = curSpeed[side];
      lastForce[side] = pm * curDecel[side];
      lastPower[side] = curPower[side];
      lastEnergy[side] = 0.5 * pm * curSpeed[side] * curSpeed[side];
      lastReach[side] = curReach[side];
      punchCadence.add(t);
      punchTrend.add(t, curSpeed[side]);
      chainOf(side);
    }
  }

  function rep(t: number): void {
    const h = st.height;
    if (!st.plank) {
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
        st.repLoT = t;
      }
    } else if (st.repState === 1) {
      if (h < st.repLo) {
        st.repLo = h;
        st.repLoT = t;
      }
      if (h > st.repLo + REP_RISE_M) {
        st.repState = 2;
        st.repHi = h;
        st.repHiT = t;
      }
    } else {
      if (h > st.repHi) {
        st.repHi = h;
        st.repHiT = t;
      }
      if (st.vup < REP_TOP_SPEED) {
        st.reps += 1;
        st.repWork = st.mass * GRAVITY * (st.repHi - st.repLo);
        const rise = (st.repHiT - st.repLoT) / 1000;
        st.repPower = rise > 0 ? st.repWork / rise : 0;
        st.repTempo = t - st.repDescT;
        st.repGain = st.repWork;
        repCadence.add(t);
        repTrend.add(t, st.repPower);
        st.repState = 0;
        st.repTop = st.repHi;
        st.repDescT = t;
      }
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
      sc[S.WRIST_SPEED_L + side] = len3(v, 15 + side);
      sc[S.PEAK_SPEED_L + side] = peak[side];
      sc[S.SESSION_PEAK_L + side] = sidePeak[side];
      const j = side * 3;
      sc[S.JERK_L + side] = Math.sqrt(jerk[j] * jerk[j] + jerk[j + 1] * jerk[j + 1]
        + jerk[j + 2] * jerk[j + 2]);
      sc[S.PUNCH_COUNT_L + side] = punches[side];
      sc[S.PUNCH_SPEED_L + side] = lastSpeed[side];
      sc[S.PUNCH_FORCE_L + side] = lastForce[side];
      sc[S.PUNCH_POWER_L + side] = lastPower[side];
      sc[S.PUNCH_ENERGY_L + side] = lastEnergy[side];
      sc[S.PUNCH_REACH_L + side] = lastReach[side];
      sc[S.RETRACT_MS_L + side] = retractMs[side];
      sc[S.FORCE_NOW_L + side] = pm * len3(a, 15 + side);
    }
    sc[S.COM_X] = com[0];
    sc[S.COM_Y] = com[1];
    sc[S.COM_Z] = com[2];
    sc[S.COM_HEIGHT] = st.height;
    sc[S.COM_VUP] = st.vup;
    sc[S.SWAY] = Math.sqrt(Math.max(st.comVar, 0));
    sc[S.TRUNK_ROTATION] = st.trunk;
    sc[S.TRUNK_ROTATION_VEL] = st.trunkVel;
    sc[S.HIPS_SEEN] = st.hipsSeen ? 1 : 0;
    sc[S.CHAIN_HIP_MS] = chain[0];
    sc[S.CHAIN_SHOULDER_MS] = chain[1];
    sc[S.CHAIN_ELBOW_MS] = chain[2];
    sc[S.CHAIN_ORDERED] = chain[3];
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
      visRaw[k] = Number.isFinite(val) ? Math.min(1, Math.max(0, val)) : 1;
    }
    if (!st.primed) {
      prime(t);
      write();
      return;
    }
    const gap = t - st.tPrev;
    if (!(gap > 0)) return;
    if (gap > MAX_GAP_MS) {
      st.resets += 1;
      prime(t);
      write();
      return;
    }
    const dt = gap / 1000;
    let jump = 0;
    for (const k of BODY_JOINTS) {
      // A hidden joint is the model's guess (legs under a desk): its leaps restart nothing.
      if (visRaw[k] < SEEN) continue;
      const dx = p[k * 3] - x[k * 3];
      const dy = p[k * 3 + 1] - x[k * 3 + 1];
      const dz = p[k * 3 + 2] - x[k * 3 + 2];
      jump = Math.max(jump, Math.sqrt(dx * dx + dy * dy + dz * dz) / dt);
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
    const av = alpha(VEL_CUTOFF_HZ, dt);
    const aa = alpha(ACC_CUTOFF_HZ, dt);
    const aj = alpha(JERK_CUTOFF_HZ, dt);
    const avis = alpha(VIS_CUTOFF_HZ, dt);
    for (let i = 0; i < 99; i++) {
      const vn = v[i] + av * ((p[i] - x[i]) / dt - v[i]);
      const an = a[i] + aa * ((vn - v[i]) / dt - a[i]);
      const w = Math.floor(i / 3);
      if (w === 15 || w === 16) {
        const j = (w - 15) * 3 + (i % 3);
        jerk[j] += aj * ((an - a[i]) / dt - jerk[j]);
      }
      a[i] = an;
      v[i] = vn;
      x[i] = p[i];
    }
    for (let k = 0; k < JOINTS; k++) vis[k] += avis * (visRaw[k] - vis[k]);
    anglesNow();
    for (let k = 0; k < ANGLE_COUNT; k++) {
      const wn = omega[k] + av * ((angNow[k] - ang[k]) / dt - omega[k]);
      alph[k] += aa * ((wn - omega[k]) / dt - alph[k]);
      omega[k] = wn;
      ang[k] = angNow[k];
      if (angNow[k] < romMin[k]) romMin[k] = angNow[k];
      if (angNow[k] > romMax[k]) romMax[k] = angNow[k];
    }
    comNow();
    const ks = decay(dt, SWAY_TAU_S);
    const dx = com[0] - comMean[0];
    const dz = com[2] - comMean[1];
    comMean[0] += ks * dx;
    comMean[1] += ks * dz;
    st.comVar += ks * (dx * dx + dz * dz - st.comVar);
    const h = heightOf();
    st.vup += av * ((h - st.height) / dt - st.vup);
    st.height = h;
    st.plank = plankNow();
    trunkStep(dt, av);
    chainPush(t);
    for (let side = 0; side < 2; side++) {
      peaks(side, t, dt);
      punch(side, t);
    }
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
      for (const b of [x, v, a, vis, visRaw, jerk, ang, omega, alph, romMin, romMax, com,
        comMean, ring, chain, peak, peakT, sidePeak, onset, curSpeed, curDecel, curPower,
        curReach, reachT, punches, lastSpeed, lastForce, lastPower, lastEnergy, lastReach,
        retractMs, ke]) {
        b.fill(0);
      }
      ended.fill(-Infinity);
      active[0] = active[1] = retracting[0] = retracting[1] = false;
      for (const c of [punchCadence, repCadence, punchTrend, repTrend]) c.clear();
      out.fill(0);
      setMass(kg);
    },
  };
}
