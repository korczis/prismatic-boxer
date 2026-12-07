//! Biomechanics over the world landmarks (metres around the hips) and their visibility:
//! velocity and acceleration; every joint angle with its rates and range of motion; the centre of
//! mass after de Leva's segment table and the kinetic energy of every segment; trunk rotation;
//! punches (speed, force, power, energy, reach, retraction, cadence, fatigue); push-up reps (work,
//! power, tempo, cadence, fatigue); a crude metabolic estimate; symmetry; detection confidence.
//!
//! Motion is measured only between frames that see a joint: a hidden joint is a guess.
//!
//! Every mass, force, energy, work, power and calorie here is an estimate: the masses come from a
//! population table scaled by a body mass the person sets, and the pose model sees the body, not
//! the forces. Each formula is in `METRICS` (src/biomech/metrics.ts), from which
//! docs/biomechanics.md is generated. The TypeScript twin (src/kernel/biomech.ts) is the oracle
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
/// Low-pass cutoffs (Hz) of the velocity, acceleration and visibility estimates.
pub const VEL_CUTOFF_HZ: f64 = 5.0;
pub const ACC_CUTOFF_HZ: f64 = 3.0;
pub const VIS_CUTOFF_HZ: f64 = 2.0;
/// A gap between frames longer than this restarts the derivatives instead of spiking them.
pub const MAX_GAP_MS: f64 = 250.0;
/// A joint is seen when its visibility reaches this.
pub const SEEN: f64 = 0.5;
/// After a joint returns into view its motion is not measured for this long (ms): the filter
/// upstream is still travelling from the guess to the joint.
pub const SETTLE_MS: f64 = 250.0;
/// A punch starts when a wrist moves away from its shoulder faster than this (m/s)...
pub const PUNCH_ON: f64 = 2.0;
/// ...and ends when it slows below this (m/s).
pub const PUNCH_OFF: f64 = 0.8;
/// A hand cannot start a new punch sooner than this after its last one ended (ms): the dip
/// before an uppercut and the swing of a hook are part of one punch.
pub const PUNCH_REFRACTORY_MS: f64 = 300.0;
/// A seen joint that moves faster than this between two frames (m/s) is a tracking jump, not
/// motion: it counts as hidden.
pub const JUMP_SPEED: f64 = 12.0;
/// A thrown hand is back when its reach falls below this share of the arm's length.
pub const REACH_BACK: f64 = 0.6;
/// A wrist heading back to its shoulder with at least this share of its speed ends the punch.
pub const RETURNING: f64 = 0.7;
/// The stroke is read back from this long before the punch was noticed (ms).
pub const ONSET_LEAD_MS: f64 = 100.0;
/// Peak deceleration and peak power of a smooth (minimum-jerk) stroke with peak speed v and
/// length d: STROKE_FORCE v^2/d and STROKE_POWER v^3/d per kg. At 30 fps a fast stroke lasts three
/// frames, so neither can be sampled.
pub const STROKE_FORCE: f64 = 1.64224;
pub const STROKE_POWER: f64 = 1.01555;
/// The peak-speed meter holds a peak this long (ms), then lets it fall at PEAK_DECAY (m/s per s).
pub const PEAK_HOLD_MS: f64 = 1500.0;
pub const PEAK_DECAY: f64 = 2.0;
/// A push-up rep is a descent and a rise of the centre of mass of at least this much (m).
pub const REP_RISE_M: f64 = 0.08;
/// The rise ends when the centre of mass climbs slower than this (m/s).
pub const REP_TOP_SPEED: f64 = 0.05;
/// A rep's descent starts when the centre of mass leaves this band below its top, and its rise
/// when it leaves the same band above its lowest point (m).
pub const TOP_BAND_M: f64 = 0.01;
/// A rise has reached the top within this distance of it (m); a pause lower down is no end.
pub const REP_NEAR_TOP_M: f64 = 0.02;
/// The body is in a plank when its shoulder-to-ankle line runs this many times further
/// horizontally than vertically.
pub const PLANK_RATIO: f64 = 1.5;
/// A pause this long between punches or reps starts a new set (ms).
pub const SET_GAP_MS: f64 = 6000.0;
/// Weight of the newest interval in the cadence average.
pub const CADENCE_WEIGHT: f64 = 0.3;
/// Time constant (s) of the metabolic average.
pub const MET_TAU_S: f64 = 10.0;
/// Muscle efficiency assumed from mechanical to metabolic work, and 1 MET in W per kg.
pub const EFFICIENCY: f64 = 0.25;
pub const MET_W_PER_KG: f64 = 1.163;
pub const J_PER_KCAL: f64 = 4184.0;
/// Frames of the stroke history, and what each holds: the time, both elbows, both wrists.
pub const STROKE_RING: usize = 32;
pub const STROKE_COLS: usize = 13;

/// de Leva (1996), adjusted Zatsiorsky-Seluyanov parameters, male: each segment from a proximal
/// to a distal point (each the midpoint of two landmarks), its share of body mass (%) and the
/// position of its centre of mass from the proximal point (% of length). Mirrored by `SEGMENTS`
/// in src/kernel/biomech.ts; a test there checks both tables agree. The trunk's 43.1 % is de
/// Leva's 44.86 % from the suprasternale, moved to the shoulders' midpoint.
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
pub const S_PUNCH_COUNT_L: usize = 6;
pub const S_PUNCH_SPEED_L: usize = 8;
pub const S_PUNCH_FORCE_L: usize = 10;
pub const S_PUNCH_POWER_L: usize = 12;
pub const S_PUNCH_ENERGY_L: usize = 14;
pub const S_PUNCH_REACH_L: usize = 16;
pub const S_RETRACT_MS_L: usize = 18;
pub const S_COM_X: usize = 20;
pub const S_COM_Y: usize = 21;
pub const S_COM_Z: usize = 22;
pub const S_COM_HEIGHT: usize = 23;
pub const S_COM_VUP: usize = 24;
pub const S_TRUNK_ROTATION: usize = 25;
pub const S_TRUNK_ROTATION_VEL: usize = 26;
pub const S_HIPS_SEEN: usize = 27;
pub const S_PUNCH_CADENCE: usize = 28;
pub const S_PUNCH_FATIGUE: usize = 29;
pub const S_REP_COUNT: usize = 30;
pub const S_REP_WORK: usize = 31;
pub const S_REP_POWER: usize = 32;
pub const S_REP_TEMPO_MS: usize = 33;
pub const S_REP_CADENCE: usize = 34;
pub const S_REP_FATIGUE: usize = 35;
pub const S_PLANK: usize = 36;
pub const S_MASS: usize = 37;
pub const S_PUNCH_MASS: usize = 38;
pub const S_SESSION_PEAK: usize = 39;
pub const S_KE_TOTAL: usize = 40;
pub const S_MECH_WORK: usize = 41;
pub const S_MET: usize = 42;
pub const S_KCAL: usize = 43;
pub const S_SYM_SPEED: usize = 44;
pub const S_SYM_ELBOW_ROM: usize = 45;
pub const S_VIS_MEAN: usize = 46;
pub const S_STEPS: usize = 47;
pub const S_RESETS: usize = 48;
pub const S_SESSION_MS: usize = 49;
pub const S_JUMPS: usize = 50;
pub const SCALARS: usize = 51;
pub const OUT_LEN: usize = OUT_SCALARS + SCALARS;

fn alpha(cutoff: f64, dt: f64) -> f64 {
    let tau = 1.0 / (2.0 * core::f64::consts::PI * cutoff);
    1.0 / (1.0 + tau / dt)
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
        if self.n > 0.0 && !(0.0..=SET_GAP_MS).contains(&(t_ms - self.last_t)) {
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
            if !(gap > 0.0 && gap <= SET_GAP_MS) {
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

/// The peak between three successive one-frame speeds: a parabola through them, undoing the
/// averaging inside each frame. No lag, and at most a fifth above the fastest of the three.
fn peak3(a: f64, b: f64, c: f64) -> f64 {
    let q = a - 2.0 * b + c;
    if q >= 0.0 {
        return b;
    }
    b - (0.125 * (a - c) * (a - c)) / q - q / 24.0
}

/// One thrown stroke: its peak speed (m/s), its length (m), and the speed of the forearm's
/// centre of mass as a share of the wrist's.
struct Stroke {
    speed: f64,
    length: f64,
    forearm: f64,
}

/// The kinematic state carried from frame to frame.
pub struct Biomech {
    mass: f64,
    boxing: bool,
    primed: bool,
    t_prev: f64,
    x: [f64; 99],
    v: [f64; 99],
    a: [f64; 99],
    vis: [f64; JOINTS],
    vis_raw: [f64; JOINTS],
    hidden_t: [f64; JOINTS],
    measured: [bool; JOINTS],
    raw: [f64; JOINTS],
    ang: [f64; ANGLES],
    omega: [f64; ANGLES],
    alpha: [f64; ANGLES],
    rom_min: [f64; ANGLES],
    rom_max: [f64; ANGLES],
    ang_seen: [bool; ANGLES],
    rom_seen: [bool; ANGLES],
    com: [f64; 3],
    height: f64,
    vup: f64,
    plank: bool,
    trunk: f64,
    trunk_vel: f64,
    hips_seen: bool,
    ring: [[f64; STROKE_COLS]; STROKE_RING],
    ring_head: usize,
    ring_len: usize,
    recent: [[f64; 3]; 2],
    peak: [f64; 2],
    peak_t: [f64; 2],
    side_peak: [f64; 2],
    session_peak: f64,
    active: [bool; 2],
    retracting: [bool; 2],
    onset: [f64; 2],
    ended: [f64; 2],
    cur_reach: [f64; 2],
    reach_t: [f64; 2],
    punches: [f64; 2],
    last_speed: [f64; 2],
    last_force: [f64; 2],
    last_power: [f64; 2],
    last_energy: [f64; 2],
    last_reach: [f64; 2],
    retract_ms: [f64; 2],
    punch_cadence: Cadence,
    punch_trend: Trend,
    rep_state: u8,
    rep_top: f64,
    rep_lo: f64,
    rep_lo_t: f64,
    rep_hi: f64,
    rep_hi_t: f64,
    rep_near_t: f64,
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
            boxing: true,
            primed: false,
            t_prev: 0.0,
            x: [0.0; 99],
            v: [0.0; 99],
            a: [0.0; 99],
            vis: [0.0; JOINTS],
            vis_raw: [0.0; JOINTS],
            hidden_t: [0.0; JOINTS],
            measured: [false; JOINTS],
            raw: [0.0; JOINTS],
            ang: [0.0; ANGLES],
            omega: [0.0; ANGLES],
            alpha: [0.0; ANGLES],
            rom_min: [0.0; ANGLES],
            rom_max: [0.0; ANGLES],
            ang_seen: [false; ANGLES],
            rom_seen: [false; ANGLES],
            com: [0.0; 3],
            height: 0.0,
            vup: 0.0,
            plank: false,
            trunk: 0.0,
            trunk_vel: 0.0,
            hips_seen: false,
            ring: [[0.0; STROKE_COLS]; STROKE_RING],
            ring_head: 0,
            ring_len: 0,
            recent: [[0.0; 3]; 2],
            peak: [0.0; 2],
            peak_t: [0.0; 2],
            side_peak: [0.0; 2],
            session_peak: 0.0,
            active: [false; 2],
            retracting: [false; 2],
            onset: [0.0; 2],
            ended: [0.0; 2],
            cur_reach: [0.0; 2],
            reach_t: [0.0; 2],
            punches: [0.0; 2],
            last_speed: [0.0; 2],
            last_force: [0.0; 2],
            last_power: [0.0; 2],
            last_energy: [0.0; 2],
            last_reach: [0.0; 2],
            retract_ms: [0.0; 2],
            punch_cadence: Cadence::new(),
            punch_trend: Trend::new(),
            rep_state: 0,
            rep_top: 0.0,
            rep_lo: 0.0,
            rep_lo_t: 0.0,
            rep_hi: 0.0,
            rep_hi_t: 0.0,
            rep_near_t: 0.0,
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

    /// Whether a fast hand is a punch now. Turning it on starts a new set, so arm circles before
    /// boxing do not count into its cadence or fatigue.
    pub fn set_boxing(&mut self, on: bool) {
        if on && !self.boxing {
            self.punch_cadence = Cadence::new();
            self.punch_trend = Trend::new();
        }
        self.boxing = on;
    }

    pub fn mass(&self) -> f64 {
        self.mass
    }

    fn punch_mass(&self) -> f64 {
        self.mass * PUNCH_MASS_PCT / 100.0
    }

    /// Forgets everything but the body mass and the boxing switch.
    pub fn reset(&mut self) {
        let (mass, boxing) = (self.mass, self.boxing);
        *self = Self::new();
        self.boxing = boxing;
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

    /// The translational kinetic energy of one segment: 1/2 m v^2 at its centre of mass.
    fn kinetic(&self, row: usize) -> f64 {
        let (pa, pb, da, db, pct, at) = SEGMENT_TABLE[row];
        let p = self.vmid(pa, pb);
        let d = self.vmid(da, db);
        let mut v2 = 0.0;
        for ax in 0..3 {
            let v = p[ax] + (d[ax] - p[ax]) * at / 100.0;
            v2 += v * v;
        }
        0.5 * self.mass * pct / 100.0 * v2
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

    /// A plank needs a seen ankle: at a desk the model guesses the legs, and no guess is a plank.
    fn plank_now(&self) -> bool {
        let s = self.mid(11, 12);
        let a = self.mid(27, 28);
        let (dx, dy, dz) = (a[0] - s[0], a[1] - s[1], a[2] - s[2]);
        let wrists = (self.x[15 * 3 + 1] + self.x[16 * 3 + 1]) / 2.0;
        self.vis_raw[27].max(self.vis_raw[28]) >= SEEN
            && (dx * dx + dz * dz).sqrt() > PLANK_RATIO * dy.abs()
            && wrists > s[1]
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

    /// Moves every joint to its new place. Motion is measured only between two frames that both
    /// see the joint and, after it was hidden, once SETTLE_MS have passed. A leap faster than
    /// JUMP_SPEED counts as hidden; returns whether a body joint leapt.
    fn joints(&mut self, t_ms: f64, dt: f64, p: &[f64; 99]) -> bool {
        let av = alpha(VEL_CUTOFF_HZ, dt);
        let aa = alpha(ACC_CUTOFF_HZ, dt);
        let avis = alpha(VIS_CUTOFF_HZ, dt);
        let mut jumped = false;
        for k in 0..JOINTS {
            let i = k * 3;
            if self.vis_raw[k] < SEEN {
                self.hidden_t[k] = t_ms;
            }
            let mut now = self.vis_raw[k] >= SEEN && t_ms - self.hidden_t[k] >= SETTLE_MS;
            let speed = len(diff([p[i], p[i + 1], p[i + 2]], self.p(k))) / dt;
            if now && self.measured[k] && speed > JUMP_SPEED {
                self.hidden_t[k] = t_ms;
                now = false;
                jumped = jumped || BODY_JOINTS.contains(&k);
            }
            let moves = now && self.measured[k];
            self.raw[k] = if moves { speed } else { 0.0 };
            for ax in i..i + 3 {
                let (mut vn, mut an) = (0.0, 0.0);
                if moves {
                    vn = self.v[ax] + av * ((p[ax] - self.x[ax]) / dt - self.v[ax]);
                    an = self.a[ax] + aa * ((vn - self.v[ax]) / dt - self.a[ax]);
                }
                self.a[ax] = an;
                self.v[ax] = vn;
                self.x[ax] = p[ax];
            }
            self.measured[k] = now;
            self.vis[k] += avis * (self.vis_raw[k] - self.vis[k]);
        }
        jumped
    }

    /// Every angle with its rates and range, read only while its three joints are measured.
    /// `dt` is 0 on a priming frame: no rates.
    fn angles(&mut self, dt: f64) {
        for (k, (a, b, c)) in ANGLE_TABLE.iter().enumerate() {
            let angle = angle_deg(self.p(*a), self.p(*b), self.p(*c));
            let now = self.measured[*a] && self.measured[*b] && self.measured[*c];
            if dt > 0.0 && now && self.ang_seen[k] {
                let av = alpha(VEL_CUTOFF_HZ, dt);
                let aa = alpha(ACC_CUTOFF_HZ, dt);
                let wn = self.omega[k] + av * ((angle - self.ang[k]) / dt - self.omega[k]);
                self.alpha[k] += aa * ((wn - self.omega[k]) / dt - self.alpha[k]);
                self.omega[k] = wn;
            } else {
                self.omega[k] = 0.0;
                self.alpha[k] = 0.0;
            }
            self.ang[k] = angle;
            self.ang_seen[k] = now;
            if !now {
                continue;
            }
            if self.rom_seen[k] {
                self.rom_min[k] = self.rom_min[k].min(angle);
                self.rom_max[k] = self.rom_max[k].max(angle);
            } else {
                self.rom_min[k] = angle;
                self.rom_max[k] = angle;
                self.rom_seen[k] = true;
            }
        }
    }

    fn trunk_step(&mut self, dt: f64) {
        let now = [11usize, 12, 23, 24].iter().all(|k| self.measured[*k]);
        let turn = if now { wrap180(self.yaw(11, 12) - self.yaw(23, 24)) } else { 0.0 };
        self.trunk_vel = if dt > 0.0 && now && self.hips_seen {
            let rate = wrap180(turn - self.trunk) / dt;
            self.trunk_vel + alpha(VEL_CUTOFF_HZ, dt) * (rate - self.trunk_vel)
        } else {
            0.0
        };
        self.trunk = turn;
        self.hips_seen = now;
    }

    /// The first frame, or the first after a gap: positions without motion.
    fn prime(&mut self, t_ms: f64, p: &[f64; 99]) {
        self.x = *p;
        self.v = [0.0; 99];
        self.a = [0.0; 99];
        self.raw = [0.0; JOINTS];
        self.vis = self.vis_raw;
        for k in 0..JOINTS {
            self.measured[k] = self.vis_raw[k] >= SEEN;
            self.hidden_t[k] = if self.measured[k] { f64::NEG_INFINITY } else { t_ms };
        }
        self.angles(0.0);
        self.trunk_step(0.0);
        self.com = self.com_now();
        self.height = self.height_of(self.com);
        self.vup = 0.0;
        self.plank = self.plank_now();
        self.ring_len = 0;
        self.recent = [[0.0; 3]; 2];
        self.active = [false; 2];
        self.retracting = [false; 2];
        self.ended = [f64::NEG_INFINITY; 2];
        self.peak_t = [t_ms; 2];
        self.restart_rep(t_ms);
        self.ke = [0.0; SEGMENTS];
        self.ke_total = 0.0;
        self.t_prev = t_ms;
        self.primed = true;
    }

    fn restart_rep(&mut self, t_ms: f64) {
        self.rep_state = 0;
        self.rep_top = self.height;
        self.rep_hi = self.height;
        self.rep_hi_t = t_ms;
        self.rep_desc_t = t_ms;
    }

    /// One frame at `t_ms`: 99 world coordinates then 33 visibilities. The first frame, and the
    /// first after a gap or after the clock was set back, primes the state with zero motion; a
    /// frame that does not move time forward, or has no time, changes nothing; a joint with a
    /// coordinate that is not finite stays where it was and counts as hidden; a visibility that
    /// is not finite reads as 1.
    pub fn step(&mut self, t_ms: f64, input: &[f32]) {
        if !t_ms.is_finite() {
            return;
        }
        let at = |i: usize| input.get(i).copied().unwrap_or(f32::NAN) as f64;
        let mut p = [0.0f64; 99];
        for k in 0..JOINTS {
            let seen = at(99 + k);
            self.vis_raw[k] = if seen.is_finite() { seen.clamp(0.0, 1.0) } else { 1.0 };
            for i in k * 3..k * 3 + 3 {
                p[i] = at(i);
                if !p[i].is_finite() {
                    self.vis_raw[k] = 0.0;
                    p[i] = self.x[i];
                }
            }
        }
        let gap = t_ms - self.t_prev;
        if !self.primed || gap.abs() > MAX_GAP_MS {
            if self.primed {
                self.resets += 1.0;
            }
            self.mech_power *= (-gap.abs() / 1000.0 / MET_TAU_S).exp();
            self.prime(t_ms, &p);
            self.write();
            return;
        }
        if !(gap > 0.0) {
            return;
        }
        let dt = gap / 1000.0;
        self.t_prev = t_ms;
        self.steps += 1.0;
        self.session_ms += gap;
        let jumped = self.joints(t_ms, dt, &p);
        self.angles(dt);
        self.trunk_step(dt);
        self.com = self.com_now();
        let h = self.height_of(self.com);
        self.vup += alpha(VEL_CUTOFF_HZ, dt) * ((h - self.height) / dt - self.vup);
        self.height = h;
        self.plank = self.plank_now();
        if jumped {
            self.jumps += 1.0;
            self.vup = 0.0;
            self.restart_rep(t_ms);
        }
        self.ring_push(t_ms);
        for side in 0..2 {
            self.peaks(side, t_ms, dt);
            self.punch(side, t_ms);
        }
        self.rep(t_ms);
        self.energy(dt);
        self.write();
    }

    fn ring_push(&mut self, t_ms: f64) {
        let mut row = [t_ms; STROKE_COLS];
        row[1..].copy_from_slice(&self.x[13 * 3..13 * 3 + STROKE_COLS - 1]);
        self.ring[self.ring_head] = row;
        self.ring_head = (self.ring_head + 1) % STROKE_RING;
        if self.ring_len < STROKE_RING {
            self.ring_len += 1;
        }
    }

    /// The n-th oldest remembered frame.
    fn row(&self, n: usize) -> &[f64; STROKE_COLS] {
        &self.ring[(self.ring_head + STROKE_RING - self.ring_len + n) % STROKE_RING]
    }

    /// How the joint at column `c` moved into the n-th remembered frame.
    fn moved(&self, n: usize, c: usize) -> [f64; 3] {
        let (b, a) = (self.row(n), self.row(n - 1));
        [b[c] - a[c], b[c + 1] - a[c + 1], b[c + 2] - a[c + 2]]
    }

    fn pace(&self, n: usize, c: usize) -> f64 {
        len(self.moved(n, c)) / (self.row(n)[0] - self.row(n - 1)[0]) * 1000.0
    }

    /// The speed into frame n while it still moves the way frame `best` did, else 0.
    fn along(&self, n: usize, best: usize, c: usize) -> f64 {
        if n < 1 || n >= self.ring_len || dot(self.moved(n, c), self.moved(best, c)) <= 0.0 {
            return 0.0;
        }
        self.pace(n, c)
    }

    /// The stroke just thrown, read back from the remembered positions so nothing lags. Intervals
    /// heading straight back to the shoulder are the return, not the punch.
    fn stroke(&self, side: usize) -> Option<Stroke> {
        let w = 7 + side * 3;
        let shoulder = self.p(11 + side);
        let mut best = 0;
        let mut top = 0.0;
        for n in 1..self.ring_len {
            if self.row(n)[0] < self.onset[side] - ONSET_LEAD_MS {
                continue;
            }
            let from = self.row(n - 1);
            let r = diff([from[w], from[w + 1], from[w + 2]], shoulder);
            let m = self.moved(n, w);
            if dot(m, r) < -RETURNING * len(m) * len(r) {
                continue;
            }
            let pace = self.pace(n, w);
            if pace > top {
                top = pace;
                best = n;
            }
        }
        if best == 0 {
            return None;
        }
        let mut length = len(self.moved(best, w));
        let mut n = best - 1;
        while self.along(n, best, w) > 0.1 * top {
            length += len(self.moved(n, w));
            n -= 1;
        }
        n = best + 1;
        while self.along(n, best, w) > 0.1 * top {
            length += len(self.moved(n, w));
            n += 1;
        }
        let (e, m) = (self.moved(best, 1 + side * 3), self.moved(best, w));
        let c = SEGMENT_TABLE[4].5 / 100.0;
        let mid = [
            e[0] + (m[0] - e[0]) * c,
            e[1] + (m[1] - e[1]) * c,
            e[2] + (m[2] - e[2]) * c,
        ];
        Some(Stroke {
            speed: peak3(self.along(best - 1, best, w), top, self.along(best + 1, best, w)),
            length,
            forearm: len(mid) / len(m),
        })
    }

    fn peaks(&mut self, side: usize, t_ms: f64, dt: f64) {
        let [_, a, b] = self.recent[side];
        let c = self.raw[15 + side];
        self.recent[side] = [a, b, c];
        let sp = if b >= a && b >= c { peak3(a, b, c) } else { c };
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

    fn punch(&mut self, side: usize, t_ms: f64) {
        let (w, s) = (15 + side, 11 + side);
        if !self.boxing || !self.measured[w] || !self.measured[s] {
            self.active[side] = false;
            self.retracting[side] = false;
            return;
        }
        let sp = len(self.vel(w));
        let r = diff(self.p(w), self.p(s));
        let rn = len(r);
        let radial = if rn > 0.0 { dot(diff(self.vel(w), self.vel(s)), r) / rn } else { 0.0 };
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
            if sp > PUNCH_ON && radial > 0.0 && t_ms - self.ended[side] >= PUNCH_REFRACTORY_MS {
                self.active[side] = true;
                self.retracting[side] = false;
                self.onset[side] = t_ms;
                self.cur_reach[side] = reach;
                self.reach_t[side] = t_ms;
            }
            return;
        }
        if reach > self.cur_reach[side] {
            self.cur_reach[side] = reach;
            self.reach_t[side] = t_ms;
        }
        if sp >= PUNCH_OFF && radial >= -RETURNING * sp {
            return;
        }
        self.active[side] = false;
        self.ended[side] = t_ms;
        let k = match self.stroke(side) {
            Some(k) => k,
            None => return,
        };
        let pm = self.punch_mass();
        let v2 = k.speed * k.speed;
        let fore = SEGMENT_TABLE[4].4 * k.forearm * k.forearm;
        self.retracting[side] = true;
        self.punches[side] += 1.0;
        self.last_speed[side] = k.speed;
        self.last_force[side] = STROKE_FORCE * pm * v2 / k.length;
        self.last_power[side] = STROKE_POWER * pm * v2 * k.speed / k.length;
        self.last_energy[side] = 0.5 * self.mass * (SEGMENT_TABLE[6].4 + fore) / 100.0 * v2;
        self.last_reach[side] = self.cur_reach[side];
        self.punch_cadence.add(t_ms);
        self.punch_trend.add(t_ms, k.speed);
    }

    fn rep(&mut self, t_ms: f64) {
        let h = self.height;
        if !self.plank {
            self.restart_rep(t_ms);
            return;
        }
        match self.rep_state {
            0 => {
                self.rep_hi = self.rep_hi.max(h);
                self.rep_top = self.rep_top.max(h);
                if h >= self.rep_hi - TOP_BAND_M {
                    self.rep_desc_t = t_ms;
                }
                if h < self.rep_hi - REP_RISE_M {
                    self.rep_state = 1;
                    self.rep_lo = h;
                    self.rep_lo_t = t_ms;
                }
            }
            1 => {
                self.rep_lo = self.rep_lo.min(h);
                if h <= self.rep_lo + TOP_BAND_M {
                    self.rep_lo_t = t_ms;
                }
                if h > self.rep_lo + REP_RISE_M {
                    self.rep_state = 2;
                    self.rep_hi = h;
                    self.rep_hi_t = t_ms;
                    self.rep_near_t = 0.0;
                }
            }
            _ => {
                if h > self.rep_hi {
                    self.rep_hi = h;
                    self.rep_hi_t = t_ms;
                }
                let near = h >= self.rep_top - REP_NEAR_TOP_M;
                if near && self.rep_near_t == 0.0 {
                    self.rep_near_t = t_ms;
                }
                // A pause on the way up is part of the rep: it ends at the top, or when the body
                // sinks again.
                if (near && self.vup < REP_TOP_SPEED) || h < self.rep_hi - REP_RISE_M {
                    self.reps += 1.0;
                    self.rep_work = self.mass * GRAVITY * (self.rep_hi - self.rep_lo);
                    // The slow first and last centimetres cannot be timed: power leaves both out.
                    let (end, height) = if self.rep_near_t > 0.0 {
                        (self.rep_near_t, self.rep_top - REP_NEAR_TOP_M)
                    } else {
                        (self.rep_hi_t, self.rep_hi)
                    };
                    let rise = (end - self.rep_lo_t) / 1000.0;
                    let timed = height - self.rep_lo - TOP_BAND_M;
                    self.rep_power =
                        if rise > 0.0 { self.mass * GRAVITY * timed / rise } else { 0.0 };
                    self.rep_tempo = self.rep_hi_t - self.rep_desc_t;
                    self.rep_gain = self.rep_work;
                    self.rep_cadence.add(t_ms);
                    self.rep_trend.add(t_ms, self.rep_power);
                    self.rep_state = 0;
                    self.rep_desc_t = self.rep_hi_t;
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
        self.mech_power += decay(dt, MET_TAU_S) * (gain / dt - self.mech_power);
        self.kcal += self.met() * MET_W_PER_KG * self.mass * dt / J_PER_KCAL;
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
        let mut s = [0.0f64; SCALARS];
        for side in 0..2 {
            s[S_WRIST_SPEED_L + side] = self.raw[15 + side];
            s[S_PEAK_SPEED_L + side] = self.peak[side];
            s[S_SESSION_PEAK_L + side] = self.side_peak[side];
            s[S_PUNCH_COUNT_L + side] = self.punches[side];
            s[S_PUNCH_SPEED_L + side] = self.last_speed[side];
            s[S_PUNCH_FORCE_L + side] = self.last_force[side];
            s[S_PUNCH_POWER_L + side] = self.last_power[side];
            s[S_PUNCH_ENERGY_L + side] = self.last_energy[side];
            s[S_PUNCH_REACH_L + side] = self.last_reach[side];
            s[S_RETRACT_MS_L + side] = self.retract_ms[side];
        }
        s[S_COM_X] = self.com[0];
        s[S_COM_Y] = self.com[1];
        s[S_COM_Z] = self.com[2];
        s[S_COM_HEIGHT] = self.height;
        s[S_COM_VUP] = self.vup;
        s[S_TRUNK_ROTATION] = self.trunk;
        s[S_TRUNK_ROTATION_VEL] = self.trunk_vel;
        s[S_HIPS_SEEN] = if self.hips_seen { 1.0 } else { 0.0 };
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
        s[S_PUNCH_MASS] = self.punch_mass();
        s[S_SESSION_PEAK] = self.session_peak;
        s[S_KE_TOTAL] = self.ke_total;
        s[S_MECH_WORK] = self.mech_work;
        s[S_MET] = self.met();
        s[S_KCAL] = self.kcal;
        // Two hands at rest are not asymmetric: the index needs a hand that really moved.
        if self.session_peak > PUNCH_OFF {
            s[S_SYM_SPEED] = symmetry(self.side_peak[0], self.side_peak[1]);
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    const FPS60: f64 = 1000.0 / 60.0;
    const FPS30: f64 = 1000.0 / 30.0;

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
    fn a_punch_has_speed_force_power_energy_reach_and_retraction() {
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
        assert!(scalar(&b, S_PUNCH_POWER_L) > 0.0);
        let pm = 80.0 * PUNCH_MASS_PCT / 100.0;
        let e = scalar(&b, S_PUNCH_ENERGY_L);
        assert!(e > 0.0 && e < 0.5 * pm * v * v, "the forearm is slower than the fist: {e}");
        assert!(scalar(&b, S_PUNCH_REACH_L) > 0.8, "reach {}", scalar(&b, S_PUNCH_REACH_L));
        assert!(scalar(&b, S_RETRACT_MS_L) > 0.0, "retracted");
        assert!(scalar(&b, S_SESSION_PEAK) >= v - 0.1);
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
    fn confidence_follows_the_body() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        for i in 0..120 {
            let mut lm = standing();
            let dx = 0.05 * (i as f64 * 0.3).sin();
            for k in 0..JOINTS {
                lm[k * 3] += dx as f32;
                lm[99 + k] = if k == 15 { 0.2 } else { 0.95 };
            }
            b.step(t, &lm);
            t += FPS30;
        }
        assert!(b.out[OUT_VIS + 15] < 0.5);
        assert!(scalar(&b, S_VIS_MEAN) < 0.95);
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
        assert_eq!(scalar(&b, S_SESSION_PEAK), 0.0);
        assert_eq!(scalar(&b, S_KE_TOTAL), 0.0);
    }

    #[test]
    fn rest_at_the_top_is_not_part_of_the_rep() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        while t < 5000.0 {
            // Three seconds in the top position, then one rep of two seconds.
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
        for _ in 0..20 {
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
        assert!(b.stroke(0).is_none());
        assert_eq!(peak3(1.0, 1.0, 1.0), 1.0);
        assert_eq!(peak3(0.0, 12.0, 0.0), 13.0);
        assert!(peak3(12.0, 12.0, 0.0) < 12.0 * 1.2);
    }

    // ---- Accuracy, against synthetic motion of known truth: 30 fps through the camera's One Euro
    // filter. The same cases and bounds as tests/unit/biomech-accuracy.test.ts. ----

    const STROKE: f64 = 0.445;

    /// A smooth (minimum-jerk) move from 0 to 1.
    fn smooth(u: f64) -> f64 {
        let p = u.clamp(0.0, 1.0);
        p * p * p * (10.0 - 15.0 * p + 6.0 * p * p)
    }

    fn put(lm: &mut [f32; BIO_INPUTS], k: usize, at: [f64; 3]) {
        for ax in 0..3 {
            lm[k * 3 + ax] = at[ax] as f32;
        }
    }

    /// Both fists at the chin, the left one `d` metres straight in front of its shoulder.
    fn boxer(d: f64) -> [f32; BIO_INPUTS] {
        let mut lm = standing();
        for (i, reach) in [d, 0.1].iter().enumerate() {
            let x = if i == 0 { 0.18 } else { -0.18 };
            let a = (0.28 * 0.28 - 0.27 * 0.27 + reach * reach) / (2.0 * reach);
            let h = (0.28 * 0.28 - a * a).max(0.0).sqrt();
            put(&mut lm, 13 + i, [x, -0.5 + h, -a]);
            put(&mut lm, 15 + i, [x, -0.5, -reach]);
        }
        lm
    }

    /// Straights of `out` ms and `back` ms, starting at each of `starts`.
    fn straights(t: f64, starts: &[f64], out: f64, back: f64) -> [f32; BIO_INPUTS] {
        let mut d = 0.1;
        for s in starts {
            let u = t - s;
            if u >= 0.0 {
                let way = if u < out { smooth(u / out) } else { 1.0 - smooth((u - out) / back) };
                d = 0.1 + STROKE * way;
            }
        }
        boxer(d)
    }

    /// Plays a motion from `from` for `ms` through the filter into the biomechanics.
    fn play(b: &mut Biomech, from: f64, ms: f64, pose: &dyn Fn(f64) -> [f32; BIO_INPUTS]) {
        let mut bank = crate::OneEuroBank::new();
        bank.init(99, 1.5, 10.0, 1.0);
        let mut t = from;
        while t < from + ms {
            let mut lm = pose(t);
            let raw = lm;
            bank.filter(t, &raw[..99], &mut lm[..99]);
            b.step(t, &lm);
            t += FPS30;
        }
    }

    #[test]
    fn speed_and_force_rise_with_the_punch() {
        let mut before = 0.0;
        for ms in [250.0, 160.0, 110.0, 90.0] {
            let v = 1.875 * STROKE * 1000.0 / ms;
            let f = 1.6725 * 5.7735 * STROKE * 1e6 / (ms * ms);
            let (mut speed, mut force) = (0.0, 0.0);
            for i in 0..20 {
                let mut b = Biomech::new();
                let phase = i as f64 * FPS30 / 20.0;
                play(&mut b, phase, 1500.0, &|t| straights(t, &[600.0], ms, ms));
                assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 1.0, "{ms} ms, phase {i}");
                let k = scalar(&b, S_PUNCH_SPEED_L) / v;
                assert!(k > 0.74 && k < 1.08, "{ms} ms, phase {i}: {k} of the true speed");
                speed += k / 20.0;
                force += scalar(&b, S_PUNCH_FORCE_L) / 20.0;
            }
            assert!((speed - 1.0).abs() < 0.16, "{ms} ms: {speed} of the true speed");
            assert!((force / f - 1.0).abs() < 0.22, "{ms} ms: {force} N for {f} N");
            assert!(force > before * 1.2, "{ms} ms: {force} N after {before} N");
            before = force;
        }
    }

    #[test]
    fn a_double_jab_is_two_punches_in_every_frame_phase() {
        for i in 0..20 {
            let mut b = Biomech::new();
            let phase = i as f64 * FPS30 / 20.0;
            play(&mut b, phase, 2000.0, &|t| straights(t, &[600.0, 1050.0], 160.0, 110.0));
            assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 2.0, "phase {i}");
        }
    }

    #[test]
    fn arm_circles_before_boxing_stay_out_of_the_set() {
        let mut b = Biomech::new();
        b.set_boxing(false);
        let warm = [300.0, 900.0, 1500.0, 2100.0];
        play(&mut b, 0.0, 3000.0, &|t| straights(t, &warm, 110.0, 110.0));
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 0.0);
        b.set_boxing(true);
        let set = [3500.0, 4500.0, 5500.0, 6500.0];
        play(&mut b, 3000.0, 4200.0, &|t| straights(t, &set, 200.0, 200.0));
        assert_eq!(scalar(&b, S_PUNCH_COUNT_L), 4.0);
        assert!((scalar(&b, S_PUNCH_CADENCE) - 60.0).abs() < 5.0);
        assert!(scalar(&b, S_PUNCH_FATIGUE).abs() < 5.0);
    }

    #[test]
    fn hidden_legs_burn_no_calories() {
        let mut b = Biomech::new();
        play(&mut b, 0.0, 60_000.0, &|t| {
            let mut lm = standing();
            for k in 25usize..29 {
                lm[99 + k] = 0.1;
                if (t / 1000.0) as i64 % 2 == 1 {
                    lm[k * 3 + 1] -= if k < 27 { 0.35 } else { 0.5 };
                    lm[k * 3 + 2] -= if k < 27 { 0.35 } else { 0.2 };
                }
            }
            lm
        });
        assert!((scalar(&b, S_MET) - 1.0).abs() < 1e-3, "MET {}", scalar(&b, S_MET));
        assert_eq!(scalar(&b, S_PLANK), 0.0);
    }

    #[test]
    fn one_bad_frame_of_a_hidden_wrist_is_no_record() {
        let mut b = Biomech::new();
        play(&mut b, 0.0, 1000.0, &|t| {
            let mut lm = standing();
            if (t - 10.0 * FPS30).abs() < 1.0 {
                lm[15 * 3] += 1.0;
                lm[99 + 15] = 0.1;
            }
            lm
        });
        assert!(scalar(&b, S_SESSION_PEAK_L) < 0.05);
        assert_eq!(scalar(&b, S_SYM_SPEED), 0.0);
        assert!(b.out[OUT_ROM_MAX] - b.out[OUT_ROM_MIN] < 0.1);
    }

    #[test]
    fn a_trunk_turned_out_of_sight_has_no_rate_when_the_hips_return() {
        let mut b = Biomech::new();
        for i in 0..105 {
            let t = i as f64 * FPS30;
            let mut lm = standing();
            let th = (40.0 * ((t - 500.0) / 1500.0).clamp(0.0, 1.0)).to_radians();
            for (k, sx) in [(11usize, 0.18f64), (12, -0.18)] {
                put(&mut lm, k, [sx * th.cos(), -0.5, sx * th.sin()]);
            }
            if (500.0..2500.0).contains(&t) {
                lm[99 + 23] = 0.2;
                lm[99 + 24] = 0.2;
            }
            b.step(t, &lm);
            assert!(scalar(&b, S_TRUNK_ROTATION_VEL).abs() < 5.0, "at {t}");
        }
    }

    #[test]
    fn a_long_gap_forgets_the_effort_and_a_clock_set_back_starts_again() {
        let mut b = Biomech::new();
        let hands = |z: f64| {
            let mut lm = standing();
            lm[15 * 3 + 2] = z as f32;
            lm[16 * 3 + 2] = z as f32;
            lm
        };
        for i in 0..300 {
            b.step(i as f64 * FPS30, &hands(-0.3 * (i as f64 / 2.0).sin()));
        }
        assert!(scalar(&b, S_MET) > 1.5);
        b.step(610_000.0, &hands(0.0));
        assert!((scalar(&b, S_MET) - 1.0).abs() < 1e-6);
        let steps = scalar(&b, S_STEPS);
        b.step(0.0, &hands(0.0));
        b.step(f64::NAN, &hands(0.0));
        b.step(FPS30, &hands(0.05));
        assert_eq!(scalar(&b, S_STEPS), steps + 1.0);
        assert!((scalar(&b, S_WRIST_SPEED_L) - 1.5).abs() < 1e-3);
    }

    #[test]
    fn a_pause_on_the_way_up_is_part_of_the_rep() {
        let mut b = Biomech::new();
        let mut t = 0.0;
        let height = |z: f64| {
            // plank() is at its top when its cosine is 1: pick the moment with height z.
            let turn = (2.0 * z - 1.0).clamp(-1.0, 1.0).acos() / (2.0 * core::f64::consts::PI);
            plank(turn * 2000.0, 2000.0)
        };
        // Half a second at the top, one second down, then up with a pause half-way.
        while t < 4000.0 {
            let up = (t - 1500.0) / 2000.0;
            let z = if up <= 0.0 {
                1.0 - smooth((t - 500.0) / 1000.0)
            } else if up < 0.4 {
                0.5 * smooth(up / 0.4)
            } else {
                0.5 + 0.5 * smooth((up - 0.6) / 0.4)
            };
            b.step(t, &height(z));
            t += FPS30;
        }
        assert_eq!(scalar(&b, S_REP_COUNT), 1.0);
        let com = |z: f64| {
            let mut c = Biomech::new();
            c.step(0.0, &height(z));
            scalar(&c, S_COM_HEIGHT)
        };
        let truth = DEFAULT_MASS_KG * GRAVITY * (com(1.0) - com(0.0));
        assert!((scalar(&b, S_REP_WORK) / truth - 1.0).abs() < 0.04, "{} of {truth} J",
            scalar(&b, S_REP_WORK));
    }
}
