//! Spike for ADR 0012: what Rhai costs inside BoxER's WebAssembly.
//!
//! The push-up cycle machine (the state machine of `src/analysis/pushups.ts`, reduced to its
//! inputs) is written twice: once in plain Rust (`Native`), once as a Rhai script evaluated by
//! an embedded, sandboxed engine (`Script`, behind the `rhai-lean` / `rhai-full` features). Both
//! read one frame's signals and return the same event code, so the measurement
//! (`crates/rhai-probe/measure.mjs`, run in CI only) can check they agree before it times them.
//!
//! The probe is not shipped: the app's kernel is `crates/kernel`, which stays dependency-free.
//!
//! Event codes: 0 nothing, 1 a rep, 2 a rep with sagging hips, 3 a rep with piked hips,
//! 4 a shallow partial.

#[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
pub mod script;

/// Signals of one frame, in the input buffer's order.
pub const IN_GATE: usize = 0;
pub const IN_ELBOW: usize = 1;
pub const IN_HAS_LINE: usize = 2;
pub const IN_LINE: usize = 3;
pub const IN_SIGN: usize = 4;
pub const INPUTS: usize = 5;

/// The push-up thresholds (content/thresholds/PUSHUP_*.json) and the elbow smoothing.
pub const UP: f64 = 150.0;
pub const DOWN: f64 = 100.0;
pub const SHALLOW: f64 = 130.0;
pub const LINE: f64 = 165.0;
pub const ALPHA: f64 = 0.5;

/// The cycle machine in plain Rust.
pub struct Native {
    phase: u8,
    primed: bool,
    ema: f64,
    min_e: f64,
    min_l: f64,
    l_sign: f64,
    start: f64,
}

impl Native {
    pub const fn new() -> Self {
        Self {
            phase: 0,
            primed: false,
            ema: 0.0,
            min_e: 180.0,
            min_l: 180.0,
            l_sign: 0.0,
            start: 0.0,
        }
    }

    /// One frame at `t` (ms); returns the event code.
    pub fn step(&mut self, t: f64, x: &[f64; INPUTS]) -> i32 {
        if x[IN_GATE] < 1.0 {
            *self = Self::new();
            return 0;
        }
        let elbow = x[IN_ELBOW];
        if self.primed {
            self.ema += ALPHA * (elbow - self.ema);
        } else {
            self.ema = elbow;
            self.primed = true;
        }
        if self.phase == 0 {
            if self.ema >= UP {
                self.phase = 1;
            }
            self.start = t;
            return 0;
        }
        if self.ema < self.min_e {
            self.min_e = self.ema;
        }
        if x[IN_HAS_LINE] >= 1.0 && x[IN_LINE] < self.min_l {
            self.min_l = x[IN_LINE];
            self.l_sign = x[IN_SIGN];
        }
        let mut ev = 0;
        if self.phase == 1 && self.ema <= DOWN {
            self.phase = 2;
        } else if self.ema >= UP {
            if self.phase == 2 {
                ev = 1;
                if self.min_l < LINE {
                    ev = if self.l_sign > 0.0 { 2 } else { 3 };
                }
            } else if self.min_e <= SHALLOW {
                ev = 4;
            }
            self.phase = 1;
            self.min_e = 180.0;
            self.min_l = 180.0;
            self.start = t;
        }
        ev
    }
}

impl Default for Native {
    fn default() -> Self {
        Self::new()
    }
}

// ---- The WebAssembly ABI of the probe. ----

struct Probe {
    input: [f64; INPUTS],
    native: Native,
}

static mut PROBE: Probe = Probe { input: [0.0; INPUTS], native: Native::new() };

fn probe() -> &'static mut Probe {
    // SAFETY: single-threaded WebAssembly; every export runs to completion before the next.
    unsafe { &mut *core::ptr::addr_of_mut!(PROBE) }
}

#[no_mangle]
pub extern "C" fn probe_input_ptr() -> *mut f64 {
    probe().input.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn probe_native_reset() {
    probe().native = Native::new();
}

#[no_mangle]
pub extern "C" fn probe_native_step(t: f64) -> i32 {
    let p = probe();
    p.native.step(t, &p.input)
}

#[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
#[no_mangle]
pub extern "C" fn probe_rhai_compile() -> i32 {
    script::compile()
}

#[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
#[no_mangle]
pub extern "C" fn probe_rhai_step(t: f64) -> i32 {
    script::step(t, &probe().input)
}

#[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
#[no_mangle]
pub extern "C" fn probe_rhai_sandbox() -> i32 {
    script::sandbox()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A push-up every two seconds at 30 fps; every third with sagging hips.
    pub fn frames(n: usize) -> Vec<(f64, [f64; INPUTS])> {
        (0..n)
            .map(|i| {
                let t = i as f64 * 1000.0 / 30.0;
                let elbow = 125.0 + 45.0 * (2.0 * core::f64::consts::PI * t / 2000.0).cos();
                let rep = (t / 2000.0) as usize;
                let line = if rep % 3 == 2 { 150.0 } else { 175.0 };
                let gate = if (20_000.0..21_000.0).contains(&t) { 0.0 } else { 1.0 };
                (t, [gate, elbow, 1.0, line, 1.0])
            })
            .collect()
    }

    #[test]
    fn native_counts_the_cycles() {
        let mut m = Native::new();
        let events: Vec<i32> = frames(1800).iter().map(|(t, x)| m.step(*t, x)).collect();
        let reps = events.iter().filter(|e| (1..=3).contains(*e)).count();
        assert!(reps >= 25 && reps <= 30, "{reps} reps");
        assert!(events.contains(&2), "a sagging rep is named");
    }

    #[test]
    fn a_shallow_cycle_is_a_partial() {
        let mut m = Native::new();
        let mut out = vec![];
        for i in 0..300 {
            let t = i as f64 * 1000.0 / 30.0;
            let elbow = 147.5 + 22.5 * (2.0 * core::f64::consts::PI * t / 2000.0).cos();
            out.push(m.step(t, &[1.0, elbow, 0.0, 0.0, 0.0]));
        }
        assert!(out.contains(&4));
        assert!(!out.contains(&1));
    }

    #[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
    #[test]
    fn the_script_agrees_with_native_rust() {
        assert_eq!(script::compile(), 0);
        let mut m = Native::new();
        for (t, x) in frames(1800) {
            assert_eq!(script::step(t, &x), m.step(t, &x), "at {t} ms");
        }
    }

    #[cfg(any(feature = "rhai-lean", feature = "rhai-full"))]
    #[test]
    fn the_sandbox_stops_a_runaway_script() {
        assert_eq!(script::sandbox(), 1);
    }
}
