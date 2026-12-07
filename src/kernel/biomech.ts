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
export const VIS_CUTOFF_HZ = 2.0;
export const MAX_GAP_MS = 250.0;
export const SEEN = 0.5;
export const SETTLE_MS = 250.0;
export const PUNCH_ON = 2.0;
export const PUNCH_OFF = 0.8;
export const PUNCH_REFRACTORY_MS = 300.0;
export const JUMP_SPEED = 12.0;
export const RETURNING = 0.7;
export const ONSET_LEAD_MS = 100.0;
export const STROKE_FORCE = 1.64224;
export const STROKE_POWER = 1.01555;
export const REACH_BACK = 0.6;
export const PEAK_HOLD_MS = 1500.0;
export const PEAK_DECAY = 2.0;
export const REP_RISE_M = 0.08;
export const REP_TOP_SPEED = 0.05;
export const TOP_BAND_M = 0.01;
export const REP_NEAR_TOP_M = 0.02;
export const PLANK_RATIO = 1.5;
export const SET_GAP_MS = 6000.0;
export const CADENCE_WEIGHT = 0.3;
export const MET_TAU_S = 10.0;
export const EFFICIENCY = 0.25;
export const MET_W_PER_KG = 1.163;
export const J_PER_KCAL = 4184.0;
export const STROKE_RING = 32;
export const STROKE_COLS = 13;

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
 * cervicale, vertex or third metacarpal, so the trunk runs from the shoulders' midpoint
 * (43.1 % is de Leva's 44.86 % from the suprasternale, moved to those endpoints), the
 * head sits at the nose, and the hands and feet at the wrists and ankles. Mirrors SEGMENT_TABLE.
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
  PUNCH_COUNT_L: 6,
  PUNCH_SPEED_L: 8,
  PUNCH_FORCE_L: 10,
  PUNCH_POWER_L: 12,
  PUNCH_ENERGY_L: 14,
  PUNCH_REACH_L: 16,
  RETRACT_MS_L: 18,
  COM_X: 20,
  COM_Y: 21,
  COM_Z: 22,
  COM_HEIGHT: 23,
  COM_VUP: 24,
  TRUNK_ROTATION: 25,
  TRUNK_ROTATION_VEL: 26,
  HIPS_SEEN: 27,
  PUNCH_CADENCE: 28,
  PUNCH_FATIGUE: 29,
  REP_COUNT: 30,
  REP_WORK: 31,
  REP_POWER: 32,
  REP_TEMPO_MS: 33,
  REP_CADENCE: 34,
  REP_FATIGUE: 35,
  PLANK: 36,
  MASS: 37,
  PUNCH_MASS: 38,
  SESSION_PEAK: 39,
  KE_TOTAL: 40,
  MECH_WORK: 41,
  MET: 42,
  KCAL: 43,
  SYM_SPEED: 44,
  SYM_ELBOW_ROM: 45,
  VIS_MEAN: 46,
  STEPS: 47,
  RESETS: 48,
  SESSION_MS: 49,
  JUMPS: 50,
} as const;
export const SCALARS = 51;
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
  /** Whether a fast hand is a punch now; on by default. Turning it on starts a new set, so
   *  arm circles before boxing do not count into its cadence or fatigue. */
  setBoxing(on: boolean): void;
  /** Forgets the motion; keeps the mass and the boxing switch. */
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
    if (this.n > 0 && !(t >= this.lastT && t - this.lastT <= SET_GAP_MS)) this.clear();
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
      if (!(gap > 0 && gap <= SET_GAP_MS)) this.interval = 0;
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

/**
 * The peak between three successive one-frame speeds: a parabola through them, undoing the
 * averaging inside each frame. No lag, and at most a fifth above the fastest of the three.
 */
export function peak3(a: number, b: number, c: number): number {
  const q = a - 2 * b + c;
  if (q >= 0) return b;
  return b - (0.125 * (a - c) * (a - c)) / q - q / 24;
}

/** The TypeScript biomechanics: the maths of crates/kernel/src/biomech.rs, f64 with f32 I/O. */
export function createTsBiomech(massKg = DEFAULT_MASS_KG): Biomech {
  const f64 = (n: number) => new Float64Array(n);
  const input = new Float32Array(BIO_INPUTS);
  const out = new Float32Array(OUT_LEN);
  const [p, x, v, a] = [f64(99), f64(99), f64(99), f64(99)];
  const [vis, visRaw, hiddenT, measured, raw] = [f64(JOINTS), f64(JOINTS), f64(JOINTS),
    f64(JOINTS), f64(JOINTS)];
  const [ang, omega, alph, romMin, romMax, angSeen, romSeen] = [f64(ANGLE_COUNT),
    f64(ANGLE_COUNT), f64(ANGLE_COUNT), f64(ANGLE_COUNT), f64(ANGLE_COUNT), f64(ANGLE_COUNT),
    f64(ANGLE_COUNT)];
  const com = f64(3);
  const ring = f64(STROKE_RING * STROKE_COLS);
  const recent = f64(6);
  const [peak, peakT, sidePeak, active, retracting, onset, ended] = [f64(2), f64(2), f64(2),
    f64(2), f64(2), f64(2), f64(2)];
  const [curReach, reachT, punches, lastSpeed, lastForce, lastPower, lastEnergy, lastReach,
    retractMs] = [f64(2), f64(2), f64(2), f64(2), f64(2), f64(2), f64(2), f64(2), f64(2)];
  const ke = f64(SEGMENTS.length);
  const sc = f64(SCALARS);
  const punchCadence = new Cadence();
  const punchTrend = new Trend();
  const repCadence = new Cadence();
  const repTrend = new Trend();
  const st = {
    mass: DEFAULT_MASS_KG, boxing: true, primed: false, tPrev: 0, height: 0, vup: 0,
    plank: false, trunk: 0, trunkVel: 0, hipsSeen: false, ringHead: 0, ringLen: 0,
    sessionPeak: 0, repState: 0, repTop: 0, repLo: 0, repLoT: 0, repHi: 0, repHiT: 0, repNearT: 0,
    repDescT: 0, reps: 0, repWork: 0, repGain: 0, repPower: 0, repTempo: 0, keTotal: 0,
    mechWork: 0, mechPower: 0, kcal: 0, steps: 0, resets: 0, jumps: 0, sessionMs: 0,
  };
  const fresh = { ...st };

  const punchMass = () => (st.mass * PUNCH_MASS_PCT) / 100;
  const len3 = (b: Float64Array, k: number) =>
    Math.sqrt(b[k * 3] * b[k * 3] + b[k * 3 + 1] * b[k * 3 + 1] + b[k * 3 + 2] * b[k * 3 + 2]);
  const midAx = (i: number, j: number, ax: number) => (x[i * 3 + ax] + x[j * 3 + ax]) / 2;
  const norm = (dx: number, dy: number, dz: number) => Math.sqrt(dx * dx + dy * dy + dz * dz);
  const dist = (i: number, j: number) =>
    norm(x[i * 3] - x[j * 3], x[i * 3 + 1] - x[j * 3 + 1], x[i * 3 + 2] - x[j * 3 + 2]);

  function angleAt(ai: number, bi: number, ci: number): number {
    const ux = x[ai * 3] - x[bi * 3];
    const uy = x[ai * 3 + 1] - x[bi * 3 + 1];
    const uz = x[ai * 3 + 2] - x[bi * 3 + 2];
    const vx = x[ci * 3] - x[bi * 3];
    const vy = x[ci * 3 + 1] - x[bi * 3 + 1];
    const vz = x[ci * 3 + 2] - x[bi * 3 + 2];
    const nu = norm(ux, uy, uz);
    const nv = norm(vx, vy, vz);
    if (nu === 0 || nv === 0) return 0;
    const cos = Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / (nu * nv)));
    return (Math.acos(cos) * 180) / Math.PI;
  }

  function comNow(): void {
    com.fill(0);
    let total = 0;
    for (const s of SEGMENTS) {
      for (let ax = 0; ax < 3; ax++) {
        const from = midAx(s.from[0], s.from[1], ax);
        com[ax] += (from + ((midAx(s.to[0], s.to[1], ax) - from) * s.comPct) / 100) * s.massPct;
      }
      total += s.massPct;
    }
    for (let ax = 0; ax < 3; ax++) com[ax] /= total;
  }

  const heightOf = () => (x[15 * 3 + 1] + x[16 * 3 + 1]) / 2 - com[1];

  /** A plank needs a seen ankle: at a desk the model guesses the legs, and no guess is a plank. */
  function plankNow(): boolean {
    const dx = midAx(27, 28, 0) - midAx(11, 12, 0);
    const dy = midAx(27, 28, 1) - midAx(11, 12, 1);
    const dz = midAx(27, 28, 2) - midAx(11, 12, 2);
    const wrists = (x[15 * 3 + 1] + x[16 * 3 + 1]) / 2;
    return Math.max(visRaw[27], visRaw[28]) >= SEEN
      && Math.sqrt(dx * dx + dz * dz) > PLANK_RATIO * Math.abs(dy) && wrists > midAx(11, 12, 1);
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

  /**
   * Moves every joint to its new place. Motion is measured only between two frames that both see
   * the joint; a hidden one is the model's guess, and for SETTLE_MS after it returns the filter
   * upstream is still travelling from that guess. A leap faster than JUMP_SPEED counts as hidden.
   */
  function joints(t: number, dt: number): boolean {
    const av = alpha(VEL_CUTOFF_HZ, dt);
    const aa = alpha(ACC_CUTOFF_HZ, dt);
    const avis = alpha(VIS_CUTOFF_HZ, dt);
    let jumped = false;
    for (let k = 0; k < JOINTS; k++) {
      const i = k * 3;
      if (visRaw[k] < SEEN) hiddenT[k] = t;
      let now = visRaw[k] >= SEEN && t - hiddenT[k] >= SETTLE_MS;
      const speed = norm(p[i] - x[i], p[i + 1] - x[i + 1], p[i + 2] - x[i + 2]) / dt;
      if (now && measured[k] && speed > JUMP_SPEED) {
        hiddenT[k] = t;
        now = false;
        jumped ||= (BODY_JOINTS as readonly number[]).includes(k);
      }
      const moves = now && measured[k] === 1;
      raw[k] = moves ? speed : 0;
      for (let ax = i; ax < i + 3; ax++) {
        const vn = moves ? v[ax] + av * ((p[ax] - x[ax]) / dt - v[ax]) : 0;
        a[ax] = moves ? a[ax] + aa * ((vn - v[ax]) / dt - a[ax]) : 0;
        v[ax] = vn;
        x[ax] = p[ax];
      }
      measured[k] = now ? 1 : 0;
      vis[k] += avis * (visRaw[k] - vis[k]);
    }
    return jumped;
  }

  /** Every angle with its rates and range, read only while its three joints are measured. */
  function angles(dt: number): void {
    const av = dt > 0 ? alpha(VEL_CUTOFF_HZ, dt) : 0;
    const aa = dt > 0 ? alpha(ACC_CUTOFF_HZ, dt) : 0;
    for (let k = 0; k < ANGLE_COUNT; k++) {
      const r = ANGLE_ROWS[k];
      const angle = angleAt(r[0], r[1], r[2]);
      const now = measured[r[0]] * measured[r[1]] * measured[r[2]];
      if (dt > 0 && now && angSeen[k]) {
        const wn = omega[k] + av * ((angle - ang[k]) / dt - omega[k]);
        alph[k] += aa * ((wn - omega[k]) / dt - alph[k]);
        omega[k] = wn;
      } else {
        omega[k] = alph[k] = 0;
      }
      ang[k] = angle;
      angSeen[k] = now;
      if (!now) continue;
      romMin[k] = romSeen[k] ? Math.min(romMin[k], angle) : angle;
      romMax[k] = romSeen[k] ? Math.max(romMax[k], angle) : angle;
      romSeen[k] = 1;
    }
  }

  function trunk(dt: number): void {
    const now = measured[11] * measured[12] * measured[23] * measured[24] === 1;
    const turn = now ? wrap180(yaw(11, 12) - yaw(23, 24)) : 0;
    st.trunkVel = dt > 0 && now && st.hipsSeen
      ? st.trunkVel + alpha(VEL_CUTOFF_HZ, dt) * (wrap180(turn - st.trunk) / dt - st.trunkVel)
      : 0;
    st.trunk = turn;
    st.hipsSeen = now;
  }

  /** The first frame, or the first after a gap: positions without motion. */
  function prime(t: number): void {
    x.set(p);
    v.fill(0);
    a.fill(0);
    raw.fill(0);
    vis.set(visRaw);
    for (let k = 0; k < JOINTS; k++) {
      measured[k] = visRaw[k] >= SEEN ? 1 : 0;
      hiddenT[k] = measured[k] ? -Infinity : t;
    }
    angles(0);
    trunk(0);
    comNow();
    st.height = heightOf();
    st.vup = 0;
    st.plank = plankNow();
    st.ringLen = 0;
    recent.fill(0);
    active.fill(0);
    retracting.fill(0);
    ended.fill(-Infinity);
    peakT.fill(t);
    restartRep(t);
    ke.fill(0);
    st.keTotal = 0;
    st.tPrev = t;
    st.primed = true;
  }

  function restartRep(t: number): void {
    st.repState = 0;
    st.repTop = st.repHi = st.height;
    st.repHiT = st.repDescT = t;
  }

  function ringPush(t: number): void {
    const o = st.ringHead * STROKE_COLS;
    ring[o] = t;
    for (let k = 0; k < STROKE_COLS - 1; k++) ring[o + 1 + k] = x[13 * 3 + k];
    st.ringHead = (st.ringHead + 1) % STROKE_RING;
    if (st.ringLen < STROKE_RING) st.ringLen += 1;
  }

  /** Offset of the n-th oldest remembered frame. */
  const rowAt = (n: number) =>
    ((st.ringHead + STROKE_RING - st.ringLen + n) % STROKE_RING) * STROKE_COLS;

  /**
   * The stroke just thrown, read back from the remembered positions so nothing lags: the peak
   * speed, the length of the stroke around it, and the forearm's centre speed as a share of the
   * wrist's. Intervals heading straight back to the shoulder are the return, not the punch.
   */
  function stroke(side: number): { speed: number; length: number; forearm: number } {
    const w = 7 + side * 3;
    const s = (11 + side) * 3;
    const step = (n: number, c: number, ax: number) =>
      ring[rowAt(n) + c + ax] - ring[rowAt(n - 1) + c + ax];
    const move = (n: number) => norm(step(n, w, 0), step(n, w, 1), step(n, w, 2));
    const pace = (n: number) => (move(n) / (ring[rowAt(n)] - ring[rowAt(n - 1)])) * 1000;
    let best = 0;
    let top = 0;
    for (let n = 1; n < st.ringLen; n++) {
      if (ring[rowAt(n)] < onset[side] - ONSET_LEAD_MS) continue;
      const o = rowAt(n - 1) + w;
      const rx = ring[o] - x[s];
      const ry = ring[o + 1] - x[s + 1];
      const rz = ring[o + 2] - x[s + 2];
      const out = step(n, w, 0) * rx + step(n, w, 1) * ry + step(n, w, 2) * rz;
      if (out < -RETURNING * move(n) * norm(rx, ry, rz)) continue;
      if (pace(n) > top) {
        top = pace(n);
        best = n;
      }
    }
    if (best === 0) return { speed: 0, length: 0, forearm: 0 };
    const along = (n: number) => {
      if (n < 1 || n >= st.ringLen) return 0;
      const d = step(n, w, 0) * step(best, w, 0) + step(n, w, 1) * step(best, w, 1)
        + step(n, w, 2) * step(best, w, 2);
      return d > 0 ? pace(n) : 0;
    };
    let length = move(best);
    for (let n = best - 1; along(n) > 0.1 * top; n--) length += move(n);
    for (let n = best + 1; along(n) > 0.1 * top; n++) length += move(n);
    const e = 1 + side * 3;
    const c = SEGMENTS[4].comPct / 100;
    const mid = (ax: number) => step(best, e, ax) + (step(best, w, ax) - step(best, e, ax)) * c;
    return {
      speed: peak3(along(best - 1), top, along(best + 1)),
      length,
      forearm: norm(mid(0), mid(1), mid(2)) / move(best),
    };
  }

  function peaks(side: number, t: number, dt: number): void {
    const o = side * 3;
    recent[o] = recent[o + 1];
    recent[o + 1] = recent[o + 2];
    recent[o + 2] = raw[15 + side];
    const [r0, r1, r2] = [recent[o], recent[o + 1], recent[o + 2]];
    const sp = r1 >= r0 && r1 >= r2 ? peak3(r0, r1, r2) : r2;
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
    if (!st.boxing || !measured[15 + side] || !measured[11 + side]) {
      active[side] = retracting[side] = 0;
      return;
    }
    const w = (15 + side) * 3;
    const s = (11 + side) * 3;
    const sp = len3(v, 15 + side);
    const rn = dist(15 + side, 11 + side);
    const radial = rn > 0
      ? ((v[w] - v[s]) * (x[w] - x[s]) + (v[w + 1] - v[s + 1]) * (x[w + 1] - x[s + 1])
        + (v[w + 2] - v[s + 2]) * (x[w + 2] - x[s + 2])) / rn
      : 0;
    const reach = reachOf(side);
    if (retracting[side]) {
      if (reach > curReach[side]) {
        curReach[side] = reach;
        reachT[side] = t;
        lastReach[side] = reach;
      } else if (reach < REACH_BACK) {
        retractMs[side] = t - reachT[side];
        retracting[side] = 0;
      }
    }
    if (!active[side]) {
      if (sp > PUNCH_ON && radial > 0 && t - ended[side] >= PUNCH_REFRACTORY_MS) {
        active[side] = 1;
        retracting[side] = 0;
        onset[side] = t;
        curReach[side] = reach;
        reachT[side] = t;
      }
      return;
    }
    if (reach > curReach[side]) {
      curReach[side] = reach;
      reachT[side] = t;
    }
    if (sp >= PUNCH_OFF && radial >= -RETURNING * sp) return;
    active[side] = 0;
    ended[side] = t;
    const k = stroke(side);
    if (k.speed === 0) return;
    const pm = punchMass();
    const v2 = k.speed * k.speed;
    const fore = SEGMENTS[4].massPct * k.forearm * k.forearm;
    retracting[side] = 1;
    punches[side] += 1;
    lastSpeed[side] = k.speed;
    lastForce[side] = (STROKE_FORCE * pm * v2) / k.length;
    lastPower[side] = (STROKE_POWER * pm * v2 * k.speed) / k.length;
    lastEnergy[side] = ((0.5 * st.mass * (SEGMENTS[6].massPct + fore)) / 100) * v2;
    lastReach[side] = curReach[side];
    punchCadence.add(t);
    punchTrend.add(t, k.speed);
  }

  function rep(t: number): void {
    const h = st.height;
    if (!st.plank) {
      restartRep(t);
      return;
    }
    if (st.repState === 0) {
      if (h > st.repHi) st.repHi = h;
      if (h > st.repTop) st.repTop = h;
      if (h >= st.repHi - TOP_BAND_M) st.repDescT = t;
      if (h < st.repHi - REP_RISE_M) {
        st.repState = 1;
        st.repLo = h;
        st.repLoT = t;
      }
    } else if (st.repState === 1) {
      if (h < st.repLo) st.repLo = h;
      if (h <= st.repLo + TOP_BAND_M) st.repLoT = t;
      if (h > st.repLo + REP_RISE_M) {
        st.repState = 2;
        st.repHi = h;
        st.repHiT = t;
        st.repNearT = 0;
      }
    } else {
      if (h > st.repHi) {
        st.repHi = h;
        st.repHiT = t;
      }
      const near = h >= st.repTop - REP_NEAR_TOP_M;
      if (near && st.repNearT === 0) st.repNearT = t;
      // A pause on the way up is part of the rep: it ends at the top, or when the body sinks.
      if ((near && st.vup < REP_TOP_SPEED) || h < st.repHi - REP_RISE_M) {
        st.reps += 1;
        st.repWork = st.mass * GRAVITY * (st.repHi - st.repLo);
        // The slow first and last centimetres cannot be timed, so power leaves both out.
        const topped = st.repNearT > 0;
        const rise = ((topped ? st.repNearT : st.repHiT) - st.repLoT) / 1000;
        const timed = (topped ? st.repTop - REP_NEAR_TOP_M : st.repHi) - st.repLo - TOP_BAND_M;
        st.repPower = rise > 0 ? (st.mass * GRAVITY * timed) / rise : 0;
        st.repTempo = st.repHiT - st.repDescT;
        st.repGain = st.repWork;
        repCadence.add(t);
        repTrend.add(t, st.repPower);
        st.repState = 0;
        st.repDescT = st.repHiT;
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
    out.set(v, OUT.VEL);
    out.set(a, OUT.ACC);
    for (let k = 0; k < JOINTS; k++) out[OUT.SPEED + k] = len3(v, k);
    out.set(vis, OUT.VIS);
    out.set(ang, OUT.ANGLE);
    out.set(omega, OUT.OMEGA);
    out.set(alph, OUT.ALPHA);
    out.set(romMin, OUT.ROM_MIN);
    out.set(romMax, OUT.ROM_MAX);
    out.set(ke, OUT.KE);
    for (let side = 0; side < 2; side++) {
      sc[S.WRIST_SPEED_L + side] = raw[15 + side];
      sc[S.PEAK_SPEED_L + side] = peak[side];
      sc[S.SESSION_PEAK_L + side] = sidePeak[side];
      sc[S.PUNCH_COUNT_L + side] = punches[side];
      sc[S.PUNCH_SPEED_L + side] = lastSpeed[side];
      sc[S.PUNCH_FORCE_L + side] = lastForce[side];
      sc[S.PUNCH_POWER_L + side] = lastPower[side];
      sc[S.PUNCH_ENERGY_L + side] = lastEnergy[side];
      sc[S.PUNCH_REACH_L + side] = lastReach[side];
      sc[S.RETRACT_MS_L + side] = retractMs[side];
    }
    sc[S.COM_X] = com[0];
    sc[S.COM_Y] = com[1];
    sc[S.COM_Z] = com[2];
    sc[S.COM_HEIGHT] = st.height;
    sc[S.COM_VUP] = st.vup;
    sc[S.TRUNK_ROTATION] = st.trunk;
    sc[S.TRUNK_ROTATION_VEL] = st.trunkVel;
    sc[S.HIPS_SEEN] = st.hipsSeen ? 1 : 0;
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
    sc[S.PUNCH_MASS] = punchMass();
    sc[S.SESSION_PEAK] = st.sessionPeak;
    sc[S.KE_TOTAL] = st.keTotal;
    sc[S.MECH_WORK] = st.mechWork;
    sc[S.MET] = met();
    sc[S.KCAL] = st.kcal;
    // Two hands at rest are not asymmetric: the index needs a hand that really moved.
    sc[S.SYM_SPEED] = st.sessionPeak > PUNCH_OFF ? symmetry(sidePeak[0], sidePeak[1]) : 0;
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

  function setBoxing(on: boolean): void {
    if (on && !st.boxing) {
      punchCadence.clear();
      punchTrend.clear();
    }
    st.boxing = on;
  }

  /** One step over the f32 values in `input`: world coordinates, then visibilities. */
  function stepRaw(t: number): void {
    if (!Number.isFinite(t)) return;
    for (let k = 0; k < JOINTS; k++) {
      const seen = input[99 + k];
      visRaw[k] = Number.isFinite(seen) ? Math.min(1, Math.max(0, seen)) : 1;
      for (let i = k * 3; i < k * 3 + 3; i++) {
        // A joint without a place is a joint nobody saw.
        if (!Number.isFinite(input[i])) visRaw[k] = 0;
        p[i] = Number.isFinite(input[i]) ? input[i] : x[i];
      }
    }
    const gap = t - st.tPrev;
    if (!st.primed || Math.abs(gap) > MAX_GAP_MS) {
      if (st.primed) st.resets += 1;
      st.mechPower *= Math.exp(-Math.abs(gap) / 1000 / MET_TAU_S);
      prime(t);
      write();
      return;
    }
    if (!(gap > 0)) return;
    const dt = gap / 1000;
    st.tPrev = t;
    st.steps += 1;
    st.sessionMs += gap;
    const jumped = joints(t, dt);
    angles(dt);
    trunk(dt);
    comNow();
    const h = heightOf();
    st.vup += alpha(VEL_CUTOFF_HZ, dt) * ((h - st.height) / dt - st.vup);
    st.height = h;
    st.plank = plankNow();
    if (jumped) {
      st.jumps += 1;
      st.vup = 0;
      restartRep(t);
    }
    ringPush(t);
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
    setBoxing,
    reset() {
      const { mass, boxing } = st;
      Object.assign(st, fresh, { boxing });
      for (const b of [x, v, a, vis, visRaw, hiddenT, measured, raw, ang, omega, alph, romMin,
        romMax, angSeen, romSeen, com, ring, recent, peak, peakT, sidePeak, active, retracting,
        onset, ended, curReach, reachT, punches, lastSpeed, lastForce, lastPower, lastEnergy,
        lastReach, retractMs, ke]) {
        b.fill(0);
      }
      for (const c of [punchCadence, repCadence, punchTrend, repTrend]) c.clear();
      out.fill(0);
      setMass(mass);
    },
  };
}
