//! Prismatic BoxER pose kernel, compiled to WebAssembly.
//!
//! Two jobs on every camera frame, over linear memory shared with JavaScript (no wasm-bindgen; the
//! one dependency is Rhai, built lean, for the exercise scripts of ADR 0012):
//!
//! * a One Euro filter (Casiraghi, Roussel, Vogel, CHI 2012) over every landmark coordinate:
//!   steady when the body is still, quick when it moves, so the analysers read less jitter;
//! * the joint angles the analysers reason about, computed in one batch.
//!
//! The JavaScript side (src/kernel/index.ts) writes a frame into the input buffer, calls
//! `kernel_filter` or `kernel_angles`, and reads the output buffer. The same maths lives in
//! TypeScript (`createTsKernel`) as the fallback and as the test oracle.
//!
//! A third job, `biomech`, reads the world landmarks over time: velocities, accelerations,
//! punch speed and force, the centre of mass and the work of a push-up (docs/biomechanics.md).
//!
//! A fourth, `scripts`, runs the exercise definitions of `content/` (ADR 0012): one Rhai script
//! per exercise, embedded at build time, evaluated per frame over the signals its analyser reads.
//! The scripts run only here; the TypeScript kernel has no twin of them.

pub mod biomech;
pub mod content;
pub mod scripts;

use biomech::Biomech;

/// Largest number of channels the filter holds: 33 landmarks x (x, y, z) x (image, world) = 198.
pub const MAX_CHANNELS: usize = 256;

/// The angles `kernel_angles` writes, in order: (first, vertex, last) landmark indices.
/// Mirrored by `ANGLES` in src/kernel/index.ts; a test there checks both tables agree.
pub const ANGLE_TABLE: [(usize, usize, usize); 10] = [
    (11, 13, 15), // elbow left
    (12, 14, 16), // elbow right
    (13, 11, 23), // shoulder left
    (14, 12, 24), // shoulder right
    (11, 23, 25), // hip left
    (12, 24, 26), // hip right
    (23, 25, 27), // knee left
    (24, 26, 28), // knee right
    (11, 23, 27), // body line left
    (12, 24, 28), // body line right
];

/// A bank of One Euro filters sharing one clock.
pub struct OneEuroBank {
    channels: usize,
    min_cutoff: f64,
    beta: f64,
    d_cutoff: f64,
    x: [f64; MAX_CHANNELS],
    dx: [f64; MAX_CHANNELS],
    t_prev: f64,
    primed: bool,
}

fn alpha(cutoff: f64, dt: f64) -> f64 {
    let tau = 1.0 / (2.0 * core::f64::consts::PI * cutoff);
    1.0 / (1.0 + tau / dt)
}

impl OneEuroBank {
    pub const fn new() -> Self {
        Self {
            channels: 0,
            min_cutoff: 1.0,
            beta: 0.0,
            d_cutoff: 1.0,
            x: [0.0; MAX_CHANNELS],
            dx: [0.0; MAX_CHANNELS],
            t_prev: 0.0,
            primed: false,
        }
    }

    /// Sets the parameters and forgets the history. Channels beyond MAX_CHANNELS are clamped.
    pub fn init(&mut self, channels: usize, min_cutoff: f64, beta: f64, d_cutoff: f64) {
        self.channels = channels.min(MAX_CHANNELS);
        self.min_cutoff = min_cutoff;
        self.beta = beta;
        self.d_cutoff = d_cutoff;
        self.reset();
    }

    pub fn reset(&mut self) {
        self.primed = false;
        self.x = [0.0; MAX_CHANNELS];
        self.dx = [0.0; MAX_CHANNELS];
    }

    pub fn channels(&self) -> usize {
        self.channels
    }

    /// Filters `input` at time `t_ms` into `output`. The first sample passes through; a sample
    /// that does not move time forward, or a value that is not finite, repeats the last output.
    pub fn filter(&mut self, t_ms: f64, input: &[f32], output: &mut [f32]) {
        let n = self.channels.min(input.len()).min(output.len());
        if !self.primed {
            for i in 0..n {
                let v = input[i] as f64;
                self.x[i] = if v.is_finite() { v } else { 0.0 };
                self.dx[i] = 0.0;
                output[i] = self.x[i] as f32;
            }
            self.t_prev = t_ms;
            self.primed = true;
            return;
        }
        let dt = (t_ms - self.t_prev) / 1000.0;
        if !(dt > 0.0) {
            for i in 0..n {
                output[i] = self.x[i] as f32;
            }
            return;
        }
        self.t_prev = t_ms;
        let a_d = alpha(self.d_cutoff, dt);
        for i in 0..n {
            let v = input[i] as f64;
            if !v.is_finite() {
                output[i] = self.x[i] as f32;
                continue;
            }
            let d = (v - self.x[i]) / dt;
            self.dx[i] += a_d * (d - self.dx[i]);
            let cutoff = self.min_cutoff + self.beta * self.dx[i].abs();
            self.x[i] += alpha(cutoff, dt) * (v - self.x[i]);
            output[i] = self.x[i] as f32;
        }
    }
}

impl Default for OneEuroBank {
    fn default() -> Self {
        Self::new()
    }
}

/// The angle at b between b->a and b->c in degrees, 0 when either ray has no length.
pub fn angle_deg(a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> f64 {
    let u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    let v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    let nu = (u[0] * u[0] + u[1] * u[1] + u[2] * u[2]).sqrt();
    let nv = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if nu == 0.0 || nv == 0.0 {
        return 0.0;
    }
    let cos = ((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (nu * nv)).clamp(-1.0, 1.0);
    cos.acos().to_degrees()
}

/// Every angle of ANGLE_TABLE from 33 landmarks laid out as x, y, z triples.
pub fn angles(landmarks: &[f32], out: &mut [f32]) {
    let p = |k: usize| -> [f64; 3] {
        let i = k * 3;
        [landmarks[i] as f64, landmarks[i + 1] as f64, landmarks[i + 2] as f64]
    };
    for (slot, (a, b, c)) in ANGLE_TABLE.iter().enumerate() {
        if slot < out.len() {
            out[slot] = angle_deg(p(*a), p(*b), p(*c)) as f32;
        }
    }
}

// ---- The WebAssembly ABI: one kernel per instance, single-threaded. ----

struct Kernel {
    bank: OneEuroBank,
    input: [f32; MAX_CHANNELS],
    output: [f32; MAX_CHANNELS],
    angles: [f32; ANGLE_TABLE.len()],
    bio: Biomech,
}

static mut KERNEL: Kernel = Kernel {
    bank: OneEuroBank::new(),
    input: [0.0; MAX_CHANNELS],
    output: [0.0; MAX_CHANNELS],
    angles: [0.0; ANGLE_TABLE.len()],
    bio: Biomech::new(),
};

fn kernel() -> &'static mut Kernel {
    // SAFETY: WebAssembly instances here are single-threaded and every export runs to
    // completion before the next one starts, so no two references are ever alive at once.
    unsafe { &mut *core::ptr::addr_of_mut!(KERNEL) }
}

#[no_mangle]
pub extern "C" fn kernel_init(channels: u32, min_cutoff: f64, beta: f64, d_cutoff: f64) {
    kernel().bank.init(channels as usize, min_cutoff, beta, d_cutoff);
}

#[no_mangle]
pub extern "C" fn kernel_reset() {
    kernel().bank.reset();
}

#[no_mangle]
pub extern "C" fn kernel_capacity() -> u32 {
    MAX_CHANNELS as u32
}

#[no_mangle]
pub extern "C" fn kernel_input_ptr() -> *mut f32 {
    kernel().input.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn kernel_output_ptr() -> *const f32 {
    kernel().output.as_ptr()
}

#[no_mangle]
pub extern "C" fn kernel_angles_ptr() -> *const f32 {
    kernel().angles.as_ptr()
}

#[no_mangle]
pub extern "C" fn kernel_angle_count() -> u32 {
    ANGLE_TABLE.len() as u32
}

/// Filters the input buffer into the output buffer at `t_ms`.
#[no_mangle]
pub extern "C" fn kernel_filter(t_ms: f64) {
    let k = kernel();
    k.bank.filter(t_ms, &k.input, &mut k.output);
}

/// Angles from 33 world landmarks stored as x, y, z triples starting at `offset` in the input.
#[no_mangle]
pub extern "C" fn kernel_angles(offset: u32) {
    let k = kernel();
    let start = (offset as usize).min(MAX_CHANNELS);
    let end = (start + 99).min(MAX_CHANNELS);
    if end - start < 99 {
        k.angles = [0.0; ANGLE_TABLE.len()];
        return;
    }
    angles(&k.input[start..end], &mut k.angles);
}

/// Sets the body mass (kg) the biomechanics scale de Leva's segment table by.
#[no_mangle]
pub extern "C" fn kernel_bio_mass(kg: f64) {
    kernel().bio.set_mass(kg);
}

/// Forgets the biomechanics' history (keeps the body mass).
#[no_mangle]
pub extern "C" fn kernel_bio_reset() {
    kernel().bio.reset();
}

#[no_mangle]
pub extern "C" fn kernel_bio_ptr() -> *const f32 {
    kernel().bio.out.as_ptr()
}

#[no_mangle]
pub extern "C" fn kernel_bio_len() -> u32 {
    biomech::OUT_LEN as u32
}

/// One biomechanics step at `t_ms` over 33 world landmarks (x, y, z triples) followed by their 33
/// visibilities, starting at `offset` in the input buffer.
#[no_mangle]
pub extern "C" fn kernel_bio_step(t_ms: f64, offset: u32) {
    let k = kernel();
    let start = (offset as usize).min(MAX_CHANNELS);
    let end = (start + biomech::BIO_INPUTS).min(MAX_CHANNELS);
    k.bio.step(t_ms, &k.input[start..end]);
}

// ---- The exercise scripts (ADR 0012): one host, its input and output buffers. ----

struct ScriptIo {
    host: Option<scripts::Host>,
    input: [f64; scripts::INPUT_CAP],
    out: [f64; scripts::OUT_CAP],
}

static mut SCRIPTS: ScriptIo =
    ScriptIo { host: None, input: [0.0; scripts::INPUT_CAP], out: [0.0; scripts::OUT_CAP] };

fn script_io() -> &'static mut ScriptIo {
    // SAFETY: as `kernel()`: single-threaded, every export runs to completion.
    unsafe { &mut *core::ptr::addr_of_mut!(SCRIPTS) }
}

/// Compiles every script once; 0, or -(1 + index) of the first that does not compile (its
/// message then in `kernel_script_error_*`).
#[no_mangle]
pub extern "C" fn kernel_script_init() -> i32 {
    let io = script_io();
    if io.host.is_some() {
        return 0;
    }
    match scripts::Host::new() {
        Ok(h) => {
            io.host = Some(h);
            0
        }
        Err((i, message)) => {
            let mut failed = scripts::Host::empty();
            failed.error = message;
            io.host = Some(failed);
            -1 - i as i32
        }
    }
}

#[no_mangle]
pub extern "C" fn kernel_script_count() -> u32 {
    content::DEFINITIONS.len() as u32
}

/// The id of definition `i` as UTF-8 bytes: where they start, and how many.
#[no_mangle]
pub extern "C" fn kernel_script_id_ptr(i: u32) -> *const u8 {
    content::DEFINITIONS.get(i as usize).map_or(core::ptr::null(), |d| d.id.as_ptr())
}

#[no_mangle]
pub extern "C" fn kernel_script_id_len(i: u32) -> u32 {
    content::DEFINITIONS.get(i as usize).map_or(0, |d| d.id.len() as u32)
}

/// Opens an instance of definition `i`: its handle, or -1. With `tuned` 0 it takes the files'
/// thresholds, otherwise the first `tuned` inputs, one per threshold in the interface's order.
#[no_mangle]
pub extern "C" fn kernel_script_open(i: u32, tuned: u32) -> i32 {
    let io = script_io();
    let values = io.input.get(..tuned as usize).filter(|v| !v.is_empty());
    if tuned > 0 && values.is_none() {
        return -1;
    }
    match io.host.as_mut().and_then(|h| h.open(i as usize, values)) {
        Some(handle) => handle as i32,
        None => -1,
    }
}

#[no_mangle]
pub extern "C" fn kernel_script_close(handle: u32) {
    if let Some(h) = script_io().host.as_mut() {
        h.close(handle as usize);
    }
}

#[no_mangle]
pub extern "C" fn kernel_script_input_ptr() -> *mut f64 {
    script_io().input.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn kernel_script_out_ptr() -> *const f64 {
    script_io().out.as_ptr()
}

/// The input and output capacity, packed: input << 8 | output.
#[no_mangle]
pub extern "C" fn kernel_script_caps() -> u32 {
    (scripts::INPUT_CAP as u32) << 8 | scripts::OUT_CAP as u32
}

/// One frame of instance `handle` at `t_ms` over the first `input_len` inputs; 0, or the
/// negative code of `scripts::StepError` (the script's message then in `kernel_script_error_*`).
#[no_mangle]
pub extern "C" fn kernel_script_step(handle: u32, t_ms: f64, input_len: u32) -> i32 {
    let io = script_io();
    let n = (input_len as usize).min(scripts::INPUT_CAP);
    match io.host.as_mut() {
        Some(h) => match h.step(handle as usize, t_ms, &io.input[..n], &mut io.out) {
            Ok(()) => 0,
            Err(e) => e as i32,
        },
        None => scripts::StepError::Handle as i32,
    }
}

/// The last error a script raised, as UTF-8 bytes: where they start, and how many.
#[no_mangle]
pub extern "C" fn kernel_script_error_ptr() -> *const u8 {
    script_io().host.as_ref().map_or(core::ptr::null(), |h| h.error.as_ptr())
}

#[no_mangle]
pub extern "C" fn kernel_script_error_len() -> u32 {
    script_io().host.as_ref().map_or(0, |h| h.error.len() as u32)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bank(channels: usize) -> OneEuroBank {
        let mut b = OneEuroBank::new();
        b.init(channels, 1.0, 0.0, 1.0);
        b
    }

    #[test]
    fn constant_input_is_untouched() {
        let mut b = bank(3);
        let mut out = [0.0f32; 3];
        for i in 0..100 {
            b.filter(i as f64 * 33.0, &[0.25, -1.5, 3.0], &mut out);
            assert_eq!(out, [0.25, -1.5, 3.0]);
        }
    }

    #[test]
    fn a_step_converges() {
        let mut b = bank(1);
        let mut out = [0.0f32; 1];
        b.filter(0.0, &[0.0], &mut out);
        let mut prev = 0.0;
        for i in 1..=90 {
            b.filter(i as f64 * 1000.0 / 30.0, &[1.0], &mut out);
            assert!(out[0] >= prev, "monotone towards the step");
            prev = out[0];
        }
        assert!((out[0] - 1.0).abs() < 1e-3, "converged to {}", out[0]);
    }

    #[test]
    fn jitter_is_reduced() {
        let mut b = bank(1);
        let mut out = [0.0f32; 1];
        let (mut raw, mut smooth, mut last_raw, mut last_smooth) = (0.0, 0.0, 0.0f64, 0.0f64);
        for i in 0..600 {
            // A slow sine plus alternating noise of +-0.01, at 30 fps.
            let t = i as f64 * 1000.0 / 30.0;
            let x = (t / 1000.0).sin() * 0.1 + if i % 2 == 0 { 0.01 } else { -0.01 };
            b.filter(t, &[x as f32], &mut out);
            if i > 30 {
                raw += (x - last_raw).abs();
                smooth += (out[0] as f64 - last_smooth).abs();
            }
            last_raw = x;
            last_smooth = out[0] as f64;
        }
        assert!(raw / smooth > 3.0, "jitter reduced by {}", raw / smooth);
    }

    #[test]
    fn time_that_stands_still_repeats_the_last_output() {
        let mut b = bank(1);
        let mut out = [0.0f32; 1];
        b.filter(10.0, &[1.0], &mut out);
        b.filter(10.0, &[5.0], &mut out);
        assert_eq!(out[0], 1.0);
        b.filter(43.0, &[f32::NAN], &mut out);
        assert_eq!(out[0], 1.0);
    }

    #[test]
    fn right_angle_is_ninety() {
        assert!((angle_deg([1.0, 0.0, 0.0], [0.0; 3], [0.0, 1.0, 0.0]) - 90.0).abs() < 1e-9);
        assert_eq!(angle_deg([0.0; 3], [0.0; 3], [1.0, 0.0, 0.0]), 0.0);
    }

    #[test]
    fn angles_follow_the_table() {
        let mut lm = [0.0f32; 99];
        // Left elbow bent at 90: shoulder above the elbow, wrist forward of it.
        lm[11 * 3 + 1] = -0.3;
        lm[15 * 3] = 0.3;
        let mut out = [0.0f32; 10];
        angles(&lm, &mut out);
        assert!((out[0] - 90.0).abs() < 1e-4);
    }

    #[test]
    fn the_abi_round_trips() {
        kernel_init(2, 1.0, 0.0, 1.0);
        assert_eq!(kernel_capacity() as usize, MAX_CHANNELS);
        assert_eq!(kernel_angle_count(), 10);
        unsafe {
            *kernel_input_ptr() = 2.0;
            *kernel_input_ptr().add(1) = 3.0;
        }
        kernel_filter(0.0);
        let out = unsafe { core::slice::from_raw_parts(kernel_output_ptr(), 2) };
        assert_eq!(out, [2.0, 3.0]);
        kernel_reset();
        kernel_angles(250);
        let a = unsafe { core::slice::from_raw_parts(kernel_angles_ptr(), 10) };
        assert!(a.iter().all(|v| *v == 0.0));
        kernel_bio_mass(90.0);
        assert_eq!(kernel_bio_len() as usize, biomech::OUT_LEN);
        kernel_bio_step(0.0, 0);
        kernel_bio_step(33.0, 250);
        let out = unsafe { core::slice::from_raw_parts(kernel_bio_ptr(), biomech::OUT_LEN) };
        assert_eq!(out[biomech::OUT_SCALARS + biomech::S_MASS], 90.0);
        kernel_bio_reset();
    }

    #[test]
    fn the_script_abi_round_trips() {
        assert_eq!(kernel_script_open(0, 0), -1, "nothing opens before init");
        assert_eq!(kernel_script_step(0, 0.0, 0), scripts::StepError::Handle as i32);
        assert_eq!(kernel_script_error_len(), 0);
        assert!(kernel_script_error_ptr().is_null());
        kernel_script_close(0);
        assert_eq!(kernel_script_init(), 0);
        assert_eq!(kernel_script_init(), 0, "once");
        assert_eq!(kernel_script_caps(), 16 << 8 | 32);
        assert_eq!(kernel_script_count() as usize, content::DEFINITIONS.len());
        let p = content::DEFINITIONS.iter().position(|d| d.id == "pushups").unwrap() as u32;
        let id = unsafe {
            core::slice::from_raw_parts(kernel_script_id_ptr(p), kernel_script_id_len(p) as usize)
        };
        assert_eq!(id, b"pushups");
        assert!(kernel_script_id_ptr(99).is_null());
        assert_eq!(kernel_script_id_len(99), 0);
        let h = kernel_script_open(p, 0);
        assert!(h >= 0);
        let plank = [1.0, 80.0, 0.9, 160.0, 0.0, 175.0, 1.0];
        unsafe { core::ptr::copy_nonoverlapping(plank.as_ptr(), kernel_script_input_ptr(), 7) };
        assert_eq!(kernel_script_step(h as u32, 0.0, 7), 0);
        let out = unsafe { core::slice::from_raw_parts(kernel_script_out_ptr(), 4) };
        assert_eq!(out, [1.0, 160.0, 175.0, 0.0]);
        assert_eq!(kernel_script_step(h as u32, 0.0, 2), scripts::StepError::Input as i32);
        kernel_script_close(h as u32);
        assert_eq!(kernel_script_step(h as u32, 0.0, 7), scripts::StepError::Handle as i32);
        assert_eq!(kernel_script_open(99, 0), -1);
        assert_eq!(kernel_script_open(p, 1), -1, "one value per threshold");
        assert_eq!(kernel_script_open(p, 99), -1, "more than the input holds");
        let constants = content::DEFINITIONS[p as usize].constants.len() as u32;
        assert!(kernel_script_open(p, constants) >= 0);
    }
}
