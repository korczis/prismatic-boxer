//! Biomechanics over the world landmarks (metres around the hips) and their visibility:
//! velocity, acceleration and jerk; every joint angle with its angular velocity, angular
//! acceleration and range of motion; the centre of mass after de Leva's segment table, its sway
//! over the feet and the kinetic energy of every segment; trunk rotation; punches (speed, force,
//! energy, reach, retraction, kinetic-chain timing, cadence, fatigue); push-up reps (work, power,
//! tempo, cadence, fatigue); a crude metabolic estimate; symmetry; and detection confidence.
//!
//! Every mass, force, energy, work, power and calorie here is an estimate: the masses come from a
//! population table scaled by a body mass the person sets, and the pose model sees the body, not
//! the forces. Each quantity's formula is in `METRICS` (src/biomech/metrics.ts), from which
//! docs/biomechanics.md is generated; the TypeScript twin (src/kernel/biomech.ts) is the oracle
//! this file is tested against, and every constant, slot and table row below is mirrored there.

use crate::{angle_deg, ANGLE_TABLE};

/// Landmarks per pose.
pub const JOINTS: usize = 33;
/// Values read per step: 33 world landmarks x (x, y, z), then 33 visibilities.
pub const BIO_INPUTS: usize = 132;
/// Angles of ANGLE_TABLE: every pair is (left, right).
pub const ANGLES: usize = 10;
/// Standard gravity, m/s^2.
pub const GRAVITY: f64 = 9.80665;
/// Body mass when the person has not set theirs: a typical adult, labelled as an estimate.
pub const DEFAULT_MASS_KG: f64 = 75.0;
pub const MIN_MASS_KG: f64 = 20.0;
pub const MAX_MASS_KG: f64 = 300.0;
/// Low-pass cutoffs (Hz) of the velocity, acceleration, jerk and visibility estimates.
pub const VEL_CUTOFF_HZ: f64 = 5.0;
pub const ACC_CUTOFF_HZ: f64 = 3.0;
pub const JERK_CUTOFF_HZ: f64 = 2.0;
pub const VIS_CUTOFF_HZ: f64 = 2.0;
/// A gap between frames longer than this restarts the derivatives instead of spiking them.
pub const MAX_GAP_MS: f64 = 250.0;
/// A joint is seen when its visibility reaches this.
pub const SEEN: f64 = 0.5;
/// A punch starts when a wrist moves away from its shoulder faster than this (m/s)...
pub const PUNCH_ON: f64 = 2.5;
/// ...and ends when it slows below this (m/s) or turns back.
pub const PUNCH_OFF: f64 = 0.8;
/// A hand cannot start a new punch sooner than this after its last one ended (ms): the dip
/// before an uppercut and the swing of a hook are part of one punch.
pub const PUNCH_REFRACTORY_MS: f64 = 200.0;
/// A seen body joint that moves faster than this between two frames (m/s) is a tracking jump, not
/// motion: the derivatives restart rather than report it.
pub const JUMP_SPEED: f64 = 12.0;
/// A joint that was hidden is believed again after this long (ms): the smoothing before this kernel
/// still drags it back from where it was guessed.
pub const SETTLE_MS: f64 = 60.0;
/// A wrist's speed is its mean over at least this long (ms): one frame at 25 and 30 fps, two at 60.
pub const SPAN_MS: f64 = 25.0;
/// The longest span, as a share of the stroke's duration, whose loss the peak speed is corrected
/// for: a frame's speed is its mean, which misses the peak of a stroke that lasts few frames.
pub const SAMPLING_MAX: f64 = 0.4;
/// A thrown hand is back when its reach falls below this share of the arm's length.
pub const REACH_BACK: f64 = 0.6;
/// How far before a punch starts the kinetic chain is searched (ms).
pub const CHAIN_WINDOW_MS: f64 = 400.0;
/// A turn slower than this (degrees/s) is landmark noise, not a link of the chain.
pub const CHAIN_MIN_RATE: f64 = 100.0;
/// The peak-speed meter holds a peak this long (ms), then lets it fall at PEAK_DECAY (m/s per s).
pub const PEAK_HOLD_MS: f64 = 1500.0;
pub const PEAK_DECAY: f64 = 2.0;
/// A push-up rep is a descent and a rise of the centre of mass of at least this much (m).
pub const REP_RISE_M: f64 = 0.08;
/// The rise is over when the centre of mass falls this far below its top (m)...
pub const REP_DROP_M: f64 = 0.03;
/// ...or has not climbed TOP_BAND_M for this long (ms): a sticking point is part of the rise.
pub const REP_SETTLE_MS: f64 = 1000.0;
/// The centre of mass is at its top or its bottom within this band (m).
pub const TOP_BAND_M: f64 = 0.01;
/// The body is in a plank when its shoulder-to-ankle line runs this many times further
/// horizontally than vertically.
pub const PLANK_RATIO: f64 = 1.5;
/// A pause this long between punches or reps starts a new set (ms).
pub const SET_GAP_MS: f64 = 6000.0;
/// Weight of the newest interval in the cadence average.
pub const CADENCE_WEIGHT: f64 = 0.3;
/// Time constants (s) of the sway and the metabolic averages.
pub const SWAY_TAU_S: f64 = 2.0;
pub const MET_TAU_S: f64 = 10.0;
/// Muscle efficiency assumed from mechanical to metabolic work, and 1 MET in W per kg.
pub const EFFICIENCY: f64 = 0.25;
pub const MET_W_PER_KG: f64 = 1.163;
pub const J_PER_KCAL: f64 = 4184.0;
/// Frames of the history, and the values of each (see ring_push).
pub const CHAIN_RING: usize = 64;
pub const RING_COLS: usize = 34;

/// de Leva (1996), adjusted Zatsiorsky-Seluyanov parameters, male: each segment from a proximal
/// to a distal point (each the midpoint of two landmarks), its share of body mass (%) and the
/// position of its centre of mass from the proximal point (% of length). Mirrored by `SEGMENTS`
/// in src/kernel/biomech.ts; a test there checks both tables agree.
pub const SEGMENT_TABLE: [(usize, usize, usize, usize, f64, f64); 14] = [
    (0, 0, 0, 0, 6.94, 0.0),        // segment head
    (11, 12, 23, 24, 43.46, 43.1),  // segment trunk
    (11, 11, 13, 13, 2.71, 57.72),  // segment upperArmLeft
    (12, 12, 14, 14, 2.71, 57.72),  // segment upperArmRight
    (13, 13, 15, 15, 1.62, 45.74),  // segment forearmLeft
    (14, 14, 16, 16, 1.62, 45.74),  // segment forearmRight
    (15, 15, 15, 15, 0.61, 0.0),    // segment handLeft
    (16, 16, 16, 16, 0.61, 0.0),    // segment handRight
    (23, 23, 25, 25, 14.16, 40.95), // segment thighLeft
    (24, 24, 26, 26, 14.16, 40.95), // segment thighRight
    (25, 25, 27, 27, 4.33, 44.59),  // segment shankLeft
    (26, 26, 28, 28, 4.33, 44.59),  // segment shankRight
    (27, 27, 27, 27, 1.37, 0.0),    // segment footLeft
    (28, 28, 28, 28, 1.37, 0.0),    // segment footRight
];
pub const SEGMENTS: usize = 14;

/// The punching mass: forearm plus hand of one side, as a share of body mass (%).
pub const PUNCH_MASS_PCT: f64 = SEGMENT_TABLE[4].4 + SEGMENT_TABLE[6].4;

/// The body joints whose confidence is averaged into VIS_MEAN.
pub const BODY_JOINTS: [usize; 13] = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

// The output buffer, block by block.
pub const OUT_VEL: usize = 0;
pub const OUT_ACC: usize = 99;
pub const OUT_SPEED: usize = 198;
pub const OUT_ANGLE: usize = 231;
pub const OUT_OMEGA: usize = 241;
pub const OUT_ALPHA: usize = 251;
pub const OUT_ROM_MIN: usize = 261;
pub const OUT_ROM_MAX: usize = 271;
pub const OUT_VIS: usize = 281;
pub const OUT_KE: usize = 314;
pub const OUT_SCALARS: usize = 328;

// Named scalars, offsets from OUT_SCALARS; a sided one holds the right side at +1. Mirrored by
// `S` in src/kernel/biomech.ts.
pub const S_WRIST_SPEED_L: usize = 0;
pub const S_PEAK_SPEED_L: usize = 2;
pub const S_SESSION_PEAK_L: usize = 4;
pub const S_JERK_L: usize = 6;
pub const S_PUNCH_COUNT_L: usize = 8;
pub const S_PUNCH_SPEED_L: usize = 10;
pub const S_PUNCH_FORCE_L: usize = 12;
pub const S_PUNCH_ENERGY_L: usize = 14;
pub const S_PUNCH_REACH_L: usize = 16;
pub const S_RETRACT_MS_L: usize = 18;
pub const S_COM_X: usize = 20;
pub const S_COM_Y: usize = 21;
pub const S_COM_Z: usize = 22;
pub const S_COM_HEIGHT: usize = 23;
pub const S_SWAY: usize = 24;
pub const S_FEET_SEEN: usize = 25;
pub const S_TRUNK_ROTATION: usize = 26;
pub const S_TRUNK_ROTATION_VEL: usize = 27;
pub const S_HIPS_SEEN: usize = 28;
pub const S_CHAIN_HIP_MS: usize = 29;
pub const S_CHAIN_HIP_OK: usize = 30;
pub const S_CHAIN_SHOULDER_MS: usize = 31;
pub const S_CHAIN_SHOULDER_OK: usize = 32;
pub const S_PUNCH_CADENCE: usize = 33;
pub const S_PUNCH_FATIGUE: usize = 34;
pub const S_REP_COUNT: usize = 35;
pub const S_REP_WORK: usize = 36;
pub const S_REP_POWER: usize = 37;
pub const S_REP_TEMPO_MS: usize = 38;
pub const S_REP_CADENCE: usize = 39;
pub const S_REP_FATIGUE: usize = 40;
pub const S_PLANK: usize = 41;
pub const S_MASS: usize = 42;
pub const S_PUNCH_MASS: usize = 43;
pub const S_SESSION_PEAK: usize = 44;
pub const S_KE_TOTAL: usize = 45;
pub const S_MECH_WORK: usize = 46;
pub const S_MET: usize = 47;
pub const S_KCAL: usize = 48;
pub const S_SYM_SPEED: usize = 49;
pub const S_SYM_ELBOW_ROM: usize = 50;
pub const S_VIS_MEAN: usize = 51;
pub const S_STEPS: usize = 52;
pub const S_RESETS: usize = 53;
pub const S_SESSION_MS: usize = 54;
pub const S_JUMPS: usize = 55;
pub const SCALARS: usize = 56;
pub const OUT_LEN: usize = OUT_SCALARS + SCALARS;

fn alpha(cutoff: f64, dt: f64) -> f64 {
    let tau = 1.0 / (2.0 * core::f64::consts::PI * cutoff);
    1.0 / (1.0 + tau / dt)
}

/// A joint's confidence in 0..=1: 0 for a joint without a finite position, or with a
/// confidence that is missing (NaN) or not finite. Unknown is not seen.
fn confidence(placed: bool, v: f64) -> f64 {
    if placed && v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        0.0
    }
}

/// Weight of a new sample in an exponential average with time constant `tau_s`.
fn decay(dt: f64, tau_s: f64) -> f64 {
    1.0 - (-dt / tau_s).exp()
}

fn wrap180(mut a: f64) -> f64 {
    while a > 180.0 {
        a -= 360.0;
    }
    while a < -180.0 {
        a += 360.0;
    }
    a
}

/// Symmetry index (%): 0 when both sides agree, 200 when one of them is zero.
fn symmetry(l: f64, r: f64) -> f64 {
    if l + r > 0.0 {
        200.0 * (l - r).abs() / (l + r)
    } else {
        0.0
    }
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn len(a: [f64; 3]) -> f64 {
    dot(a, a).sqrt()
}

fn diff(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/// A least-squares trend over a set (a value per punch or rep): its change over the set as a
/// share of its mean (%), negative when it falls.
#[derive(Clone, Copy)]
struct Trend {
    n: f64,
    sx: f64,
    sy: f64,
    sxy: f64,
    sxx: f64,
    last_t: f64,
}

impl Trend {
    const fn new() -> Self {
        Self { n: 0.0, sx: 0.0, sy: 0.0, sxy: 0.0, sxx: 0.0, last_t: 0.0 }
    }

    fn add(&mut self, t_ms: f64, y: f64) {
        if self.n > 0.0 && t_ms - self.last_t > SET_GAP_MS {
            *self = Self::new();
        }
        let x = self.n;
        self.n += 1.0;
        self.sx += x;
        self.sy += y;
        self.sxy += x * y;
        self.sxx += x * x;
        self.last_t = t_ms;
    }

    fn percent(&self) -> f64 {
        let d = self.n * self.sxx - self.sx * self.sx;
        if self.n < 3.0 || d == 0.0 || self.sy == 0.0 {
            return 0.0;
        }
        let slope = (self.n * self.sxy - self.sx * self.sy) / d;
        100.0 * slope * (self.n - 1.0) / (self.sy / self.n)
    }
}

/// An average interval between events, as events per minute.
#[derive(Clone, Copy)]
struct Cadence {
    last: f64,
    interval: f64,
    seen: bool,
}

impl Cadence {
    const fn new() -> Self {
        Self { last: 0.0, interval: 0.0, seen: false }
    }

    fn add(&mut self, t_ms: f64) {
        if self.seen {
            let gap = t_ms - self.last;
            if gap > SET_GAP_MS {
                self.interval = 0.0;
            } else if self.interval == 0.0 {
                self.interval = gap;
            } else {
                self.interval += CADENCE_WEIGHT * (gap - self.interval);
            }
        }
        self.last = t_ms;
        self.seen = true;
    }

    fn per_minute(&self) -> f64 {
        if self.interval > 0.0 {
            60000.0 / self.interval
        } else {
            0.0
        }
    }
}

/// The kinematic state carried from frame to frame.
pub struct Biomech {
    mass: f64,
    primed: bool,
    t_prev: f64,
    x: [f64; 99],
    x_seen: [f64; 99],
    t_seen: [f64; JOINTS],
    live: [bool; JOINTS],
    hidden_t: [f64; JOINTS],
    ok: [bool; JOINTS],
    v: [f64; 99],
    a: [f64; 99],
    vis: [f64; JOINTS],
    vis_raw: [f64; JOINTS],
    jerk: [f64; 6],
    ang: [f64; ANGLES],
    ang_seen: [f64; ANGLES],
    ang_t: [f64; ANGLES],
    ang_live: [bool; ANGLES],
    omega: [f64; ANGLES],
    alpha: [f64; ANGLES],
    rom_min: [f64; ANGLES],
    rom_max: [f64; ANGLES],
    rom_seen: [bool; ANGLES],
    com: [f64; 3],
    com_mean: [f64; 2],
    com_var: f64,
    height: f64,
    feet: bool,
    plank: bool,
    trunk: f64,
    trunk_vel: f64,
    hips_seen: bool,
    ring: [[f64; RING_COLS]; CHAIN_RING],
    ring_head: usize,
    ring_len: usize,
    chain: [f64; 4],
    speed: [f64; 2],
    peak: [f64; 2],
    peak_t: [f64; 2],
    side_peak: [f64; 2],
    session_peak: f64,
    active: [bool; 2],
    onset: [f64; 2],
    ended: [f64; 2],
    cur_speed: [f64; 2],
    fast_t: [f64; 2],
    fast_span: [f64; 2],
    fast_step: [f64; 2],
    cur_energy: [f64; 2],
    stroke: [f64; 2],
    cur_reach: [f64; 2],
    reach_t: [f64; 2],
    retracting: [bool; 2],
    blocked: [bool; 2],
    punches: [f64; 2],
    last_speed: [f64; 2],
    last_force: [f64; 2],
    last_energy: [f64; 2],
    last_reach: [f64; 2],
    retract_ms: [f64; 2],
    punch_cadence: Cadence,
    punch_trend: Trend,
    rep_state: u8,
    rep_top: f64,
    rep_top_t: f64,
    rep_lo: f64,
    rep_lo_h: f64,
    rep_lo_t: f64,
    rep_hi: f64,
    rep_end: f64,
    rep_end_t: f64,
    rep_desc_t: f64,
    reps: f64,
    rep_work: f64,
    rep_gain: f64,
    rep_power: f64,
    rep_tempo: f64,
    rep_cadence: Cadence,
    rep_trend: Trend,
    ke: [f64; SEGMENTS],
    ke_total: f64,
    mech_work: f64,
    mech_power: f64,
    kcal: f64,
    steps: f64,
    resets: f64,
    jumps: f64,
    session_ms: f64,
    pub out: [f32; OUT_LEN],
}

impl Biomech {
    pub const fn new() -> Self {
        Self {
            mass: DEFAULT_MASS_KG,
            primed: false,
            t_prev: 0.0,
            x: [0.0; 99],
            x_seen: [0.0; 99],
            t_seen: [0.0; JOINTS],
            live: [false; JOINTS],
            hidden_t: [f64::NEG_INFINITY; JOINTS],
            ok: [false; JOINTS],
            v: [0.0; 99],
            a: [0.0; 99],
            vis: [0.0; JOINTS],
            vis_raw: [0.0; JOINTS],
            jerk: [0.0; 6],
            ang: [0.0; ANGLES],
            ang_seen: [0.0; ANGLES],
            ang_t: [0.0; ANGLES],
            ang_live: [false; ANGLES],
            omega: [0.0; ANGLES],
            alpha: [0.0; ANGLES],
            rom_min: [0.0; ANGLES],
            rom_max: [0.0; ANGLES],
            rom_seen: [false; ANGLES],
            com: [0.0; 3],
            com_mean: [0.0; 2],
            com_var: 0.0,
            height: 0.0,
            feet: false,
            plank: false,
            trunk: 0.0,
            trunk_vel: 0.0,
            hips_seen: false,
            ring: [[0.0; RING_COLS]; CHAIN_RING],
            ring_head: 0,
            ring_len: 0,
            chain: [0.0; 4],
            speed: [0.0; 2],
            peak: [0.0; 2],
            peak_t: [0.0; 2],
            side_peak: [0.0; 2],
            session_peak: 0.0,
            active: [false; 2],
            onset: [0.0; 2],
            ended: [f64::NEG_INFINITY; 2],
            cur_speed: [0.0; 2],
            fast_t: [0.0; 2],
            fast_span: [0.0; 2],
            fast_step: [0.0; 2],
            cur_energy: [0.0; 2],
            stroke: [0.0; 2],
            cur_reach: [0.0; 2],
            reach_t: [0.0; 2],
            retracting: [false; 2],
            blocked: [false; 2],
            punches: [0.0; 2],
            last_speed: [0.0; 2],
            last_force: [0.0; 2],
            last_energy: [0.0; 2],
            last_reach: [0.0; 2],
            retract_ms: [0.0; 2],
            punch_cadence: Cadence::new(),
            punch_trend: Trend::new(),
            rep_state: 0,
            rep_top: 0.0,
            rep_top_t: 0.0,
            rep_lo: 0.0,
            rep_lo_h: 0.0,
            rep_lo_t: 0.0,
            rep_hi: 0.0,
            rep_end: 0.0,
            rep_end_t: 0.0,
            rep_desc_t: 0.0,
            reps: 0.0,
            rep_work: 0.0,
            rep_gain: 0.0,
            rep_power: 0.0,
            rep_tempo: 0.0,
            rep_cadence: Cadence::new(),
            rep_trend: Trend::new(),
            ke: [0.0; SEGMENTS],
            ke_total: 0.0,
            mech_work: 0.0,
            mech_power: 0.0,
            kcal: 0.0,
            steps: 0.0,
            resets: 0.0,
            jumps: 0.0,
            session_ms: 0.0,
            out: [0.0; OUT_LEN],
        }
    }

    /// Sets the body mass (kg); a value outside MIN..=MAX or not finite means the default.
    pub fn set_mass(&mut self, kg: f64) {
        self.mass = if kg.is_finite() && (MIN_MASS_KG..=MAX_MASS_KG).contains(&kg) {
            kg
        } else {
            DEFAULT_MASS_KG
        };
        self.out[OUT_SCALARS + S_MASS] = self.mass as f32;
        self.out[OUT_SCALARS + S_PUNCH_MASS] = self.punch_mass() as f32;
    }

    pub fn mass(&self) -> f64 {
        self.mass
    }

    fn punch_mass(&self) -> f64 {
        self.mass * PUNCH_MASS_PCT / 100.0
    }

    /// Forgets everything but the body mass.
    pub fn reset(&mut self) {
        let mass = self.mass;
        *self = Self::new();
        self.set_mass(mass);
    }

    fn p(&self, k: usize) -> [f64; 3] {
        [self.x[k * 3], self.x[k * 3 + 1], self.x[k * 3 + 2]]
    }

    fn vel(&self, k: usize) -> [f64; 3] {
        [self.v[k * 3], self.v[k * 3 + 1], self.v[k * 3 + 2]]
    }

    fn mid(&self, i: usize, j: usize) -> [f64; 3] {
        let (a, b) = (self.p(i), self.p(j));
        [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0, (a[2] + b[2]) / 2.0]
    }

    fn vmid(&self, i: usize, j: usize) -> [f64; 3] {
        let (a, b) = (self.vel(i), self.vel(j));
        [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0, (a[2] + b[2]) / 2.0]
    }

    /// Which joints to believe: visible, and for SETTLE_MS.
    fn seen_step(&mut self, t_ms: f64) {
        for k in 0..JOINTS {
            if self.vis_raw[k] < SEEN {
                self.hidden_t[k] = t_ms;
            }
            self.ok[k] = t_ms - self.hidden_t[k] > SETTLE_MS;
        }
    }

    /// The translational kinetic energy of one segment: 1/2 m v^2 at its centre of mass. A segment
    /// moves only while the model sees both its ends: a guessed leg burns nothing.
    fn kinetic(&self, row: usize) -> f64 {
        let (pa, pb, da, db, pct, at) = SEGMENT_TABLE[row];
        if !(self.live[pa] && self.live[pb] && self.live[da] && self.live[db]) {
            return 0.0;
        }
        let p = self.vmid(pa, pb);
        let d = self.vmid(da, db);
        let mut v2 = 0.0;
        for ax in 0..3 {
            let v = p[ax] + (d[ax] - p[ax]) * at / 100.0;
            v2 += v * v;
        }
        0.5 * self.mass * pct / 100.0 * v2
    }

    fn angles_now(&self) -> [f64; ANGLES] {
        let mut out = [0.0; ANGLES];
        for (k, (a, b, c)) in ANGLE_TABLE.iter().enumerate() {
            out[k] = angle_deg(self.p(*a), self.p(*b), self.p(*c));
        }
        out
    }

    /// The centre of mass: the mass-weighted mean of every segment's centre.
    fn com_now(&self) -> [f64; 3] {
        let mut c = [0.0; 3];
        let mut total = 0.0;
        for (pa, pb, da, db, pct, at) in SEGMENT_TABLE.iter() {
            let p = self.mid(*pa, *pb);
            let d = self.mid(*da, *db);
            for ax in 0..3 {
                c[ax] += (p[ax] + (d[ax] - p[ax]) * at / 100.0) * pct;
            }
            total += pct;
        }
        [c[0] / total, c[1] / total, c[2] / total]
    }

    /// Height of the centre of mass above the wrists (y points down in the world frame).
    fn height_of(&self, com: [f64; 3]) -> f64 {
        (self.x[15 * 3 + 1] + self.x[16 * 3 + 1]) / 2.0 - com[1]
    }

    fn plank_now(&self) -> bool {
        let s = self.mid(11, 12);
        let a = self.mid(27, 28);
        let (dx, dy, dz) = (a[0] - s[0], a[1] - s[1], a[2] - s[2]);
        let wrists = (self.x[15 * 3 + 1] + self.x[16 * 3 + 1]) / 2.0;
        (dx * dx + dz * dz).sqrt() > PLANK_RATIO * dy.abs() && wrists > s[1]
    }

    /// Heading of the line from landmark i to j in the horizontal plane, degrees.
    fn yaw(&self, i: usize, j: usize) -> f64 {
        let d = diff(self.p(j), self.p(i));
        d[2].atan2(d[0]).to_degrees()
    }

    fn reach(&self, side: usize) -> f64 {
        let (s, e, w) = (self.p(11 + side), self.p(13 + side), self.p(15 + side));
        let arm = len(diff(e, s)) + len(diff(w, e));
        if arm > 0.0 {
            len(diff(w, s)) / arm
        } else {
            0.0
        }
    }

    fn prime(&mut self, t_ms: f64, p: &[f64; 99]) {
        self.x = *p;
        self.x_seen = *p;
        self.t_seen = [t_ms; JOINTS];
        self.live = self.ok;
        self.v = [0.0; 99];
        self.a = [0.0; 99];
        self.vis = self.vis_raw;
        self.jerk = [0.0; 6];
        self.ang_live = [false; ANGLES];
        self.omega = [0.0; ANGLES];
        self.alpha = [0.0; ANGLES];
        self.angles_step(t_ms);
        self.com = self.com_now();
        self.feet = false;
        self.sway_step(0.0);
        self.height = self.height_of(self.com);
        self.plank = self.plank_now();
        self.hips_seen = false;
        self.trunk = 0.0;
        self.trunk_step(1.0, 1.0);
        self.ring_len = 0;
        self.ring_push(t_ms);
        self.speed = [0.0; 2];
        self.active = [false; 2];
        self.retracting = [false; 2];
        self.blocked = [false; 2];
        self.rep_state = 0;
        self.rep_top = self.height;
        self.rep_desc_t = t_ms;
        self.ke = [0.0; SEGMENTS];
        self.ke_total = 0.0;
        self.t_prev = t_ms;
        self.primed = true;
    }

    /// Velocity, acceleration and jerk of joint k. They come from the frames that see the joint: a
    /// hidden one keeps its motion for MAX_GAP_MS, then stands still until it is seen again.
    fn joint_step(&mut self, k: usize, t_ms: f64, p: &[f64; 99]) {
        let gap = t_ms - self.t_seen[k];
        let wrist = k == 15 || k == 16;
        if self.live[k] && gap > MAX_GAP_MS {
            self.live[k] = false;
            for i in k * 3..k * 3 + 3 {
                self.v[i] = 0.0;
                self.a[i] = 0.0;
                if wrist {
                    self.jerk[i - 45] = 0.0;
                }
            }
        }
        if self.ok[k] {
            if self.live[k] {
                let dt = gap / 1000.0;
                let av = alpha(VEL_CUTOFF_HZ, dt);
                let aa = alpha(ACC_CUTOFF_HZ, dt);
                let aj = alpha(JERK_CUTOFF_HZ, dt);
                for i in k * 3..k * 3 + 3 {
                    let vn = self.v[i] + av * ((p[i] - self.x_seen[i]) / dt - self.v[i]);
                    let an = self.a[i] + aa * ((vn - self.v[i]) / dt - self.a[i]);
                    if wrist {
                        let j = i - 45;
                        self.jerk[j] += aj * ((an - self.a[i]) / dt - self.jerk[j]);
                    }
                    self.a[i] = an;
                    self.v[i] = vn;
                }
            }
            self.live[k] = true;
            self.t_seen[k] = t_ms;
            self.x_seen[k * 3..k * 3 + 3].copy_from_slice(&p[k * 3..k * 3 + 3]);
        }
        self.x[k * 3..k * 3 + 3].copy_from_slice(&p[k * 3..k * 3 + 3]);
    }

    /// Every angle; its rates and its range only from frames that see all three joints.
    fn angles_step(&mut self, t_ms: f64) {
        self.ang = self.angles_now();
        for (k, (a, b, c)) in ANGLE_TABLE.iter().enumerate() {
            let gap = t_ms - self.ang_t[k];
            if self.ang_live[k] && gap > MAX_GAP_MS {
                self.ang_live[k] = false;
                self.omega[k] = 0.0;
                self.alpha[k] = 0.0;
            }
            if !(self.ok[*a] && self.ok[*b] && self.ok[*c]) {
                continue;
            }
            let now = self.ang[k];
            if self.ang_live[k] {
                let dt = gap / 1000.0;
                let av = alpha(VEL_CUTOFF_HZ, dt);
                let wn = self.omega[k] + av * ((now - self.ang_seen[k]) / dt - self.omega[k]);
                let aa = alpha(ACC_CUTOFF_HZ, dt);
                self.alpha[k] += aa * ((wn - self.omega[k]) / dt - self.alpha[k]);
                self.omega[k] = wn;
            }
            self.ang_live[k] = true;
            self.ang_seen[k] = now;
            self.ang_t[k] = t_ms;
            if !self.rom_seen[k] || now < self.rom_min[k] {
                self.rom_min[k] = now;
            }
            if !self.rom_seen[k] || now > self.rom_max[k] {
                self.rom_max[k] = now;
            }
            self.rom_seen[k] = true;
        }
    }

    /// Sway of the centre of mass over the feet: the world frame rides on the hips, so the ankles
    /// are the only still point in it.
    fn sway_step(&mut self, dt: f64) {
        const FEET: [usize; 4] = [23, 24, 27, 28];
        if !FEET.iter().all(|k| self.live[*k]) {
            self.feet = false;
            self.com_var = 0.0;
            return;
        }
        if !FEET.iter().all(|k| self.ok[*k]) {
            return;
        }
        let ankles = self.mid(27, 28);
        let (cx, cz) = (self.com[0] - ankles[0], self.com[2] - ankles[2]);
        if !self.feet {
            self.feet = true;
            self.com_mean = [cx, cz];
            self.com_var = 0.0;
            return;
        }
        let ks = decay(dt, SWAY_TAU_S);
        let (dx, dz) = (cx - self.com_mean[0], cz - self.com_mean[1]);
        self.com_mean[0] += ks * dx;
        self.com_mean[1] += ks * dz;
        self.com_var += ks * (dx * dx + dz * dz - self.com_var);
    }

    /// One frame at `t_ms`: 99 world coordinates then 33 visibilities. The first frame (or the
    /// first after a gap) primes the state with zero motion; a frame that does not move time
    /// forward changes nothing; a coordinate that is not finite repeats its last value and hides
    /// its joint, and a visibility that is missing or not finite reads as 0: an unknown
    /// confidence is never evidence that a joint is seen (the analysers' `visibility()`).
    pub fn step(&mut self, t_ms: f64, input: &[f32]) {
        let mut p = [0.0f64; 99];
        for (i, slot) in p.iter_mut().enumerate() {
            let v = input.get(i).copied().unwrap_or(f32::NAN) as f64;
            *slot = if v.is_finite() { v } else if self.primed { self.x[i] } else { 0.0 };
        }
        for k in 0..JOINTS {
            let v = input.get(99 + k).copied().unwrap_or(f32::NAN) as f64;
            let placed = (k * 3..k * 3 + 3).all(|i| input.get(i).is_some_and(|c| c.is_finite()));
            self.vis_raw[k] = confidence(placed, v);
        }
        if !self.primed {
            self.seen_step(t_ms);
            self.prime(t_ms, &p);
            self.write();
            return;
        }
        let gap = t_ms - self.t_prev;
        if !(gap > 0.0) {
            return;
        }
        self.seen_step(t_ms);
        if gap > MAX_GAP_MS {
            self.resets += 1.0;
            self.mech_power *= (-gap / 1000.0 / MET_TAU_S).exp();
            self.prime(t_ms, &p);
            self.write();
            return;
        }
        let dt = gap / 1000.0;
        let mut jump = 0.0f64;
        for k in BODY_JOINTS.iter() {
            // A hidden joint is the model's guess (legs under a desk): its leaps restart nothing,
            // and a joint seen again after a while may be anywhere.
            let away = t_ms - self.t_seen[*k];
            if !self.ok[*k] || !self.live[*k] || away > MAX_GAP_MS {
                continue;
            }
            let d = [p[k * 3] - self.x_seen[k * 3], p[k * 3 + 1] - self.x_seen[k * 3 + 1],
                p[k * 3 + 2] - self.x_seen[k * 3 + 2]];
            jump = jump.max(len(d) / (away.max(SPAN_MS) / 1000.0));
        }
        if jump > JUMP_SPEED {
            self.jumps += 1.0;
            self.prime(t_ms, &p);
            self.write();
            return;
        }
        self.t_prev = t_ms;
        self.steps += 1.0;
        self.session_ms += gap;
        let avis = alpha(VIS_CUTOFF_HZ, dt);
        for k in 0..JOINTS {
            self.joint_step(k, t_ms, &p);
            self.vis[k] += avis * (self.vis_raw[k] - self.vis[k]);
        }
        self.angles_step(t_ms);
        self.com = self.com_now();
        self.sway_step(dt);
        self.height = self.height_of(self.com);
        self.plank = self.plank_now();
        self.trunk_step(dt, alpha(VEL_CUTOFF_HZ, dt));
        self.ring_push(t_ms);
        self.turn_rates(t_ms);
        for side in 0..2 {
            self.punch(side, t_ms, dt);
        }
        self.rep(t_ms);
        self.energy(dt);
        self.write();
    }

    fn trunk_step(&mut self, dt: f64, av: f64) {
        let was = self.hips_seen;
        self.hips_seen = self.ok[23] && self.ok[24];
        if !self.hips_seen {
            self.trunk_vel = 0.0;
            return;
        }
        let r = wrap180(self.yaw(11, 12) - self.yaw(23, 24));
        // What turned while the hips were hidden did not turn in this frame.
        self.trunk_vel = if was {
            self.trunk_vel + av * (wrap180(r - self.trunk) / dt - self.trunk_vel)
        } else {
            0.0
        };
        self.trunk = r;
    }

    /// Adds this frame to the ring: time; hip and shoulder turn rate; wrist speeds; wrists and hips
    /// seen; hip and shoulder heading; landmarks 11 to 16 (from 10); wrist moves (from 28).
    fn ring_push(&mut self, t_ms: f64) {
        let mut row = [0.0; RING_COLS];
        row[0] = t_ms;
        row[5] = if self.ok[15] { 1.0 } else { 0.0 };
        row[6] = if self.ok[16] { 1.0 } else { 0.0 };
        row[7] = if self.hips_seen { 1.0 } else { 0.0 };
        row[8] = self.yaw(23, 24);
        row[9] = self.yaw(11, 12);
        row[10..28].copy_from_slice(&self.x[33..51]);
        self.ring[self.ring_head] = row;
        self.ring_head = (self.ring_head + 1) % CHAIN_RING;
        if self.ring_len < CHAIN_RING {
            self.ring_len += 1;
        }
    }

    /// The index of the row `n` frames back in the ring (0: this frame).
    fn row_at(&self, n: usize) -> usize {
        (self.ring_head + 2 * CHAIN_RING - 1 - n) % CHAIN_RING
    }

    /// The newest row at least `ms` back whose column `col` is set.
    fn row_before(&self, t_ms: f64, ms: f64, col: usize) -> Option<usize> {
        for n in 1..self.ring_len {
            let i = self.row_at(n);
            let away = t_ms - self.ring[i][0];
            if away > MAX_GAP_MS {
                return None;
            }
            if away >= ms && self.ring[i][col] > 0.0 {
                return Some(i);
            }
        }
        None
    }

    /// How fast the hips and the shoulders turn, over the same span as the wrists' speed.
    fn turn_rates(&mut self, t_ms: f64) {
        let o = self.row_at(0);
        if let Some(b) = self.row_before(t_ms, SPAN_MS, 7) {
            if self.ring[o][7] > 0.0 {
                self.ring[o][1] = wrap180(self.ring[o][8] - self.ring[b][8]).abs()
                    / ((t_ms - self.ring[b][0]) / 1000.0);
            }
        }
        if let Some(b) = self.row_before(t_ms, SPAN_MS, 0) {
            self.ring[o][2] = wrap180(self.ring[o][9] - self.ring[b][9]).abs()
                / ((t_ms - self.ring[b][0]) / 1000.0);
        }
    }

    /// Three values of a ring row from column `c`.
    fn cell(&self, row: usize, c: usize) -> [f64; 3] {
        [self.ring[row][c], self.ring[row][c + 1], self.ring[row][c + 2]]
    }

    /// Distance from the shoulder to the wrist of a side in a ring row.
    fn arm_of(&self, row: usize, side: usize) -> f64 {
        len(diff(self.cell(row, 22 + side * 3), self.cell(row, 10 + side * 3)))
    }

    /// Distance a wrist moved between two ring rows.
    fn path_of(&self, o: usize, b: usize, side: usize) -> f64 {
        len(diff(self.cell(o, 22 + side * 3), self.cell(b, 22 + side * 3)))
    }

    /// When the hips and the shoulders turned fastest before the wrist did, over this punch.
    fn chain_of(&mut self, side: usize) {
        let mut from = self.onset[side] - CHAIN_WINDOW_MS;
        for ended in self.ended {
            if ended > from && ended <= self.onset[side] {
                from = ended;
            }
        }
        for c in 0..2 {
            let mut best = 0.0;
            let mut at = 0.0;
            for n in (0..self.ring_len).rev() {
                let row = &self.ring[self.row_at(n)];
                if row[0] >= from && row[1 + c] > best {
                    best = row[1 + c];
                    at = row[0];
                }
            }
            let ok = best >= CHAIN_MIN_RATE;
            self.chain[c * 2] = if ok { self.fast_t[side] - at } else { 0.0 };
            self.chain[c * 2 + 1] = if ok { 1.0 } else { 0.0 };
        }
    }

    fn peaks(&mut self, side: usize, t_ms: f64, dt: f64) {
        let sp = self.speed[side];
        if sp >= self.peak[side] {
            self.peak[side] = sp;
            self.peak_t[side] = t_ms;
        } else if t_ms - self.peak_t[side] > PEAK_HOLD_MS {
            self.peak[side] = (self.peak[side] - PEAK_DECAY * dt).max(sp);
        }
        if sp > self.side_peak[side] {
            self.side_peak[side] = sp;
        }
        if sp > self.session_peak {
            self.session_peak = sp;
        }
    }

    /// The path of the stroke up to this frame: back while the hand was fast and going out.
    fn stroke_so_far(&self, side: usize) -> f64 {
        let mut path = 0.0;
        for n in 1..self.ring_len {
            let (o, b) = (self.row_at(n - 1), self.row_at(n));
            if self.ring[o][3 + side] < PUNCH_OFF || self.arm_of(b, side) >= self.arm_of(o, side) {
                break;
            }
            path += self.path_of(o, b, side);
        }
        path
    }

    /// A wrist's mean speed over the last SPAN_MS or more, and the punch it belongs to. Nothing is
    /// low-passed: a filter slow enough to calm a derivative is slower than a punch.
    fn punch(&mut self, side: usize, t_ms: f64, dt: f64) {
        let o = self.row_at(0);
        let before = if self.ring[o][5 + side] > 0.0 {
            self.row_before(t_ms, SPAN_MS, 5 + side)
        } else {
            None
        };
        self.speed[side] = 0.0;
        let Some(b) = before else {
            if t_ms - self.t_seen[15 + side] > MAX_GAP_MS {
                self.active[side] = false;
                self.retracting[side] = false;
            }
            self.peaks(side, t_ms, dt);
            return;
        };
        let span = (t_ms - self.ring[b][0]) / 1000.0;
        let (w, e, m) = (22 + side * 3, 16 + side * 3, 28 + side * 3);
        let (forearm, hand) = (SEGMENT_TABLE[4], SEGMENT_TABLE[6]);
        let mut energy = 0.0;
        let mut along = 0.0;
        for ax in 0..3 {
            let step = self.ring[o][w + ax] - self.ring[b][w + ax];
            let ve = (self.ring[o][e + ax] - self.ring[b][e + ax]) / span;
            let vw = step / span;
            let vf = ve + (vw - ve) * forearm.5 / 100.0;
            energy += 0.5 * self.mass / 100.0 * (forearm.4 * vf * vf + hand.4 * vw * vw);
            along += step * self.ring[b][m + ax];
            self.ring[o][m + ax] = step;
        }
        let sp = self.path_of(o, b, side) / span;
        self.speed[side] = sp;
        self.ring[o][3 + side] = sp;
        self.peaks(side, t_ms, dt);
        let reach = self.reach(side);
        if self.retracting[side] {
            if reach > self.cur_reach[side] {
                self.cur_reach[side] = reach;
                self.reach_t[side] = t_ms;
                self.last_reach[side] = reach;
            } else if reach < REACH_BACK {
                self.retract_ms[side] = t_ms - self.reach_t[side];
                self.retracting[side] = false;
            }
        }
        if !self.active[side] {
            let out = sp > PUNCH_ON && self.arm_of(o, side) > self.arm_of(b, side);
            // A stroke already under way when the rest ends is not half a punch.
            let resting = t_ms - self.ended[side] < PUNCH_REFRACTORY_MS;
            self.blocked[side] = out && (self.blocked[side] || resting);
            if out && !self.blocked[side] {
                self.active[side] = true;
                self.retracting[side] = false;
                self.onset[side] = t_ms;
                self.cur_speed[side] = sp;
                self.fast_t[side] = t_ms;
                self.fast_span[side] = span;
                self.fast_step[side] = dt;
                self.cur_energy[side] = energy;
                self.stroke[side] = self.stroke_so_far(side);
                self.cur_reach[side] = reach;
                self.reach_t[side] = t_ms;
            }
            return;
        }
        if reach > self.cur_reach[side] {
            self.cur_reach[side] = reach;
            self.reach_t[side] = t_ms;
        }
        // The stroke is over when the hand slows down or turns back on its last move; a fast
        // return turns between two frames, so waiting for a slow frame would join it to the punch.
        // A circling hand does neither: it bends its way a little every frame.
        if along >= 0.0 && sp >= PUNCH_OFF {
            let last = self.row_before(t_ms, 0.0, 5 + side).unwrap_or(b);
            self.stroke[side] += self.path_of(o, last, side);
            if energy > self.cur_energy[side] {
                self.cur_energy[side] = energy;
            }
            if sp > self.cur_speed[side] {
                self.cur_speed[side] = sp;
                self.fast_t[side] = t_ms;
                self.fast_span[side] = span;
                self.fast_step[side] = dt;
            }
            return;
        }
        self.active[side] = false;
        self.retracting[side] = true;
        self.punches[side] += 1.0;
        let k = peak_of_mean(
            self.cur_speed[side],
            self.fast_span[side],
            self.fast_step[side],
            self.stroke[side],
        );
        self.last_speed[side] = self.cur_speed[side] * k;
        self.last_energy[side] = self.cur_energy[side] * k * k;
        // a record is never below a punch it saw
        self.side_peak[side] = self.side_peak[side].max(self.last_speed[side]);
        self.session_peak = self.session_peak.max(self.last_speed[side]);
        // The energy goes into the arm and out of it again along the stroke.
        self.last_force[side] = if self.stroke[side] > 0.0 {
            2.0 * self.last_energy[side] / self.stroke[side]
        } else {
            0.0
        };
        self.last_reach[side] = self.cur_reach[side];
        self.punch_cadence.add(t_ms);
        self.punch_trend.add(t_ms, self.cur_speed[side]);
        self.chain_of(side);
        self.ended[side] = t_ms;
    }

    /// Closes the rep whose rise ended at rep_end_t. Its power is the mean between the last moment
    /// at the bottom and that end, so a pause at either end is no part of it.
    fn rep_done(&mut self) {
        self.reps += 1.0;
        self.rep_work = self.mass * GRAVITY * (self.rep_hi - self.rep_lo);
        let rise = (self.rep_end_t - self.rep_lo_t) / 1000.0;
        self.rep_power = self.mass * GRAVITY * (self.rep_end - self.rep_lo_h) / rise;
        self.rep_tempo = self.rep_end_t - self.rep_desc_t;
        self.rep_gain = self.rep_work;
        self.rep_cadence.add(self.rep_end_t);
        self.rep_trend.add(self.rep_end_t, self.rep_power);
        self.rep_state = 0;
        self.rep_top = self.rep_hi;
        self.rep_desc_t = self.rep_top_t;
    }

    fn rep(&mut self, t_ms: f64) {
        let h = self.height;
        if !self.plank {
            if self.rep_state == 2 {
                self.rep_done();
            }
            self.rep_state = 0;
            self.rep_top = h;
            return;
        }
        match self.rep_state {
            0 => {
                if h > self.rep_top {
                    self.rep_top = h;
                }
                if h >= self.rep_top - TOP_BAND_M {
                    self.rep_desc_t = t_ms;
                }
                if h < self.rep_top - REP_RISE_M {
                    self.rep_state = 1;
                    self.rep_lo = h;
                    self.rep_lo_h = h;
                    self.rep_lo_t = t_ms;
                }
            }
            1 => {
                if h < self.rep_lo {
                    self.rep_lo = h;
                }
                if h <= self.rep_lo + TOP_BAND_M {
                    self.rep_lo_h = h;
                    self.rep_lo_t = t_ms;
                }
                if h > self.rep_lo + REP_RISE_M {
                    self.rep_state = 2;
                    self.rep_hi = h;
                    self.rep_end = h;
                    self.rep_top_t = t_ms;
                    self.rep_end_t = t_ms;
                }
            }
            _ => {
                if h > self.rep_hi {
                    self.rep_hi = h;
                }
                if h >= self.rep_hi - TOP_BAND_M {
                    self.rep_top_t = t_ms;
                }
                if h > self.rep_end + TOP_BAND_M {
                    self.rep_end = h;
                    self.rep_end_t = t_ms;
                }
                if h < self.rep_hi - REP_DROP_M || t_ms - self.rep_end_t > REP_SETTLE_MS {
                    self.rep_done();
                }
            }
        }
    }

    fn energy(&mut self, dt: f64) {
        let mut total = 0.0;
        for row in 0..SEGMENTS {
            self.ke[row] = self.kinetic(row);
            total += self.ke[row];
        }
        let gain = (total - self.ke_total).max(0.0) + self.rep_gain;
        self.rep_gain = 0.0;
        self.ke_total = total;
        self.mech_work += gain;
        let km = decay(dt, MET_TAU_S);
        self.mech_power += km * (gain / dt - self.mech_power);
        let met = self.met();
        self.kcal += met * MET_W_PER_KG * self.mass * dt / J_PER_KCAL;
    }

    fn met(&self) -> f64 {
        1.0 + self.mech_power / EFFICIENCY / (MET_W_PER_KG * self.mass)
    }

    fn write(&mut self) {
        for i in 0..99 {
            self.out[OUT_VEL + i] = self.v[i] as f32;
            self.out[OUT_ACC + i] = self.a[i] as f32;
        }
        for k in 0..JOINTS {
            self.out[OUT_SPEED + k] = len(self.vel(k)) as f32;
            self.out[OUT_VIS + k] = self.vis[k] as f32;
        }
        for k in 0..ANGLES {
            self.out[OUT_ANGLE + k] = self.ang[k] as f32;
            self.out[OUT_OMEGA + k] = self.omega[k] as f32;
            self.out[OUT_ALPHA + k] = self.alpha[k] as f32;
            self.out[OUT_ROM_MIN + k] = self.rom_min[k] as f32;
            self.out[OUT_ROM_MAX + k] = self.rom_max[k] as f32;
        }
        for row in 0..SEGMENTS {
            self.out[OUT_KE + row] = self.ke[row] as f32;
        }
        let pm = self.punch_mass();
        let mut s = [0.0f64; SCALARS];
        for side in 0..2 {
            s[S_WRIST_SPEED_L + side] = self.speed[side];
            s[S_PEAK_SPEED_L + side] = self.peak[side];
            s[S_SESSION_PEAK_L + side] = self.side_peak[side];
            s[S_JERK_L + side] =
                len([self.jerk[side * 3], self.jerk[side * 3 + 1], self.jerk[side * 3 + 2]]);
            s[S_PUNCH_COUNT_L + side] = self.punches[side];
            s[S_PUNCH_SPEED_L + side] = self.last_speed[side];
            s[S_PUNCH_FORCE_L + side] = self.last_force[side];
            s[S_PUNCH_ENERGY_L + side] = self.last_energy[side];
            s[S_PUNCH_REACH_L + side] = self.last_reach[side];
            s[S_RETRACT_MS_L + side] = self.retract_ms[side];
        }
        s[S_COM_X] = self.com[0];
        s[S_COM_Y] = self.com[1];
        s[S_COM_Z] = self.com[2];
        s[S_COM_HEIGHT] = self.height;
        s[S_SWAY] = self.com_var.sqrt();
        s[S_FEET_SEEN] = if self.feet { 1.0 } else { 0.0 };
        s[S_TRUNK_ROTATION] = self.trunk;
        s[S_TRUNK_ROTATION_VEL] = self.trunk_vel;
        s[S_HIPS_SEEN] = if self.hips_seen { 1.0 } else { 0.0 };
        s[S_CHAIN_HIP_MS] = self.chain[0];
        s[S_CHAIN_HIP_OK] = self.chain[1];
        s[S_CHAIN_SHOULDER_MS] = self.chain[2];
        s[S_CHAIN_SHOULDER_OK] = self.chain[3];
        s[S_PUNCH_CADENCE] = self.punch_cadence.per_minute();
        s[S_PUNCH_FATIGUE] = self.punch_trend.percent();
        s[S_REP_COUNT] = self.reps;
        s[S_REP_WORK] = self.rep_work;
        s[S_REP_POWER] = self.rep_power;
        s[S_REP_TEMPO_MS] = self.rep_tempo;
        s[S_REP_CADENCE] = self.rep_cadence.per_minute();
        s[S_REP_FATIGUE] = self.rep_trend.percent();
        s[S_PLANK] = if self.plank { 1.0 } else { 0.0 };
        s[S_MASS] = self.mass;
        s[S_PUNCH_MASS] = pm;
        s[S_SESSION_PEAK] = self.session_peak;
        s[S_KE_TOTAL] = self.ke_total;
        s[S_MECH_WORK] = self.mech_work;
        s[S_MET] = self.met();
        s[S_KCAL] = self.kcal;
        s[S_SYM_SPEED] = symmetry(self.side_peak[0], self.side_peak[1]);
        s[S_SYM_ELBOW_ROM] = symmetry(
            self.rom_max[0] - self.rom_min[0],
            self.rom_max[1] - self.rom_min[1],
        );
        let mut vis = 0.0;
        for k in BODY_JOINTS.iter() {
            vis += self.vis[*k];
        }
        s[S_VIS_MEAN] = vis / BODY_JOINTS.len() as f64;
        s[S_STEPS] = self.steps;
        s[S_RESETS] = self.resets;
        s[S_SESSION_MS] = self.session_ms;
        s[S_JUMPS] = self.jumps;
        for (i, v) in s.iter().enumerate() {
            self.out[OUT_SCALARS + i] = *v as f32;
        }
    }
}

impl Default for Biomech {
    fn default() -> Self {
        Self::new()
    }
}

/// How far a minimum-jerk movement has gone at share `u` of its time.
fn min_jerk(u: f64) -> f64 {
    let q = u.clamp(0.0, 1.0);
    q * q * q * (10.0 - 15.0 * q + 6.0 * q * q)
}

/// The mean, over where the frames fall, of the fastest mean speed of a minimum-jerk stroke as a
/// share of its peak speed, for means over `h` of the stroke's duration taken every `step` of it.
pub fn sampled_share(h: f64, step: f64) -> f64 {
    let phases = 16;
    let mut sum = 0.0;
    for j in 0..phases {
        let mut best: f64 = 0.0;
        let mut a = -h - ((j as f64 + 0.5) / phases as f64) * step;
        while a < 1.0 {
            best = best.max((min_jerk(a + h) - min_jerk(a)) / h);
            a += step;
        }
        sum += best;
    }
    sum / phases as f64 / 1.875
}

/// The factor from the fastest mean speed `mean` (m/s, over `span` s, one every `step` s) to the
/// stroke's expected peak speed, for a stroke `path` metres long: a minimum-jerk stroke of that
/// path and peak lasts 1.875 · path / peak, which says how much of the peak a span averages away.
/// 1 when there is no path; the span is never taken as over SAMPLING_MAX of the stroke.
pub fn peak_of_mean(mean: f64, span: f64, step: f64, path: f64) -> f64 {
    if !(mean > 0.0 && span > 0.0 && step > 0.0 && path > 0.0) {
        return 1.0;
    }
    let mut peak = mean;
    for _ in 0..8 {
        let duration = 1.875 * path / peak;
        let h = (span / duration).min(SAMPLING_MAX);
        peak = mean / sampled_share(h, h * step / span);
    }
    peak / mean
}

#[cfg(test)]
mod tests {
    use super::*;

    const FPS60: f64 = 1000.0 / 60.0;
    const FPS30: f64 = 1000.0 / 30.0;

    #[test]
    fn a_punch_is_corrected_for_the_peak_a_frame_averages_away() {
        assert!((sampled_share(0.01, 0.01) - 1.0).abs() < 0.01);
        assert!(sampled_share(0.4, 0.4) < sampled_share(0.4, 0.2));
        assert_eq!(peak_of_mean(0.0, 0.033, 0.033, 0.4), 1.0);
        assert_eq!(peak_of_mean(3.0, 0.033, 0.033, 0.0), 1.0);
        assert_eq!(peak_of_mean(3.0, 0.0, 0.033, 0.4), 1.0);
        assert_eq!(peak_of_mean(3.0, 0.033, 0.0, 0.4), 1.0);
        let slow = peak_of_mean(3.0, 0.033, 0.033, 0.41);
        let fast = peak_of_mean(7.0, 0.033, 0.033, 0.41);
        assert!(slow > 1.0 && slow < 1.05);
        assert!(fast > slow);
        let capped = peak_of_mean(50.0, 0.04, 0.04, 0.41);
        assert!((capped - 1.0 / sampled_share(SAMPLING_MAX, SAMPLING_MAX)).abs() < 1e-6);
        assert!(peak_of_mean(7.0, 0.033, 0.0167, 0.41) < fast);
    }

    /// A standing body (world metres, y down) with both arms hanging, every joint seen.
    fn standing() -> [f32; BIO_INPUTS] {
        let mut lm = [0.0f32; BIO_INPUTS];
        let mut put = |k: usize, x: f32, y: f32, z: f32| {
            lm[k * 3] = x;
            lm[k * 3 + 1] = y;
            lm[k * 3 + 2] = z;
        };
        put(0, 0.0, -0.72, -0.08);
        put(11, 0.18, -0.5, 0.0);
        put(12, -0.18, -0.5, 0.0);
        put(13, 0.2, -0.22, 0.0);
        put(14, -0.2, -0.22, 0.0);
        put(15, 0.2, 0.05, 0.0);
        put(16, -0.2, 0.05, 0.0);
        put(23, 0.1, 0.0, 0.0);
        put(24, -0.1, 0.0, 0.0);
        put(25, 0.1, 0.45, 0.0);
        put(26, -0.1, 0.45, 0.0);
        put(27, 0.1, 0.88, 0.0);
        put(28, -0.1, 0.88, 0.0);
        for k in 0..JOINTS {
            lm[99 + k] = 0.95;
        }
        lm
    }

    fn scalar(b: &Biomech, s: usize) -> f64 {
        b.out[OUT_SCALARS + s] as f64
    }

    /// A boxer's guard: the standing body with the left wrist up by the chin.
    fn guard() -> [f32; BIO_INPUTS] {
        let mut lm = standing();
        lm[13 * 3 + 1] = -0.3;
        lm[13 * 3 + 2] = -0.1;
        lm[15 * 3 + 1] = -0.45;
        lm[15 * 3 + 2] = -0.15;
        lm
    }

    /// Throws one straight with the left hand: from the guard `reach` m along -z in 250 ms, held,
    /// pulled back to the guard in 170 ms.
    fn jab(b: &mut Biomech, t: &mut f64, reach: f64) {
        let base = guard();
        for i in 0..=45 {
            let mut lm = base;
            let p = (i as f64 / 15.0).min(1.0);
            let back = ((i as f64 - 30.0) / 10.0).clamp(0.0, 1.0);
            let out = reach * (core::f64::consts::FRAC_PI_2 * p).sin() * (1.0 - back);
            lm[15 * 3 + 1] = (-0.45 - 0.05 * out) as f32;
            lm[15 * 3 + 2] = (-0.15 - out) as f32;
            lm[13 * 3 + 2] = (-0.1 - out / 2.0) as f32;
            b.step(*t, &lm);
            *t += FPS60;
        }
    }

    #[test]
    fn the_tables_and_the_layout_agree() {
        let total: f64 = SEGMENT_TABLE.iter().map(|r| r.4).sum();
        assert!((total - 100.0).abs() < 1e-9, "{total}");
        assert!((PUNCH_MASS_PCT - 2.23).abs() < 1e-9);
        assert_eq!(OUT_ACC, OUT_VEL + 99);
        assert_eq!(OUT_SPEED, OUT_ACC + 99);
        assert_eq!(OUT_ANGLE, OUT_SPEED + JOINTS);
        assert_eq!(OUT_OMEGA, OUT_ANGLE + ANGLES);
        assert_eq!(OUT_ALPHA, OUT_OMEGA + ANGLES);
        assert_eq!(OUT_ROM_MIN, OUT_ALPHA + ANGLES);
        assert_eq!(OUT_ROM_MAX, OUT_ROM_MIN + ANGLES);
        assert_eq!(OUT_VIS, OUT_ROM_MAX + ANGLES);
        assert_eq!(OUT_KE, OUT_VIS + JOINTS);
        assert_eq!(OUT_SCALARS, OUT_KE + SEGMENTS);
        assert_eq!(ANGLE_TABLE.len(), ANGLES);
    }

    #[test]
    fn a_still_body_has_no_motion_and_a_centre_of_mass_near_the_hips() {
        let mut b = Biomech::new();
        let lm = standing();
        for i in 0..30 {
            b.step(i as f64 * FPS30, &lm);
        }
        assert!(b.out[..OUT_ANGLE].iter().all(|v| *v == 0.0));
        assert!(scalar(&b, S_COM_Y).abs() < 0.15, "com y {}", scalar(&b, S_COM_Y));
        assert_eq!(scalar(&b, S_PLANK), 0.0);
        assert_eq!(scalar(&b, S_MASS), 75.0);
        assert!((scalar(&b, S_PUNCH_MASS) - 1.6725).abs() < 1e-4);
        assert_eq!(scalar(&b, S_KE_TOTAL), 0.0);
        assert!((scalar(&b, S_MET) - 1.0).abs() < 1e-9);
        assert!((scalar(&b, S_VIS_MEAN) - 0.95).abs() < 1e-6);
        assert_eq!(scalar(&b, S_HIPS_SEEN), 1.0);
        assert_eq!(scalar(&b, S_STEPS), 29.0);
        assert!(scalar(&b, S_SWAY) < 1e-9);
        // Resting for 29 frames at 1 MET.
        let rest = 75.0 * MET_W_PER_KG * 29.0 * FPS30 / 1000.0 / J_PER_KCAL;
        assert!((scalar(&b, S_KCAL) - rest).abs() < 1e-6);
    }

    #[test]
    fn constant_velocity_converges_and_carries_kinetic_energy() {
        let mut b = Biomech::new();
        let mut lm = standing();
        for i in 0..90 {
            lm[15 * 3 + 2] = -(i as f32) * 0.1; // 3 m/s away from the camera at 30 fps
            b.step(i as f64 * FPS30, &lm);
        }
        let vz = b.out[OUT_VEL + 15 * 3 + 2] as f64;
        assert!((vz + 3.0).abs() < 1e-3, "vz {vz}");
        assert!((scalar(&b, S_WRIST_SPEED_L) - 3.0).abs() < 1e-3);
        assert!(b.out[OUT_ACC + 15 * 3 + 2].abs() < 1e-2);
        assert!(scalar(&b, S_JERK_L) < 0.5);
        let hand = 0.5 * 0.0061 * 75.0 * 9.0;
        let fv = 3.0 * 0.4574;
        let forearm = 0.5 * 0.0162 * 75.0 * fv * fv;
        assert!((b.out[OUT_KE + 6] as f64 - hand).abs() < 1e-3);
        assert!((b.out[OUT_KE + 4] as f64 - forearm).abs() < 1e-3);
        assert!((scalar(&b, S_KE_TOTAL) - hand - forearm).abs() < 1e-3);
        assert!(scalar(&b, S_MECH_WORK) >= hand + forearm - 1e-3);
        assert!(scalar(&b, S_MET) > 1.0);
        assert!(scalar(&b, S_SYM_SPEED) > 199.0, "one hand moved");
    }

    #[test]
    fn a_punch_has_speed_force_energy_reach_retraction_and_a_chain() {
        let mut b = Biomech::new();
        b.set_mass(80.0);
        let mut t = 0.0;
        for _ in 0..10 {
            b.step(t, &guard());
            t += FPS60;
        }
        jab(&mut b, &mut t, 0.5);
        for _ in 0..20 {
            b.step(t, &guard());
            t += FPS60;
        }
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 1.0);
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L + 1), 0.0);
        let v = scalar(&b, S_PUNCH_SPEED_L);
        assert!(v > 2.0 && v < 5.0, "speed {v}");
        let f = scalar(&b, S_PUNCH_FORCE_L);
        assert!(f > 1.0 && f < 300.0, "force {f}");
        // The forearm's centre is slower than the wrist: less than the whole mass at its speed.
        let pm = 80.0 * PUNCH_MASS_PCT / 100.0;
        let energy = scalar(&b, S_PUNCH_ENERGY_L);
        assert!(energy > 0.25 * pm * v * v && energy < 0.5 * pm * v * v, "energy {energy}");
        assert!(scalar(&b, S_PUNCH_REACH_L) > 0.8, "reach {}", scalar(&b, S_PUNCH_REACH_L));
        assert!(scalar(&b, S_RETRACT_MS_L) > 0.0, "retracted");
        // Nothing turned but the arm: no lead is claimed.
        assert_eq!(scalar(&b, S_CHAIN_SHOULDER_OK), 0.0);
        assert_eq!(scalar(&b, S_CHAIN_HIP_OK), 0.0);
        assert!(scalar(&b, S_SESSION_PEAK) >= v - 1e-6);
        assert!(b.out[OUT_ROM_MAX + 0] >= b.out[OUT_ROM_MIN + 0]);
    }

    #[test]
    fn punches_have_a_cadence_and_a_fatigue_trend() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        for _ in 0..10 {
            b.step(t, &guard());
            t += FPS60;
        }
        for k in 0..5 {
            jab(&mut b, &mut t, 0.7 - 0.05 * k as f64);
            for _ in 0..15 {
                b.step(t, &guard());
                t += FPS60;
            }
        }
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 5.0);
        let cadence = scalar(&b, S_PUNCH_CADENCE);
        assert!(cadence > 40.0 && cadence < 80.0, "cadence {cadence}");
        assert!(scalar(&b, S_PUNCH_FATIGUE) < -5.0, "slower punches: {}",
            scalar(&b, S_PUNCH_FATIGUE));
    }

    #[test]
    fn pulling_the_hand_back_is_not_a_punch() {
        let mut b = Biomech::new();
        let mut lm = standing();
        let mut t = 0.0;
        for i in 0..=40 {
            let p = (i as f64 / 10.0).min(1.0);
            lm[15 * 3 + 2] = (-0.5 + 0.5 * p) as f32;
            b.step(t, &lm);
            t += FPS60;
        }
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 0.0);
    }

    /// A plank along x; the body (not the wrists) rises and falls 0.2 m every `period` ms.
    fn plank(t: f64, period: f64) -> [f32; BIO_INPUTS] {
        let h = 0.1 * (1.0 + (2.0 * core::f64::consts::PI * t / period).cos());
        let mut lm = [0.0f32; BIO_INPUTS];
        for k in 0..JOINTS {
            lm[k * 3] = (-0.6 + (k as f64) * 0.04) as f32;
            lm[k * 3 + 1] = (-0.2 - h) as f32;
            lm[99 + k] = 0.9;
        }
        for w in [15usize, 16] {
            lm[w * 3 + 1] = 0.3;
        }
        for a in [27usize, 28] {
            lm[a * 3] = 0.9;
            lm[a * 3 + 1] = 0.2;
        }
        lm
    }

    #[test]
    fn push_up_reps_have_work_power_tempo_cadence_and_a_trend() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        while t < 9000.0 {
            b.step(t, &plank(t, 2000.0));
            t += FPS30;
        }
        assert_eq!(scalar(&b, S_PLANK), 1.0);
        let reps = scalar(&b, S_REP_COUNT);
        assert!((3.0..=5.0).contains(&reps), "reps {reps}");
        let work = scalar(&b, S_REP_WORK);
        // Most of the body rises 0.2 m: m g dh with 75 kg is at most 147 J.
        assert!(work > 60.0 && work < 160.0, "work {work}");
        assert!(scalar(&b, S_REP_POWER) > 0.0);
        let tempo = scalar(&b, S_REP_TEMPO_MS);
        assert!(tempo > 1500.0 && tempo < 2500.0, "tempo {tempo}");
        let cadence = scalar(&b, S_REP_CADENCE);
        assert!(cadence > 25.0 && cadence < 35.0, "cadence {cadence}");
        assert!(scalar(&b, S_REP_FATIGUE).abs() < 10.0);
        assert!(scalar(&b, S_MECH_WORK) >= work);
    }

    #[test]
    fn trunk_rotation_follows_the_shoulders_against_the_hips() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        for i in 0..30 {
            let mut lm = standing();
            // Shoulders turn 30 degrees about the vertical over a second.
            let th = (30.0f64 * (i as f64 / 29.0)).to_radians();
            for (k, sx) in [(11usize, 0.18f64), (12, -0.18)] {
                lm[k * 3] = (sx * th.cos()) as f32;
                lm[k * 3 + 2] = (sx * th.sin()) as f32;
            }
            b.step(t, &lm);
            t += FPS30;
        }
        let rot = scalar(&b, S_TRUNK_ROTATION);
        assert!((rot.abs() - 30.0).abs() < 0.5, "rotation {rot}");
        assert!(scalar(&b, S_TRUNK_ROTATION_VEL).abs() > 10.0);
        // Hidden hips: no rotation is claimed.
        let mut lm = standing();
        lm[99 + 23] = 0.1;
        b.step(t, &lm);
        assert_eq!(scalar(&b, S_HIPS_SEEN), 0.0);
    }

    #[test]
    fn sway_is_measured_over_the_feet_and_confidence_follows_the_body() {
        // The world frame rides on the hips: a body that leans 5 cm moves its ankles in it.
        let run = |feet_only: bool| {
            let mut b = Biomech::new();
            for i in 0..600 {
                let mut lm = standing();
                let dx = 0.05 * (i as f64 * 0.1).sin();
                for k in 0..JOINTS {
                    if !feet_only || k == 27 || k == 28 {
                        lm[k * 3] -= dx as f32;
                    }
                    lm[99 + k] = if k == 15 { 0.2 } else { 0.95 };
                }
                b.step(i as f64 * FPS30, &lm);
            }
            b
        };
        let b = run(true);
        assert_eq!(scalar(&b, S_FEET_SEEN), 1.0);
        let sway = scalar(&b, S_SWAY);
        assert!(sway > 0.025 && sway < 0.045, "sway {sway}");
        assert!(scalar(&run(false), S_SWAY) < 1e-6, "the frame moved, not the body");
        assert!(b.out[OUT_VIS + 15] < 0.5);
        assert!(scalar(&b, S_VIS_MEAN) < 0.95);
        let mut hidden = standing();
        hidden[99 + 27] = 0.1;
        let mut b = Biomech::new();
        b.step(0.0, &hidden);
        assert_eq!(scalar(&b, S_FEET_SEEN), 0.0);
    }

    #[test]
    fn gaps_time_and_bad_values_are_handled() {
        let mut b = Biomech::new();
        let mut lm = standing();
        b.step(0.0, &lm);
        lm[15 * 3] = 1.0;
        b.step(0.0, &lm); // time stands still: nothing changes
        assert_eq!(b.out[OUT_VEL + 15 * 3], 0.0);
        b.step(1000.0, &lm); // a gap: primed again, no spike
        assert_eq!(b.out[OUT_VEL + 15 * 3], 0.0);
        assert_eq!(scalar(&b, S_RESETS), 1.0);
        let mut far = lm;
        far[16 * 3] = 2.0; // the right wrist leaps 2.2 m in 33 ms: a tracking jump
        b.step(1033.0, &far);
        assert_eq!(scalar(&b, S_JUMPS), 1.0);
        assert_eq!(b.out[OUT_VEL + 16 * 3], 0.0);
        lm[15 * 3] = f32::NAN;
        lm[99 + 3] = f32::NAN;
        b.step(1066.0, &far);
        assert_eq!(b.out[OUT_VEL + 15 * 3], 0.0);
        b.step(1100.0, &lm[..10]); // short input reads as missing values
        assert!(b.out.iter().all(|v| v.is_finite()));
        b.set_mass(f64::NAN);
        assert_eq!(b.mass(), DEFAULT_MASS_KG);
        b.set_mass(500.0);
        assert_eq!(b.mass(), DEFAULT_MASS_KG);
        b.set_mass(62.0);
        b.reset();
        assert_eq!(b.mass(), 62.0);
        assert_eq!(scalar(&b, S_MASS), 62.0);
        let mut fresh = Biomech::default();
        fresh.step(0.0, &[f32::NAN; BIO_INPUTS]);
        assert!(fresh.out.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn a_hidden_joint_neither_restarts_the_kernel_nor_punches() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        for i in 0..30 {
            let mut lm = guard();
            // Legs under a desk: the model guesses an ankle that leaps a metre every frame.
            lm[99 + 27] = 0.1;
            lm[27 * 3] = if i % 2 == 0 { 0.0 } else { 1.0 };
            // A hidden left wrist drifting away from its shoulder at 3 m/s is not a punch.
            lm[99 + 15] = 0.2;
            lm[15 * 3 + 2] = if i < 10 { -0.1 * i as f32 } else { -0.9 };
            b.step(t, &lm);
            t += FPS30;
        }
        assert_eq!(scalar(&b, S_JUMPS), 0.0);
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 0.0);
        assert_eq!(scalar(&b, S_SESSION_PEAK), 0.0, "a guess sets no record");
        assert_eq!(scalar(&b, S_KE_TOTAL), 0.0);
        assert_eq!(scalar(&b, S_MET), 1.0, "a guessed leg burns nothing");
    }

    /// Parity with tests/unit/biomech.test.ts ("an unknown confidence is not seen"): the same
    /// frames give the same numbers in the TypeScript twin.
    #[test]
    fn an_unknown_confidence_is_not_seen() {
        let vis = |b: &Biomech, k: usize| b.out[OUT_VIS + k];
        let mut lm = standing();
        lm[99] = f32::NEG_INFINITY;
        lm[99 + 13] = 2.0;
        lm[99 + 14] = -0.5;
        lm[99 + 15] = f32::NAN;
        lm[99 + 16] = f32::INFINITY;
        let mut b = Biomech::new();
        b.step(0.0, &lm);
        assert_eq!(vis(&b, 0), 0.0, "-inf");
        assert_eq!(vis(&b, 13), 1.0, "clamped to 1");
        assert_eq!(vis(&b, 14), 0.0, "clamped to 0");
        assert_eq!(vis(&b, 15), 0.0, "NaN");
        assert_eq!(vis(&b, 16), 0.0, "+inf");
        assert_eq!(vis(&b, 11), 0.95);

        // Positions without any confidence (a short input): nothing is seen.
        let mut bare = Biomech::new();
        bare.step(0.0, &standing()[..99]);
        assert!((0..JOINTS).all(|k| vis(&bare, k) == 0.0));

        // A wrist of unknown confidence drifting away at 3 m/s moves nothing and sets no record.
        let mut b = Biomech::new();
        let mut t = 0.0;
        for i in 0..30 {
            let mut lm = guard();
            lm[99 + 15] = f32::NAN;
            lm[15 * 3 + 2] = if i < 10 { -0.1 * i as f32 } else { -0.9 };
            b.step(t, &lm);
            t += FPS30;
        }
        assert_eq!(vis(&b, 15), 0.0);
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 0.0);
        assert_eq!(scalar(&b, S_SESSION_PEAK), 0.0);
        assert_eq!(scalar(&b, S_KE_TOTAL), 0.0);
    }

    #[test]
    fn a_fast_return_does_not_swallow_the_next_punch() {
        for phase in 0..10 {
            let mut b = Biomech::new();
            for i in 0..75 {
                let t = i as f64 * FPS30 + phase as f64 * FPS30 / 10.0;
                // Two straights 450 ms apart: 160 ms out, 110 ms back.
                let u = if t < 1450.0 { t - 1000.0 } else { t - 1450.0 };
                let p = if u < 160.0 { u / 160.0 } else { 1.0 - (u - 160.0) / 110.0 };
                let p = p.clamp(0.0, 1.0);
                let out = 0.35 * p * p * (3.0 - 2.0 * p);
                let mut lm = guard();
                lm[15 * 3 + 2] = (-0.15 - out) as f32;
                b.step(t, &lm);
            }
            assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 2.0, "phase {phase}");
        }
    }

    #[test]
    fn hidden_hips_and_gaps_leave_no_stale_motion() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        let turned = |deg: f64, vis: f32| {
            let mut lm = standing();
            let th = deg.to_radians();
            for (k, sx) in [(11usize, 0.18f64), (12, -0.18)] {
                lm[k * 3] = (sx * th.cos()) as f32;
                lm[k * 3 + 2] = (sx * th.sin()) as f32;
            }
            lm[99 + 23] = vis;
            lm
        };
        for i in 0..40 {
            b.step(t, &turned(i as f64, if i == 0 { 0.9 } else { 0.1 }));
            t += FPS30;
        }
        for _ in 0..4 {
            b.step(t, &turned(40.0, 0.9));
            t += FPS30;
            assert!(scalar(&b, S_TRUNK_ROTATION_VEL).abs() < 1e-6);
        }
        assert!((scalar(&b, S_TRUNK_ROTATION).abs() - 40.0).abs() < 1e-3);
        for i in 0..90 {
            let mut lm = standing();
            lm[15 * 3 + 2] = (-0.2 * (i as f64 * 0.6).sin()) as f32;
            b.step(t, &lm);
            t += FPS30;
        }
        assert!(scalar(&b, S_MET) > 1.05);
        b.step(t + 600_000.0, &standing());
        assert!((scalar(&b, S_MET) - 1.0).abs() < 1e-6, "ten minutes away: at rest");
    }

    #[test]
    fn rest_at_the_top_is_not_part_of_the_rep() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        while t < 5350.0 {
            // Three seconds in the top position, then one rep of two seconds and the next descent.
            b.step(t, &plank((t - 3000.0).max(0.0), 2000.0));
            t += FPS30;
        }
        assert_eq!(scalar(&b, S_REP_COUNT), 1.0);
        let tempo = scalar(&b, S_REP_TEMPO_MS);
        assert!(tempo > 1500.0 && tempo < 2100.0, "tempo {tempo}");
        assert!(scalar(&b, S_MET) > 1.5, "the rep's work counts: {}", scalar(&b, S_MET));
    }

    #[test]
    fn the_peak_is_held_then_falls() {
        let mut b = Biomech::new();
        let mut lm = standing();
        let mut t = 0.0;
        for i in 0..20 {
            lm[16 * 3 + 2] = -(i as f32) * 0.1;
            b.step(t, &lm);
            t += FPS30;
        }
        let peak = scalar(&b, S_PEAK_SPEED_L + 1);
        for _ in 0..30 {
            b.step(t, &lm);
            t += FPS30;
        }
        assert!((scalar(&b, S_PEAK_SPEED_L + 1) - peak).abs() < 1e-6, "held");
        for _ in 0..60 {
            b.step(t, &lm);
            t += FPS30;
        }
        assert!(scalar(&b, S_PEAK_SPEED_L + 1) < peak, "fell");
    }

    #[test]
    fn helpers_cover_their_edges() {
        assert_eq!(wrap180(270.0), -90.0);
        assert_eq!(wrap180(-270.0), 90.0);
        assert_eq!(symmetry(0.0, 0.0), 0.0);
        assert_eq!(symmetry(1.0, 1.0), 0.0);
        let mut tr = Trend::new();
        tr.add(0.0, 1.0);
        tr.add(100.0, 1.0);
        assert_eq!(tr.percent(), 0.0, "fewer than three");
        tr.add(200.0, 1.0);
        assert_eq!(tr.percent(), 0.0, "flat");
        tr.add(10000.0, 5.0);
        assert_eq!(tr.n, 1.0, "a pause starts a new set");
        let mut c = Cadence::new();
        c.add(0.0);
        assert_eq!(c.per_minute(), 0.0);
        c.add(1000.0);
        assert_eq!(c.per_minute(), 60.0);
        c.add(9000.0);
        assert_eq!(c.per_minute(), 0.0, "a pause forgets the cadence");
        let mut b = Biomech::new();
        b.x = [0.0; 99];
        assert_eq!(b.reach(0), 0.0);
        b.ring_len = 0;
        b.chain_of(0);
        assert_eq!(b.chain, [0.0; 4]);
    }
}
