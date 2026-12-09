//! The exercise scripts (ADR 0012): one Rhai file per exercise under `content/exercises/`,
//! embedded at build time (`content.rs`, derived by `scripts/content.mjs`), compiled once when the
//! kernel starts and evaluated once per frame per analyser.
//!
//! Each analyser opens an instance: its own scope, holding the script's thresholds as constants,
//! its signals as inputs, its state as variables that persist between frames, and `t`, the
//! frame's time in ms. The script reports through five host functions: `count_rep(depth,
//! duration)`, `count_partial()`, `name_fault(fault)`, `show(gauge, value)` and
//! `show_phase(phase)`; every name it passes must be one its interface declares. `floor(x)`
//! takes whole numbers of a number as Math.floor does.
//!
//! A script times an event between frames with four more: `cross_time` and `cross_sigma` place a
//! threshold crossing inside the frame interval and give its standard uncertainty, `peak3` and
//! `peak3_sigma` do the same for the extreme of three samples (see `cross_time` for the models).
//!
//! A script keeps rows between frames in the windows its interface declares, each a table of
//! named columns: `keep(window, column, value, ...)` appends a row naming every column once,
//! `rows`, `first`, `quantile` and `quantile_where` read, `forget` and `forget_before` drop. A
//! window refuses a row past MAX_ROWS (it never drops one by itself), a value that is not a
//! number, and a read of no row; sorting a window for a quantile is charged to the frame's
//! operation budget.
//!
//! The sandbox: a raw engine (no standard library packages, no modules, no print, no time), an
//! operation budget per frame, strict variables (a name not declared fails at compile time), and
//! a WebAssembly module that imports nothing from its host, so no script reaches any I/O.

use std::any::TypeId;
use std::cell::{Cell, RefCell};

use rhai::{
    Dynamic, Engine, EvalAltResult, ImmutableString, NativeCallContext, Position, Scope, AST, INT,
};

use crate::content::DEFINITIONS;

/// Operations one frame of one script may spend; a push-up frame spends about a hundred.
pub const MAX_OPERATIONS: u64 = 10_000;
pub const INPUT_CAP: usize = 32;
pub const OUT_CAP: usize = 32;
pub const MAX_GAUGES: usize = 8;
/// The most windows one script declares, columns one window has, and rows it holds.
pub const MAX_WINDOWS: usize = 4;
pub const MAX_COLUMNS: usize = 8;
pub const MAX_ROWS: usize = 1024;

/// Output layout of one frame: the phase's index (-1 when not shown), one value per gauge (NaN
/// when not shown), the number of events, then each event as (kind, a, b).
pub const O_PHASE: usize = 0;
pub const O_GAUGES: usize = 1;
pub const EVENT_REP: f64 = 1.0;
pub const EVENT_PARTIAL: f64 = 2.0;
pub const EVENT_FAULT: f64 = 3.0;

/// A state variable's starting value.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Value {
    Number(f64),
    Flag(bool),
    Text(&'static str),
}

/// One exercise: its script and the interface the script may name.
pub struct Definition {
    pub id: &'static str,
    pub source: &'static str,
    pub constants: &'static [(&'static str, f64)],
    pub signals: &'static [&'static str],
    pub state: &'static [(&'static str, Value)],
    pub phases: &'static [&'static str],
    pub gauges: &'static [&'static str],
    pub faults: &'static [&'static str],
    /// The windows by name, each the names of its columns; the first column is a row's time.
    pub windows: &'static [(&'static str, &'static [&'static str])],
}

type Fail = Box<EvalAltResult>;

/// Why a frame was not evaluated; the TypeScript side names the same codes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StepError {
    Handle = -1,
    Budget = -2,
    Runtime = -3,
    Input = -4,
    Overflow = -5,
}

/// What the host functions heard during one frame.
struct Frame {
    def: usize,
    id: &'static str,
    windows: &'static [(&'static str, &'static [&'static str])],
    phase: f64,
    gauges: [f64; MAX_GAUGES],
    events: Vec<(f64, f64, f64)>,
}

impl Frame {
    const fn new() -> Self {
        Self {
            def: 0,
            id: "",
            windows: &[],
            phase: -1.0,
            gauges: [f64::NAN; MAX_GAUGES],
            events: Vec::new(),
        }
    }

    fn begin(&mut self, def: usize) {
        self.def = def;
        self.id = DEFINITIONS[def].id;
        self.windows = DEFINITIONS[def].windows;
        self.phase = -1.0;
        self.gauges = [f64::NAN; MAX_GAUGES];
        self.events.clear();
    }
}

thread_local! {
    static FRAME: RefCell<Frame> = const { RefCell::new(Frame::new()) };
    /// The rows of the instance being stepped, one row-major table per window, moved in for the
    /// frame and back out after it.
    static WINDOWS: RefCell<Vec<Vec<f64>>> = const { RefCell::new(Vec::new()) };
    /// The engine's operations so far this frame, and those the window functions charged.
    static OPS: Cell<u64> = const { Cell::new(0) };
    static SPENT: Cell<u64> = const { Cell::new(0) };
}

/// Charges `n` operations to the frame: past MAX_OPERATIONS with the engine's own, the frame is
/// over its budget.
fn charge(n: u64) -> Result<(), Fail> {
    let spent = SPENT.with(|s| {
        s.set(s.get() + n);
        s.get()
    });
    if OPS.with(Cell::get) + spent > MAX_OPERATIONS {
        return Err(Box::new(EvalAltResult::ErrorTooManyOperations(Position::NONE)));
    }
    Ok(())
}

/// A window the current definition declares: its index and its columns.
fn window(name: &str) -> Result<(usize, &'static [&'static str]), Fail> {
    FRAME.with(|f| {
        let f = f.borrow();
        f.windows
            .iter()
            .position(|(n, _)| *n == name)
            .map(|i| (i, f.windows[i].1))
            .ok_or_else(|| format!("{}: window {name} is not declared", f.id).into())
    })
}

/// The index of column `col` of window `name`.
fn column(name: &str, cols: &[&str], col: &str) -> Result<usize, Fail> {
    cols.iter()
        .position(|c| *c == col)
        .ok_or_else(|| format!("window {name} has no column {col}").into())
}

/// A number a script passes, whole or not.
fn number(v: &Dynamic) -> Result<f64, Fail> {
    if let Ok(x) = v.as_float() {
        return Ok(x);
    }
    if let Ok(x) = v.as_int() {
        return Ok(f64::from(x));
    }
    Err(format!("{} is not a number", v.type_name()).into())
}

/// `keep(window, column, value, ...)`: appends one row, every column named once.
fn keep(name: &str, pairs: &[(ImmutableString, Dynamic)]) -> Result<(), Fail> {
    let (w, cols) = window(name)?;
    if pairs.len() != cols.len() {
        return Err(format!("keep({name}) names {} of its {} columns", pairs.len(), cols.len())
            .into());
    }
    let mut row = [f64::NAN; MAX_COLUMNS];
    let mut seen = [false; MAX_COLUMNS];
    for (col, v) in pairs {
        let c = column(name, cols, col)?;
        if seen[c] {
            return Err(format!("keep({name}) names {col} twice").into());
        }
        seen[c] = true;
        row[c] = number(v)?;
        if row[c].is_nan() {
            return Err(format!("keep({name}): {col} is not a number").into());
        }
    }
    WINDOWS.with(|ws| {
        let mut ws = ws.borrow_mut();
        if ws[w].len() / cols.len() >= MAX_ROWS {
            return Err(format!("window {name} is full: {MAX_ROWS} rows").into());
        }
        ws[w].extend_from_slice(&row[..cols.len()]);
        Ok(())
    })
}

/// Column `col` of every row of window `name` (of those whose column `by` is at most its limit),
/// sorted; a window with no such row is refused.
fn sorted(name: &str, col: &str, by: Option<(&str, f64)>) -> Result<Vec<f64>, Fail> {
    let (w, cols) = window(name)?;
    let c = column(name, cols, col)?;
    let by = match by {
        Some((b, limit)) => Some((column(name, cols, b)?, limit)),
        None => None,
    };
    let mut xs: Vec<f64> = WINDOWS.with(|ws| {
        ws.borrow()[w]
            .chunks(cols.len())
            .filter(|r| by.map_or(true, |(b, limit)| r[b] <= limit))
            .map(|r| r[c])
            .collect()
    });
    if xs.is_empty() {
        return Err(format!("window {name} holds no row to take a quantile of").into());
    }
    let n = xs.len() as u64;
    charge(n * u64::from(64 - n.leading_zeros()) + n)?;
    xs.sort_by(f64::total_cmp);
    Ok(xs)
}

/// The `q` quantile of sorted values: the value at (n - 1) q, rounded half up, as the TypeScript
/// analysers take it (src/analysis/geometry.ts quantile).
fn pick(xs: &[f64], q: &Dynamic) -> Result<f64, Fail> {
    let q = number(q)?;
    if !(0.0..=1.0).contains(&q) {
        return Err(format!("the quantile {q} is not between 0 and 1").into());
    }
    Ok(xs[((xs.len() - 1) as f64 * q).round() as usize])
}

/// `first(window, column)`: the oldest row's value.
fn first(name: &str, col: &str) -> Result<f64, Fail> {
    let (w, cols) = window(name)?;
    let c = column(name, cols, col)?;
    WINDOWS.with(|ws| {
        ws.borrow()[w]
            .get(c)
            .copied()
            .ok_or_else(|| format!("window {name} holds no row").into())
    })
}

/// `rows(window)`: how many rows it holds.
fn rows(name: &str) -> Result<INT, Fail> {
    let (w, cols) = window(name)?;
    Ok(WINDOWS.with(|ws| (ws.borrow()[w].len() / cols.len()) as INT))
}

/// `forget(window)`: drops every row.
fn forget(name: &str) -> Result<(), Fail> {
    let (w, _) = window(name)?;
    WINDOWS.with(|ws| ws.borrow_mut()[w].clear());
    Ok(())
}

/// `forget_before(window, t)`: drops the oldest rows while their time (first column) is before
/// `t`.
fn forget_before(name: &str, t: &Dynamic) -> Result<(), Fail> {
    let (w, cols) = window(name)?;
    let t = number(t)?;
    WINDOWS.with(|ws| {
        let mut ws = ws.borrow_mut();
        let old = ws[w].chunks(cols.len()).take_while(|r| r[0] < t).count();
        ws[w].drain(..old * cols.len());
        charge(old as u64 + 1)
    })
}

/// `keep(window, column, value, ...)` for every number of columns: one body for all of them, so
/// the kernel carries one copy of it rather than one per number of columns (the `TypeId` list
/// alone tells the engine how many arguments a call has).
fn keep_any(_: NativeCallContext, args: &mut [&mut Dynamic]) -> Result<(), Fail> {
    let name = args[0].take().cast::<ImmutableString>();
    let pairs: Vec<(ImmutableString, Dynamic)> = args[1..]
        .chunks_mut(2)
        .map(|p| (p[0].take().cast::<ImmutableString>(), p[1].take()))
        .collect();
    keep(&name, &pairs)
}

/// The index of `name` in one of the current definition's lists, or a script error.
fn named(list: fn(&Definition) -> &'static [&'static str], kind: &str, name: &str)
    -> Result<usize, Box<EvalAltResult>> {
    let def = FRAME.with(|f| f.borrow().def);
    let d = &DEFINITIONS[def];
    list(d)
        .iter()
        .position(|n| *n == name)
        .ok_or_else(|| format!("{}: {kind} {name} is not declared", d.id).into())
}

/// `count_rep(depth, duration)`: a repetition, with what the script measured of it.
fn rep(depth: f64, duration: f64) {
    FRAME.with(|f| f.borrow_mut().events.push((EVENT_REP, depth, duration)));
}

/// `show(gauge, value)`: the value of a gauge the interface declares, for this frame.
fn show(name: ImmutableString, value: f64) -> Result<(), Box<EvalAltResult>> {
    let i = named(|d| d.gauges, "gauge", &name)?;
    FRAME.with(|f| f.borrow_mut().gauges[i] = value);
    Ok(())
}

/// The standard uncertainty of an instant known only to lie within one frame interval `dt`:
/// a rectangular distribution of width `dt`, u = dt/sqrt(12) (GUM, JCGM 100:2008, 4.3.7). A
/// frame's pose is an exposure of unknown phase within its interval, so no timing a script
/// derives from frames claims less than this: it is the floor of both sigmas.
pub fn frame_sigma(dt: f64) -> f64 {
    dt / 12f64.sqrt()
}

/// `cross_time(prev, cur, thr, dt)`: how long before the current frame, in the unit of `dt`, a
/// signal that read `prev` one frame interval `dt` ago and `cur` now crossed `thr`, by linear
/// interpolation between the two samples: (cur - thr) / (cur - prev) * dt, from 0 (it crossed
/// on this frame) to `dt` (on the previous one). Whichever way the signal crosses. A script
/// back-dates an event to `t - cross_time(...)` rather than to the frame that saw it, which
/// removes the frame's systematic lag of dt/2 on average.
///
/// Defined everywhere: when the samples do not bracket `thr`, are equal, or are not finite, it
/// is 0, the frame's own time, which is what a script without it reports.
pub fn cross_time(prev: f64, cur: f64, thr: f64, dt: f64) -> f64 {
    let (lo, hi) = if prev <= cur { (prev, cur) } else { (cur, prev) };
    let span = cur - prev;
    if !(lo <= thr && thr <= hi) || span == 0.0 || !span.is_finite() || !dt.is_finite() {
        return 0.0;
    }
    (cur - thr) / span * dt
}

/// `cross_sigma(prev, cur, prev2, thr, dt)`: the standard uncertainty of `cross_time`, with
/// `prev2` the sample one interval before `prev`. Linear interpolation of a signal whose second
/// difference over the interval is d2 = cur - 2 prev + prev2 misses its value at the fraction f
/// = (thr - prev) / (cur - prev) by f (1 - f) |d2| / 2 (the remainder of linear interpolation,
/// e.g. Burden and Faires, Numerical Analysis, 3.1), which the slope (cur - prev) / dt turns
/// into time: f (1 - f) |d2| / (2 |cur - prev|) dt. The result is never below `frame_sigma(dt)`
/// and never above `dt`: the samples bracket the crossing, so it lies within the interval.
///
/// Defined everywhere: without a crossing, or on samples that are not finite, it is the floor.
pub fn cross_sigma(prev: f64, cur: f64, prev2: f64, thr: f64, dt: f64) -> f64 {
    let floor = frame_sigma(dt);
    let span = cur - prev;
    let f = (thr - prev) / span;
    if !(0.0..=1.0).contains(&f) {
        return floor;
    }
    let curvature = f * (1.0 - f) * (cur - 2.0 * prev + prev2).abs() / (2.0 * span.abs()) * dt;
    bounded(curvature, floor, dt)
}

/// A timing error between the floor and one interval; one that is not a number is the floor.
fn bounded(error: f64, floor: f64, dt: f64) -> f64 {
    if error.is_finite() { error.min(dt).max(floor) } else { floor }
}

/// `peak3(a, b, c)`: where, in frame intervals from `b` and positive towards `c`, the extreme of
/// three consecutive samples lies, by the vertex of the parabola through them:
/// (a - c) / (2 (a - 2 b + c)) (quadratic peak interpolation; Smith, Spectral Audio Signal
/// Processing, "Quadratic Interpolation of Spectral Peaks"). A script calls it when `b` is the
/// extreme of the three, and the vertex then lies within half an interval of it; the result is
/// held to [-0.5, 0.5]. Defined everywhere: on three samples on a line (no curvature) or not
/// finite it is 0, the time of `b` itself.
pub fn peak3(a: f64, b: f64, c: f64) -> f64 {
    let bend = a - 2.0 * b + c;
    let offset = (a - c) / (2.0 * bend);
    if bend == 0.0 || !offset.is_finite() {
        return 0.0;
    }
    offset.clamp(-0.5, 0.5)
}

/// `peak3_sigma(a, b, c, before, dt)`: the standard uncertainty of `peak3(a, b, c) * dt`, with
/// `before` the sample one interval before `a`. A parabola cannot see the cubic part of the
/// peak, which the third difference d3 = c - 3 b + 3 a - before measures (d3 = 6 p3 for x(t) =
/// p0 + p1 t + p2 t^2 + p3 t^3 on unit steps). The parabola through a, b, c of that cubic has
/// p1 + p3 for its slope and p2 for its bend, so its vertex misses the true one t* (where p1 + 2
/// p2 t* + 3 p3 t*^2 = 0) by exactly p3 (1 - 3 t*^2) / (2 p2); with |t*| unknown that is at
/// most |p3| / |2 p2| = |d3| / (6 |a - 2 b + c|), times `dt`. Never below `frame_sigma(dt)` nor
/// above `dt`; on samples without curvature, or not finite, it is the floor.
pub fn peak3_sigma(a: f64, b: f64, c: f64, before: f64, dt: f64) -> f64 {
    let cubic = (c - 3.0 * b + 3.0 * a - before).abs() / (6.0 * (a - 2.0 * b + c).abs()) * dt;
    bounded(cubic, frame_sigma(dt), dt)
}

/// The four timing functions with one body: each argument may be a whole number or not, and
/// the name the script called says which one it is (registered once per name, every argument
/// `Dynamic`, so the kernel carries no copy per combination of argument types).
fn timing(ctx: NativeCallContext, args: &mut [&mut Dynamic]) -> Result<f64, Fail> {
    let mut x = [0.0; 5];
    for (slot, arg) in x.iter_mut().zip(args.iter()) {
        *slot = number(arg)?;
    }
    Ok(match ctx.fn_name() {
        "cross_time" => cross_time(x[0], x[1], x[2], x[3]),
        "cross_sigma" => cross_sigma(x[0], x[1], x[2], x[3], x[4]),
        "peak3" => peak3(x[0], x[1], x[2]),
        _ => peak3_sigma(x[0], x[1], x[2], x[3], x[4]),
    })
}

/// The timing functions by name and number of arguments.
const TIMING: [(&str, usize); 4] =
    [("cross_time", 4), ("cross_sigma", 5), ("peak3", 3), ("peak3_sigma", 5)];

/// Arithmetic as the TypeScript analysers did it, so that a script says on every frame what its
/// analyser said: without its `unchecked` feature (which would also drop the operation budget)
/// Rhai compares floats within a relative epsilon, so `2500.0000000000005 > 2500` reads false,
/// and it divides one whole number by another as whole numbers. Operators registered here are
/// exact IEEE comparisons and a real division; turning the fast operators off lets them win.
fn numbers_as_typescript(e: &mut Engine) {
    e.set_fast_operators(false);
    macro_rules! exact {
        ($($op:tt)*) => {$(
            e.register_fn(stringify!($op), |x: f64, y: f64| x $op y);
            e.register_fn(stringify!($op), |x: f64, y: INT| x $op f64::from(y));
            e.register_fn(stringify!($op), |x: INT, y: f64| f64::from(x) $op y);
        )*};
    }
    exact!(== != > >= < <=);
    e.register_fn("/", |x: INT, y: INT| f64::from(x) / f64::from(y));
    // Without the fast operators `!` is a function too, and the raw engine registers none.
    e.register_fn("!", |x: bool| !x);
}

/// A raw engine with the sandbox's limits and the five host functions.
pub fn engine() -> Engine {
    let mut e = Engine::new_raw();
    e.set_max_operations(MAX_OPERATIONS);
    e.set_max_variables(64);
    e.set_max_string_size(64);
    e.set_strict_variables(true);
    numbers_as_typescript(&mut e);
    // A whole number is a number: `x = 0` holds an INT, and a script may pass it wherever a
    // number goes (Rhai does not convert the arguments of a host function by itself).
    e.register_fn("count_rep", rep);
    e.register_fn("count_rep", |depth: INT, duration: f64| rep(f64::from(depth), duration));
    e.register_fn("count_rep", |depth: f64, duration: INT| rep(depth, f64::from(duration)));
    e.register_fn("count_rep", |depth: INT, duration: INT| {
        rep(f64::from(depth), f64::from(duration));
    });
    e.register_fn("count_partial", || {
        FRAME.with(|f| f.borrow_mut().events.push((EVENT_PARTIAL, 0.0, 0.0)));
    });
    e.register_fn("name_fault", |name: ImmutableString| -> Result<(), Box<EvalAltResult>> {
        let i = named(|d| d.faults, "fault", &name)?;
        FRAME.with(|f| f.borrow_mut().events.push((EVENT_FAULT, i as f64, 0.0)));
        Ok(())
    });
    e.register_fn("show", show);
    e.register_fn("show", |name: ImmutableString, value: INT| show(name, f64::from(value)));
    // `floor(x)`: whole seconds of a time, as Math.floor gives them (I046).
    e.register_fn("floor", f64::floor);
    e.register_fn("floor", |x: INT| f64::from(x));
    e.register_fn("show_phase", |name: ImmutableString| -> Result<(), Box<EvalAltResult>> {
        let i = named(|d| d.phases, "phase", &name)?;
        FRAME.with(|f| f.borrow_mut().phase = i as f64);
        Ok(())
    });
    e.on_progress(|ops| {
        OPS.with(|o| o.set(ops));
        None
    });
    for columns in 1..=MAX_COLUMNS {
        let mut types = vec![TypeId::of::<ImmutableString>()];
        for _ in 0..columns {
            types.extend([TypeId::of::<ImmutableString>(), TypeId::of::<Dynamic>()]);
        }
        e.register_raw_fn("keep", types, keep_any);
    }
    e.register_fn("rows", |w: ImmutableString| rows(&w));
    e.register_fn("first", |w: ImmutableString, col: ImmutableString| first(&w, &col));
    e.register_fn(
        "quantile",
        |w: ImmutableString, col: ImmutableString, q: Dynamic| -> Result<f64, Fail> {
            pick(&sorted(&w, &col, None)?, &q)
        },
    );
    e.register_fn(
        "quantile_where",
        |w: ImmutableString, col: ImmutableString, by: ImmutableString, limit: Dynamic,
         q: Dynamic|
         -> Result<f64, Fail> { pick(&sorted(&w, &col, Some((&by, number(&limit)?)))?, &q) },
    );
    e.register_fn("forget", |w: ImmutableString| forget(&w));
    e.register_fn("forget_before", |w: ImmutableString, t: Dynamic| forget_before(&w, &t));
    for (name, arity) in TIMING {
        e.register_raw_fn(name, vec![TypeId::of::<Dynamic>(); arity], timing);
    }
    e
}

/// A definition's scope as the script first sees it: its thresholds as the files give them, or
/// as `tuned`, one value per threshold in the interface's order.
pub fn fresh_scope(d: &Definition, tuned: Option<&[f64]>) -> Scope<'static> {
    let mut s = Scope::new();
    for (i, (name, value)) in d.constants.iter().enumerate() {
        s.push_constant(*name, tuned.map_or(*value, |t| t[i]));
    }
    for name in d.signals {
        s.push(*name, 0.0_f64);
    }
    s.push("t", 0.0_f64);
    for (name, value) in d.state {
        match value {
            Value::Number(v) => s.push(*name, *v),
            Value::Flag(v) => s.push(*name, *v),
            Value::Text(v) => s.push(*name, ImmutableString::from(*v)),
        };
    }
    s
}

struct Instance {
    def: usize,
    scope: Scope<'static>,
    /// One row-major table per window of the definition.
    windows: Vec<Vec<f64>>,
}

/// Every script compiled, and the instances the analysers opened.
pub struct Host {
    engine: Engine,
    asts: Vec<AST>,
    instances: Vec<Option<Instance>>,
    /// The last error a script raised, for the analyser to report.
    pub error: String,
}

impl Host {
    /// Compiles every definition; on failure, the index of the first that does not compile and
    /// the parser's message.
    pub fn new() -> Result<Self, (usize, String)> {
        let engine = engine();
        let mut asts = Vec::with_capacity(DEFINITIONS.len());
        for (i, d) in DEFINITIONS.iter().enumerate() {
            let ast = engine
                .compile_with_scope(&fresh_scope(d, None), d.source)
                .map_err(|e| (i, format!("{}: {e}", d.id)))?;
            asts.push(ast);
        }
        Ok(Self { engine, asts, instances: Vec::new(), error: String::new() })
    }

    /// A host with nothing compiled, for a kernel whose scripts failed: it refuses every open.
    pub fn empty() -> Self {
        Self { engine: engine(), asts: Vec::new(), instances: Vec::new(), error: String::new() }
    }

    /// Opens an instance of definition `def` with the files' thresholds, or with `tuned`, one
    /// value per threshold (the compiled script is shared: constants are not folded into it).
    /// Its handle, or None for no such definition or a wrong number of thresholds.
    pub fn open(&mut self, def: usize, tuned: Option<&[f64]>) -> Option<usize> {
        if def >= self.asts.len() {
            return None;
        }
        let d = &DEFINITIONS[def];
        if tuned.is_some_and(|t| t.len() != d.constants.len()) {
            return None;
        }
        let windows = vec![Vec::new(); d.windows.len()];
        let inst = Instance { def, scope: fresh_scope(d, tuned), windows };
        if let Some(h) = self.instances.iter().position(Option::is_none) {
            self.instances[h] = Some(inst);
            Some(h)
        } else {
            self.instances.push(Some(inst));
            Some(self.instances.len() - 1)
        }
    }

    /// Frees an instance; its handle may be handed out again.
    pub fn close(&mut self, handle: usize) {
        if let Some(slot) = self.instances.get_mut(handle) {
            *slot = None;
        }
    }

    /// One frame of an instance at `t` over `input` (its signals in order); writes `out`.
    pub fn step(&mut self, handle: usize, t: f64, input: &[f64], out: &mut [f64])
        -> Result<(), StepError> {
        let inst =
            self.instances.get_mut(handle).and_then(Option::as_mut).ok_or(StepError::Handle)?;
        let d = &DEFINITIONS[inst.def];
        if input.len() < d.signals.len() {
            return Err(StepError::Input);
        }
        for (name, value) in d.signals.iter().zip(input) {
            inst.scope.set_value(*name, *value);
        }
        inst.scope.set_value("t", t);
        FRAME.with(|f| f.borrow_mut().begin(inst.def));
        OPS.with(|o| o.set(0));
        SPENT.with(|s| s.set(0));
        WINDOWS.with(|ws| *ws.borrow_mut() = std::mem::take(&mut inst.windows));
        let run = self.engine.run_ast_with_scope(&mut inst.scope, &self.asts[inst.def]);
        inst.windows = WINDOWS.with(|ws| std::mem::take(&mut *ws.borrow_mut()));
        if let Err(e) = run {
            self.error = format!("{}: {e}", d.id);
            return Err(match *e {
                EvalAltResult::ErrorTooManyOperations(..) => StepError::Budget,
                _ => StepError::Runtime,
            });
        }
        FRAME.with(|f| {
            let f = f.borrow();
            let gauges = d.gauges.len();
            let events = O_GAUGES + gauges + 1;
            if out.len() < events + 3 * f.events.len() {
                return Err(StepError::Overflow);
            }
            out[O_PHASE] = f.phase;
            out[O_GAUGES..O_GAUGES + gauges].copy_from_slice(&f.gauges[..gauges]);
            out[events - 1] = f.events.len() as f64;
            for (i, (kind, a, b)) in f.events.iter().enumerate() {
                out[events + 3 * i] = *kind;
                out[events + 3 * i + 1] = *a;
                out[events + 3 * i + 2] = *b;
            }
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The index of a definition by its id: content/exercises is read in file-name order.
    fn index(id: &str) -> usize {
        DEFINITIONS.iter().position(|d| d.id == id).unwrap()
    }

    fn pushups() -> usize {
        index("pushups")
    }

    /// Signals of content/exercises/pushups.json: present, tilt, armVisibility, elbow, forearm,
    /// line, lineSign; a body lying in a plank on its hands with the arm well seen.
    fn plank(elbow: f64, line: f64, sign: f64) -> [f64; 7] {
        [1.0, 80.0, 0.9, elbow, 0.0, line, sign]
    }

    /// Runs frames 100 ms apart through a fresh push-up instance; every frame's output.
    fn run(host: &mut Host, frames: &[[f64; 7]]) -> Vec<[f64; OUT_CAP]> {
        run_tuned(host, frames, None)
    }

    fn run_tuned(host: &mut Host, frames: &[[f64; 7]], tuned: Option<&[f64]>)
        -> Vec<[f64; OUT_CAP]> {
        let h = host.open(pushups(), tuned).unwrap();
        let outs = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let mut out = [0.0; OUT_CAP];
                host.step(h, i as f64 * 100.0, f, &mut out).unwrap();
                out
            })
            .collect();
        host.close(h);
        outs
    }

    /// The events of one output of a script with `gauges` gauges: (kind, a, b) each.
    fn events_of(out: &[f64; OUT_CAP], gauges: usize) -> Vec<(f64, f64, f64)> {
        let at = O_GAUGES + gauges + 1;
        (0..out[at - 1] as usize)
            .map(|i| (out[at + 3 * i], out[at + 3 * i + 1], out[at + 3 * i + 2]))
            .collect()
    }

    /// The events of one push-up output (two gauges).
    fn events(out: &[f64; OUT_CAP]) -> Vec<(f64, f64, f64)> {
        events_of(out, 2)
    }

    /// The events of one squat output (one gauge).
    fn squat_events(out: &[f64; OUT_CAP]) -> Vec<(f64, f64, f64)> {
        events_of(out, 1)
    }

    const DESCENT: [f64; 8] = [160.0, 160.0, 90.0, 90.0, 90.0, 160.0, 170.0, 170.0];

    #[test]
    fn every_script_compiles_in_file_name_order() {
        assert!(Host::new().is_ok());
        let ids: Vec<_> = DEFINITIONS.iter().map(|d| d.id).collect();
        let mut sorted = ids.clone();
        sorted.sort_unstable();
        assert_eq!(ids, sorted);
        assert!(ids.contains(&"pushups"));
    }

    fn squats() -> usize {
        index("squats")
    }

    /// Signals of content/exercises/squats.json: present, tilt, knee, kneeSeen, otherKnee,
    /// otherSeen, hipY, torso, stride; upright, both knees alike and well seen, the feet level.
    fn stance(knee: f64, hip_y: f64) -> [f64; 9] {
        [1.0, 5.0, knee, 0.9, knee, 0.9, hip_y, 0.3, 0.0]
    }

    /// Runs frames 100 ms apart through a fresh squat instance; every frame's output.
    fn run_squats(host: &mut Host, frames: &[[f64; 9]]) -> Vec<[f64; OUT_CAP]> {
        let h = host.open(squats(), None).unwrap();
        let outs = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let mut out = [0.0; OUT_CAP];
                host.step(h, i as f64 * 100.0, f, &mut out).unwrap();
                out
            })
            .collect();
        host.close(h);
        outs
    }

    #[test]
    fn a_full_squat_counts_once_and_the_same_bend_in_a_stride_is_a_lunge() {
        assert_eq!(DEFINITIONS[squats()].id, "squats");
        let mut host = Host::new().unwrap();
        // Standing, down for four frames with the hips lower, up again; smoothed by half a step.
        let knees = [170.0, 90.0, 90.0, 90.0, 170.0, 170.0, 170.0];
        let frames: Vec<_> = knees
            .iter()
            .enumerate()
            .map(|(i, k)| stance(*k, if (1..=4).contains(&i) { 0.6 } else { 0.5 }))
            .collect();
        let outs = run_squats(&mut host, &frames);
        let all: Vec<_> = outs.iter().flat_map(squat_events).collect();
        assert_eq!(all, vec![(EVENT_REP, 100.0, 600.0)]);
        assert_eq!(outs[3][O_PHASE], 2.0, "down");
        assert_eq!(outs[6][O_PHASE], 1.0, "up");
        assert_eq!(outs[0][O_GAUGES], 170.0, "the knee is shown");
        let stride: Vec<_> = frames
            .iter()
            .map(|f| {
                let mut g = *f;
                g[8] = 1.0;
                g
            })
            .collect();
        assert!(run_squats(&mut host, &stride).iter().flat_map(squat_events).next().is_none());
    }


    fn arm_circles() -> usize {
        index("armCircles")
    }

    /// Signals of content/exercises/armCircles.json for two arms circling alike in the sagittal
    /// plane at angle `theta`, straight or bent at the elbow, out of reach in the frontal plane.
    fn arms(theta: f64, elbow: f64) -> [f64; 14] {
        let arm = [0.9, theta, 1.0, 0.0, 0.1, elbow];
        let mut s = [0.0; 14];
        s[0] = 1.0;
        s[1] = 5.0;
        s[2..8].copy_from_slice(&arm);
        s[8..14].copy_from_slice(&arm);
        s
    }

    /// The events of a fresh arm-circle instance turned `step` radians a frame, 40 ms apart.
    fn circled(host: &mut Host, step: f64, elbow: f64, frames: usize) -> Vec<(f64, f64, f64)> {
        let h = host.open(arm_circles(), None).unwrap();
        let pi = std::f64::consts::PI;
        let mut all = Vec::new();
        for i in 0..frames {
            let theta = (i as f64 * step + pi).rem_euclid(2.0 * pi) - pi;
            let mut out = [0.0; OUT_CAP];
            host.step(h, i as f64 * 40.0, &arms(theta, elbow), &mut out)
                .unwrap_or_else(|e| panic!("{e:?}: {}", host.error));
            all.extend(events_of(&out, 1));
        }
        host.close(h);
        all
    }

    #[test]
    fn a_full_turn_of_the_arms_is_one_circle_with_its_direction_and_its_form() {
        assert_eq!(DEFINITIONS[arm_circles()].id, "armCircles");
        let mut host = Host::new().unwrap();
        let turn = 2.0 * std::f64::consts::PI;
        // Half a radian a frame: the thirteenth turn completes the circle, 520 ms in.
        let forward = circled(&mut host, 0.5, 170.0, 20);
        assert_eq!(forward, vec![(EVENT_REP, turn, 520.0)]);
        let backward = circled(&mut host, -0.5, 170.0, 20);
        assert_eq!(backward, vec![(EVENT_REP, -turn, 520.0)]);
        // Bent arms: the circle is counted and named for it.
        let bent = circled(&mut host, 0.5, 120.0, 20);
        assert_eq!(bent, vec![(EVENT_REP, turn, 520.0), (EVENT_FAULT, 0.0, 0.0)]);
        // Arms that hardly move rest: no circle however long.
        assert!(circled(&mut host, 0.01, 170.0, 400).is_empty());
    }

    fn jumping_jacks() -> usize {
        index("jumpingJacks")
    }

    /// Signals of content/exercises/jumpingJacks.json: present, tilt, leftArm, leftSeen,
    /// rightArm, rightSeen, legsSeen, hips, across; upright, both arms raised `arms` degrees from
    /// hanging and the ankles `feet` hip widths apart, every joint well seen.
    fn jack(arms: f64, feet: f64) -> [f64; 9] {
        [1.0, 5.0, arms, 0.9, arms, 0.9, 0.9, 0.25, feet * 0.25]
    }

    /// The events of a fresh jumping-jack instance, frames 100 ms apart; and every output.
    fn jacked(host: &mut Host, frames: &[[f64; 9]]) -> (Vec<(f64, f64, f64)>, Vec<[f64; OUT_CAP]>) {
        let h = host.open(jumping_jacks(), None).unwrap();
        let outs: Vec<_> = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let mut out = [0.0; OUT_CAP];
                host.step(h, i as f64 * 100.0, f, &mut out).unwrap();
                out
            })
            .collect();
        host.close(h);
        (outs.iter().flat_map(|o| events_of(o, 2)).collect(), outs)
    }

    #[test]
    fn a_full_jack_counts_once_and_an_incomplete_one_names_what_was_missing() {
        assert_eq!(DEFINITIONS[jumping_jacks()].id, "jumpingJacks");
        let mut host = Host::new().unwrap();
        // Closed, open (arms over the head, feet wide), closed: one jack, 200 ms, arms at 170.
        let (all, outs) = jacked(&mut host, &[jack(30.0, 1.0), jack(170.0, 2.5), jack(30.0, 1.0)]);
        assert_eq!(all, vec![(EVENT_REP, 170.0, 200.0)]);
        assert_eq!(outs[1][O_PHASE], 2.0, "out");
        assert_eq!(outs[2][O_PHASE], 1.0, "in");
        assert_eq!(outs[1][O_GAUGES], 170.0, "the arms are shown");
        assert_eq!(outs[1][O_GAUGES + 1], 2.5, "the feet are shown");
        // Arms past half way, never up: incomplete, and the arms are named.
        let (low, _) = jacked(&mut host, &[jack(30.0, 1.0), jack(120.0, 2.5), jack(30.0, 1.0)]);
        assert_eq!(low, vec![(EVENT_PARTIAL, 0.0, 0.0), (EVENT_FAULT, 0.0, 0.0)]);
        // Feet apart, not wide enough: incomplete, and the feet are named.
        let (narrow, _) = jacked(&mut host, &[jack(30.0, 1.0), jack(170.0, 1.75), jack(30.0, 1.0)]);
        assert_eq!(narrow, vec![(EVENT_PARTIAL, 0.0, 0.0), (EVENT_FAULT, 1.0, 0.0)]);
        // Arms raised with the feet together is a stretch, and lying down is a plank: nothing.
        let (stretch, _) = jacked(&mut host, &[jack(30.0, 1.0), jack(170.0, 1.0), jack(30.0, 1.0)]);
        assert!(stretch.is_empty());
        let mut lying = [jack(30.0, 1.0), jack(170.0, 2.5), jack(30.0, 1.0)];
        for f in &mut lying {
            f[1] = 80.0;
        }
        let (plank, outs) = jacked(&mut host, &lying);
        assert!(plank.is_empty());
        assert!(outs[1][O_GAUGES].is_nan(), "nothing is shown of a body lying down");
    }

    /// Signals of content/exercises/lunges.json: present, tilt, leftKnee, leftSeen, rightKnee,
    /// rightSeen, frontLeft, drop, height, facing, split, ahead, valgus, lean; upright, both legs
    /// well seen and bent `knee` degrees, the left leg in front of a split stance with the hips
    /// and the rear knee low, facing the camera, the front knee `ahead` of its ankle.
    fn lunge(knee: f64, ahead: f64, lean: f64) -> [f64; 14] {
        [1.0, 5.0, knee, 0.9, knee, 0.9, 1.0, 0.2, 0.5, 1.0, 1.0, ahead, 0.0, lean]
    }

    /// Every event of a fresh lunge instance, frames 100 ms apart, and every output.
    fn lunged(
        host: &mut Host,
        frames: &[[f64; 14]],
    ) -> (Vec<(f64, f64, f64)>, Vec<[f64; OUT_CAP]>) {
        let h = host.open(index("lunges"), None).unwrap();
        let outs: Vec<_> = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let mut out = [0.0; OUT_CAP];
                host.step(h, i as f64 * 100.0, f, &mut out)
                    .unwrap_or_else(|e| panic!("{e:?}: {}", host.error));
                out
            })
            .collect();
        host.close(h);
        (outs.iter().flat_map(|o| events_of(o, 3)).collect(), outs)
    }

    #[test]
    fn a_lunge_counts_for_its_front_leg_and_its_bottom_is_judged() {
        let mut host = Host::new().unwrap();
        let deep = |ahead: f64, lean: f64| {
            [170.0, 90.0, 90.0, 90.0, 170.0, 170.0].map(|k| lunge(k, ahead, lean))
        };
        // Standing, down for three frames (smoothed by the time that passed), up again.
        let (all, outs) = lunged(&mut host, &deep(0.1, 5.0));
        assert_eq!(all.len(), 1, "{all:?}");
        let (kind, depth, duration) = all[0];
        assert_eq!((kind, duration), (EVENT_REP, 400.0));
        assert!((depth - 90.15625).abs() < 1e-9, "{depth}");
        assert_eq!(outs[2][O_PHASE], 2.0, "down");
        assert_eq!(outs[2][O_GAUGES + 2], 1.0, "the left leg is in front");
        assert!(outs[4][O_GAUGES + 2].is_nan(), "standing, no leg is in front");
        assert_eq!(outs[4][O_PHASE], 1.0, "up");
        // The knee far ahead of the ankle and the torso leaning, all through the bottom.
        let (bad, _) = lunged(&mut host, &deep(0.5, 30.0));
        let faults: Vec<_> = bad.iter().filter(|e| e.0 == EVENT_FAULT).map(|e| e.1).collect();
        assert_eq!(faults, vec![1.0, 3.0], "kneeForward, torsoLean");
        // Down to 120 degrees only: a shallow lunge, not counted.
        let shallow = [170.0, 120.0, 120.0, 120.0, 170.0, 170.0].map(|k| lunge(k, 0.1, 5.0));
        let (part, _) = lunged(&mut host, &shallow);
        assert_eq!(part, vec![(EVENT_PARTIAL, 0.0, 0.0), (EVENT_FAULT, 0.0, 0.0)]);
    }

    #[test]
    fn a_full_push_up_counts_once_with_its_depth_and_duration() {
        let mut host = Host::new().unwrap();
        let frames: Vec<_> = DESCENT.iter().map(|e| plank(*e, 175.0, 1.0)).collect();
        let outs = run(&mut host, &frames);
        let all: Vec<_> = outs.iter().flat_map(events).collect();
        assert_eq!(all.len(), 1, "{all:?}");
        let (kind, depth, duration) = all[0];
        assert_eq!(kind, EVENT_REP);
        assert_eq!(depth, 98.75);
        assert_eq!(duration, 600.0);
        assert_eq!(outs[4][O_PHASE], 2.0, "down");
        assert_eq!(outs[7][O_PHASE], 1.0, "up");
        assert_eq!(outs[0][O_GAUGES], 160.0, "the elbow is shown");
        assert_eq!(outs[0][O_GAUGES + 1], 175.0, "the body line is shown");
    }

    #[test]
    fn sagging_and_piked_hips_are_named() {
        let mut host = Host::new().unwrap();
        for (sign, fault) in [(1.0, 1.0), (-1.0, 2.0)] {
            let frames: Vec<_> = DESCENT.iter().map(|e| plank(*e, 150.0, sign)).collect();
            let all: Vec<_> = run(&mut host, &frames).iter().flat_map(events).collect();
            assert_eq!(all, vec![(EVENT_REP, 98.75, 600.0), (EVENT_FAULT, fault, 0.0)]);
        }
    }

    #[test]
    fn a_shallow_push_up_is_a_partial_and_says_so() {
        let mut host = Host::new().unwrap();
        let shallow = [160.0, 160.0, 120.0, 120.0, 120.0, 160.0, 170.0];
        let frames: Vec<_> = shallow.iter().map(|e| plank(*e, 175.0, 1.0)).collect();
        let all: Vec<_> = run(&mut host, &frames).iter().flat_map(events).collect();
        assert_eq!(all, vec![(EVENT_PARTIAL, 0.0, 0.0), (EVENT_FAULT, 0.0, 0.0)]);
    }

    #[test]
    fn standing_up_forgets_the_rep_and_shows_nothing() {
        let mut host = Host::new().unwrap();
        let mut frames: Vec<_> = DESCENT[..5].iter().map(|e| plank(*e, 175.0, 1.0)).collect();
        let mut up = plank(170.0, 175.0, 1.0);
        up[1] = 10.0;
        frames.push(up);
        frames.push(plank(170.0, 175.0, 1.0));
        let outs = run(&mut host, &frames);
        assert!(outs.iter().all(|o| events(o).is_empty()));
        assert_eq!(outs[5][O_PHASE], 0.0, "unknown");
        assert!(outs[5][O_GAUGES].is_nan() && outs[5][O_GAUGES + 1].is_nan());
        assert_eq!(outs[6][O_PHASE], 1.0, "starts again from the locked-out arms");
    }

    #[test]
    fn a_forearm_held_on_the_floor_is_no_push_up_and_a_short_touch_is() {
        let mut host = Host::new().unwrap();
        // Frames are 100 ms apart: FOREARM_HOLD is reached on the sixth of them.
        for (held, reps) in [(5, 1), (6, 0)] {
            let mut frames = vec![plank(160.0, 175.0, 1.0)];
            let mut down = plank(80.0, 175.0, 1.0);
            down[4] = 1.0;
            frames.extend(&[down; 6][..held]);
            frames.extend([plank(170.0, 175.0, 1.0); 4]);
            let outs = run(&mut host, &frames);
            let counted = outs.iter().flat_map(events).filter(|e| e.0 == EVENT_REP).count();
            assert_eq!(counted, reps, "{held} frames on the forearm");
            assert_eq!(outs[held][O_GAUGES].is_nan(), reps == 0, "nothing is shown while held");
        }
    }

    #[test]
    fn a_body_line_not_seen_is_not_shown() {
        let mut host = Host::new().unwrap();
        let outs = run(&mut host, &[plank(160.0, f64::NAN, 0.0)]);
        assert_eq!(outs[0][O_GAUGES], 160.0);
        assert!(outs[0][O_GAUGES + 1].is_nan());
    }

    #[test]
    fn instances_keep_their_own_state_and_handles_are_reused() {
        let mut host = Host::new().unwrap();
        let a = host.open(pushups(), None).unwrap();
        let b = host.open(pushups(), None).unwrap();
        assert_ne!(a, b);
        let mut out = [0.0; OUT_CAP];
        host.step(a, 0.0, &plank(160.0, 175.0, 1.0), &mut out).unwrap();
        assert_eq!(out[O_PHASE], 1.0);
        host.step(b, 0.0, &plank(120.0, 175.0, 1.0), &mut out).unwrap();
        assert_eq!(out[O_PHASE], 0.0);
        host.step(a, 100.0, &plank(120.0, 175.0, 1.0), &mut out).unwrap();
        assert_eq!(out[O_PHASE], 1.0, "a still remembers its locked-out arms");
        host.close(a);
        assert_eq!(host.open(pushups(), None), Some(a));
        assert_eq!(host.open(99, None), None);
        assert_eq!(Host::empty().open(pushups(), None), None, "nothing compiled, nothing opens");
    }

    #[test]
    fn thresholds_are_parameters_of_an_instance() {
        let mut host = Host::new().unwrap();
        let frames: Vec<_> = DESCENT.iter().map(|e| plank(*e, 175.0, 1.0)).collect();
        let mut tuned: Vec<f64> = DEFINITIONS[pushups()].constants.iter().map(|c| c.1).collect();
        let down = DEFINITIONS[pushups()].constants.iter().position(|c| c.0 == "PUSHUP_DOWN");
        tuned[down.unwrap()] = 80.0;
        let deeper: Vec<_> =
            run_tuned(&mut host, &frames, Some(&tuned)).iter().flat_map(events).collect();
        assert_eq!(deeper, vec![(EVENT_PARTIAL, 0.0, 0.0), (EVENT_FAULT, 0.0, 0.0)]);
        let files: Vec<_> = run(&mut host, &frames).iter().flat_map(events).collect();
        assert_eq!(files[0].0, EVENT_REP, "another instance keeps the files' thresholds");
        assert_eq!(host.open(pushups(), Some(&[1.0])), None, "one value per threshold");
    }

    #[test]
    fn misuse_is_refused() {
        let mut host = Host::new().unwrap();
        let mut out = [0.0; OUT_CAP];
        assert_eq!(host.step(7, 0.0, &plank(1.0, 1.0, 1.0), &mut out), Err(StepError::Handle));
        let h = host.open(pushups(), None).unwrap();
        assert_eq!(host.step(h, 0.0, &[1.0], &mut out), Err(StepError::Input));
        let mut tiny = [0.0; 3];
        let refused = host.step(h, 0.0, &plank(160.0, 1.0, 1.0), &mut tiny);
        assert_eq!(refused, Err(StepError::Overflow));
    }

    #[test]
    fn the_sandbox_holds() {
        let e = engine();
        let mut scope = Scope::new();
        let runaway = e.run_with_scope(&mut scope, "let x = 0; loop { x += 1; }");
        assert!(matches!(*runaway.unwrap_err(), EvalAltResult::ErrorTooManyOperations(..)));
        assert!(e.compile_with_scope(&Scope::new(), "undeclared = 1;").is_err(), "strict");
        FRAME.with(|f| f.borrow_mut().begin(pushups()));
        assert!(e.run("name_fault(\"tired\");").is_err());
        assert!(e.run("name_fault(\"shallow\");").is_ok());
        assert!(e.run("show(\"nothing\", 1.0);").is_err());
        assert!(e.run("show_phase(\"sideways\");").is_err());
    }

    /// A window of three columns, as an interface would declare it.
    const BOTTOM: &[(&str, &[&str])] = &[("bottom", &["t", "knee", "lean"])];

    /// An engine whose frame has the window `bottom`, empty, and nothing charged yet.
    fn windowed() -> Engine {
        let e = engine();
        FRAME.with(|f| {
            let mut f = f.borrow_mut();
            f.begin(pushups());
            f.windows = BOTTOM;
        });
        WINDOWS.with(|w| *w.borrow_mut() = vec![Vec::new()]);
        OPS.with(|o| o.set(0));
        SPENT.with(|s| s.set(0));
        e
    }

    fn row(t: f64, knee: f64, lean: f64) -> Result<(), Fail> {
        keep("bottom", &[("t".into(), t.into()), ("knee".into(), knee.into()),
            ("lean".into(), lean.into())])
    }

    #[test]
    fn a_window_keeps_rows_of_named_columns_and_reads_them() {
        let e = windowed();
        // Any order of the columns, whole numbers or not.
        e.run(concat!(
            r#"keep("bottom", "t", 0, "knee", 100.0, "lean", 5.0);"#,
            r#"keep("bottom", "lean", 7.0, "t", 100, "knee", 90);"#,
            r#"keep("bottom", "knee", 80.0, "t", 200.0, "lean", 9.0);"#,
            r#"keep("bottom", "t", 300.0, "lean", 1.0, "knee", 80.0);"#,
        ))
        .unwrap();
        assert_eq!(e.eval::<INT>(r#"rows("bottom")"#).unwrap(), 4);
        assert_eq!(e.eval::<f64>(r#"first("bottom", "knee")"#).unwrap(), 100.0);
        assert_eq!(e.eval::<f64>(r#"first("bottom", "lean")"#).unwrap(), 5.0);
        // The value at (n - 1) q rounded half up: 80, 80, 90, 100 at 1.5 is 90.
        assert_eq!(e.eval::<f64>(r#"quantile("bottom", "knee", 0.5)"#).unwrap(), 90.0);
        assert_eq!(e.eval::<f64>(r#"quantile("bottom", "knee", 0)"#).unwrap(), 80.0);
        assert_eq!(e.eval::<f64>(r#"quantile("bottom", "knee", 1)"#).unwrap(), 100.0);
        // Of the rows whose knee is at most 80: the leans 9 and 1.
        let deepest = r#"quantile_where("bottom", "lean", "knee", 80, 0.5)"#;
        assert_eq!(e.eval::<f64>(deepest).unwrap(), 9.0);
        assert_eq!(e.eval::<f64>(r#"quantile_where("bottom", "lean", "knee", 80.0, 0)"#)
            .unwrap(), 1.0);
        e.run(r#"forget_before("bottom", 150);"#).unwrap();
        assert_eq!(e.eval::<INT>(r#"rows("bottom")"#).unwrap(), 2);
        assert_eq!(e.eval::<f64>(r#"first("bottom", "t")"#).unwrap(), 200.0);
        e.run(r#"forget_before("bottom", 0);"#).unwrap();
        assert_eq!(e.eval::<INT>(r#"rows("bottom")"#).unwrap(), 2);
        e.run(r#"forget("bottom");"#).unwrap();
        assert_eq!(e.eval::<INT>(r#"rows("bottom")"#).unwrap(), 0);
    }

    #[test]
    fn a_window_refuses_what_it_cannot_hold_or_read() {
        let e = windowed();
        // A row without every column, with an unknown one, or with one twice.
        assert!(e.run(r#"keep("bottom", "t", 0, "knee", 1.0);"#).is_err());
        assert!(e.run(r#"keep("bottom", "t", 0, "knee", 1.0, "hip", 2.0);"#).is_err());
        assert!(e.run(r#"keep("bottom", "t", 0, "t", 1.0, "lean", 2.0);"#).is_err());
        assert!(e.run(r#"keep("nowhere", "t", 0);"#).is_err());
        // What is not a number.
        assert!(row(0.0, f64::NAN, 1.0).is_err());
        let text = keep("bottom", &[("t".into(), Dynamic::from("now")),
            ("knee".into(), 1.0.into()), ("lean".into(), 1.0.into())]);
        assert!(text.is_err());
        // Nothing was kept, and an empty window gives no quantile and no first row.
        assert_eq!(e.eval::<INT>(r#"rows("bottom")"#).unwrap(), 0);
        assert!(e.eval::<f64>(r#"quantile("bottom", "knee", 0.5)"#).is_err());
        assert!(e.eval::<f64>(r#"first("bottom", "knee")"#).is_err());
        row(0.0, 90.0, 1.0).unwrap();
        assert!(e.eval::<f64>(r#"quantile_where("bottom", "lean", "knee", 80, 0.5)"#).is_err());
        assert!(e.eval::<f64>(r#"quantile("bottom", "knee", 2)"#).is_err());
        assert!(e.eval::<f64>(r#"quantile("bottom", "hip", 0.5)"#).is_err());
        // Full: the next row is refused, never one dropped to make room.
        for i in 1..MAX_ROWS {
            row(i as f64, 90.0, 1.0).unwrap();
        }
        assert!(row(0.0, 90.0, 1.0).is_err());
        assert_eq!(e.eval::<f64>(r#"first("bottom", "t")"#).unwrap(), 0.0);
    }

    #[test]
    fn sorting_a_window_is_charged_to_the_frame() {
        let e = windowed();
        for i in 0..MAX_ROWS {
            row(i as f64, (i % 7) as f64, 1.0).unwrap();
        }
        // 1024 rows cost 1024 * 11 + 1024 operations to sort: past the budget of one frame.
        let over = e.run(r#"quantile("bottom", "knee", 0.5);"#).unwrap_err();
        assert!(matches!(*over, EvalAltResult::ErrorTooManyOperations(..)), "{over}");
        SPENT.with(|s| s.set(0));
        e.run(r#"forget_before("bottom", 512);"#).unwrap();
        SPENT.with(|s| s.set(0));
        assert_eq!(e.eval::<f64>(r#"quantile("bottom", "knee", 0.5)"#).unwrap(), 3.0);
    }

    #[test]
    fn every_window_is_within_the_limits() {
        for d in DEFINITIONS {
            assert!(d.windows.len() <= MAX_WINDOWS, "{}", d.id);
            for (name, cols) in d.windows {
                assert!(!cols.is_empty() && cols.len() <= MAX_COLUMNS, "{}: {name}", d.id);
            }
        }
    }

    #[test]
    fn a_whole_number_is_a_number_to_every_host_function() {
        let e = engine();
        FRAME.with(|f| f.borrow_mut().begin(pushups()));
        e.run("show(\"elbowAngle\", 0); count_rep(1, 0.5); count_rep(0.5, 1); count_rep(0, 1);")
            .unwrap();
        FRAME.with(|f| {
            let f = f.borrow();
            assert_eq!(f.gauges[0], 0.0);
            assert_eq!(f.events, vec![(EVENT_REP, 1.0, 0.5), (EVENT_REP, 0.5, 1.0),
                (EVENT_REP, 0.0, 1.0)]);
        });
    }

    /// Signals of content/exercises/plank.json: present, tilt, armSeen, supports, elbow,
    /// forearm, lineSeen, line, lineSign, kneeSeen, kneeAngle, kneeHeight, restart; lying on the
    /// forearms, the arm well seen and carrying, the knees straight and off the floor.
    fn plank_frame(line: f64, sign: f64, knee: f64, height: f64, restart: f64) -> [f64; 13] {
        [1.0, 80.0, 0.9, 1.0, 90.0, 1.0, 1.0, line, sign, 1.0, knee, height, restart]
    }

    /// Every event of a fresh plank instance, frames 100 ms apart, and every output.
    fn planked(host: &mut Host, frames: &[[f64; 13]])
        -> (Vec<(f64, f64, f64)>, Vec<[f64; OUT_CAP]>) {
        let h = host.open(index("plank"), None).unwrap();
        let outs: Vec<_> = frames
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let mut out = [0.0; OUT_CAP];
                host.step(h, i as f64 * 100.0, f, &mut out)
                    .unwrap_or_else(|e| panic!("{e:?}: {}", host.error));
                out
            })
            .collect();
        host.close(h);
        (outs.iter().flat_map(|o| events_of(o, 7)).collect(), outs)
    }

    #[test]
    fn a_plank_counts_whole_seconds_names_a_sag_and_restarts_a_set() {
        let mut host = Host::new().unwrap();
        // In line for 3.1 s, sagging for 0.8 s, then a new set in line again.
        let mut frames = vec![plank_frame(175.0, 1.0, 175.0, 0.5, 0.0); 32];
        frames.extend(vec![plank_frame(150.0, 1.0, 175.0, 0.5, 0.0); 8]);
        frames.push(plank_frame(175.0, 1.0, 175.0, 0.5, 1.0));
        let (all, outs) = planked(&mut host, &frames);
        assert_eq!(all, vec![(EVENT_REP, 1000.0, 0.0), (EVENT_REP, 2000.0, 0.0),
            (EVENT_REP, 3000.0, 0.0), (EVENT_FAULT, 0.0, 0.0)]);
        assert_eq!(outs[31][O_GAUGES + 1], 3100.0, "held");
        assert_eq!(outs[31][O_PHASE], 3.0, "the elbows are still and the line holds");
        assert_eq!(outs[10][O_PHASE], 1.0, "held, the elbows not yet still for long enough");
        assert_eq!(outs[35][O_PHASE], 2.0, "still, the line broken");
        assert_eq!(outs[31][O_GAUGES + 3], 1.0, "on the forearms");
        assert_eq!(outs[40][O_GAUGES + 1], 3100.0, "the new set starts from 3000 ms");
        assert_eq!(outs[40][O_GAUGES + 2], 100.0, "and its unbroken hold from nothing");
        assert_eq!(outs[40][O_GAUGES + 5], 0.0, "no sag before the elbows went still");
        // On the knees (bent, as low as the ankle): nothing is timed and nothing is a fault.
        let knees = vec![plank_frame(150.0, 1.0, 90.0, 0.0, 0.0); 20];
        let (none, outs) = planked(&mut host, &knees);
        assert!(none.is_empty(), "{none:?}");
        assert_eq!(outs[19][O_GAUGES + 1], 0.0);
    }

    #[test]
    fn floor_takes_whole_numbers_as_math_floor() {
        let e = engine();
        for (src, want) in [("floor(2.5)", 2.0), ("floor(-0.5)", -1.0), ("floor(3)", 3.0),
            ("floor(19999.99999999999 / 1000)", 19.0)] {
            assert_eq!(e.eval::<f64>(src).unwrap(), want, "{src}");
        }
    }

    /// The jumping-jack analyser ended a jack 2500.0000000000005 ms after it began (frame 152 of
    /// 30 fps, I045), and the arm-circle analyser judged a share of whole-number counts (I043).
    #[test]
    fn numbers_compare_and_divide_as_in_typescript() {
        let e = engine();
        let yes = |src: &str| e.eval::<bool>(src).unwrap_or_else(|err| panic!("{src}: {err}"));
        assert!(yes("5066.666666666667 - 2566.6666666666665 > 2500"));
        assert!(yes("5066.666666666667 - 2566.6666666666665 > 2500.0"));
        assert!(yes("2500.0 < 5066.666666666667 - 2566.6666666666665"));
        assert!(yes("2500 < 5066.666666666667 - 2566.6666666666665"));
        assert!(!yes("0.1 + 0.2 == 0.3"));
        assert!(yes("0.1 + 0.2 != 0.3"));
        assert!(yes("1.0 >= 1 && 1 <= 1.0 && 1 == 1.0 && 2 != 1.0 && 1.0 >= 1.0 && 1.0 <= 1.0"));
        assert!(yes("3 / 4 > 0.5"));
        assert_eq!(e.eval::<f64>("3 / 4").unwrap(), 0.75);
        assert_eq!(e.eval::<f64>("7.0 / 2").unwrap(), 3.5);
        assert!(yes("1 < 2 && 2 > 1"));
        assert!(yes("!false && !(1 > 2)"));
    }

    const DT: f64 = 40.0;

    #[test]
    fn cross_time_places_a_crossing_on_a_line_exactly() {
        // x(t) = 2 t + 1 per frame: 1 at the previous frame, 3 at this one; 2.5 is crossed a
        // quarter of an interval before this frame, whichever way the line runs.
        assert_eq!(cross_time(1.0, 3.0, 2.5, DT), 10.0);
        assert_eq!(cross_time(3.0, 1.0, 1.5, DT), 10.0);
        assert_eq!(cross_time(0.0, 10.0, 2.5, DT), 30.0);
        assert_eq!(cross_time(0.0, 10.0, 10.0, DT), 0.0, "on this frame");
        assert_eq!(cross_time(0.0, 10.0, 0.0, DT), DT, "on the previous one");
    }

    #[test]
    fn cross_time_is_the_frame_itself_without_a_crossing() {
        assert_eq!(cross_time(0.0, 1.0, 5.0, DT), 0.0, "not bracketed");
        assert_eq!(cross_time(3.0, 3.0, 3.0, DT), 0.0, "flat");
        assert_eq!(cross_time(f64::NAN, 1.0, 0.5, DT), 0.0);
        assert_eq!(cross_time(0.0, f64::INFINITY, 0.5, DT), 0.0);
        assert_eq!(cross_time(0.0, 1.0, 0.5, f64::NAN), 0.0);
    }

    #[test]
    fn a_line_is_timed_to_the_frame_floor() {
        let floor = DT / 12f64.sqrt();
        assert!((frame_sigma(DT) - 11.547_005_383_792_516).abs() < 1e-12);
        assert_eq!(cross_sigma(1.0, 3.0, -1.0, 2.5, DT), floor, "no curvature: the floor");
    }

    #[test]
    fn cross_sigma_grows_with_curvature_and_bounds_a_parabolas_error() {
        // x(t) = 2.5 t^2 - 1.5 t on unit steps: 4, 0, 1 at t = -1, 0, 1. Linear interpolation
        // puts 0.5 at t = 0.5; the parabola crosses it at t = (1.5 + sqrt 7.25) / 5.
        let truth = (1.5 + 7.25f64.sqrt()) / 5.0;
        let sigma = cross_sigma(0.0, 1.0, 4.0, 0.5, DT);
        assert!((sigma - 0.625 * DT).abs() < 1e-12, "f (1 - f) |d2| / (2 |span|) dt: {sigma}");
        assert!(sigma >= (truth - 0.5) * DT, "it bounds the interpolation's real miss");
        assert_eq!(cross_sigma(0.0, 1.0, 100.0, 0.5, DT), DT, "never more than an interval");
    }

    #[test]
    fn cross_sigma_is_the_floor_without_a_crossing() {
        let floor = frame_sigma(DT);
        assert_eq!(cross_sigma(0.0, 1.0, 0.0, 5.0, DT), floor);
        assert_eq!(cross_sigma(2.0, 2.0, 0.0, 2.0, DT), floor);
        assert_eq!(cross_sigma(0.0, 1.0, f64::NAN, 0.5, DT), floor);
        assert_eq!(cross_sigma(f64::NAN, 1.0, 0.0, 0.5, DT), floor);
    }

    #[test]
    fn peak3_finds_a_parabolas_vertex() {
        // -(t - 0.3)^2 at t = -1, 0, 1, and (t + 0.2)^2: a maximum and a minimum.
        let x = |t: f64| -(t - 0.3) * (t - 0.3);
        assert!((peak3(x(-1.0), x(0.0), x(1.0)) - 0.3).abs() < 1e-12);
        let y = |t: f64| (t + 0.2) * (t + 0.2);
        assert!((peak3(y(-1.0), y(0.0), y(1.0)) + 0.2).abs() < 1e-12);
        assert_eq!(peak3(1.0, 2.0, 1.0), 0.0, "symmetric");
    }

    #[test]
    fn peak3_is_the_middle_sample_without_a_peak() {
        assert_eq!(peak3(1.0, 2.0, 3.0), 0.0, "a line");
        assert_eq!(peak3(2.0, 2.0, 2.0), 0.0, "flat");
        assert_eq!(peak3(f64::NAN, 2.0, 1.0), 0.0);
        assert_eq!(peak3(0.0, 1.0, 1.9), 0.5, "held to half an interval");
        assert_eq!(peak3(1.9, 1.0, 0.0), -0.5);
    }

    #[test]
    fn peak3_sigma_is_the_floor_on_a_parabola_and_bounds_a_cubics_miss() {
        let floor = frame_sigma(DT);
        let x = |t: f64| -(t - 0.3) * (t - 0.3);
        assert_eq!(peak3_sigma(x(-1.0), x(0.0), x(1.0), x(-2.0), DT), floor, "d3 = 0");
        // -t^2 + 0.8 t^3 peaks at t = 0; the parabola through t = -1, 0, 1 puts it at 0.4.
        let y = |t: f64| -t * t + 0.8 * t * t * t;
        let (a, b, c, before) = (y(-1.0), y(0.0), y(1.0), y(-2.0));
        assert!((peak3(a, b, c) - 0.4).abs() < 1e-12);
        let sigma = peak3_sigma(a, b, c, before, DT);
        assert!((sigma - 0.4 * DT).abs() < 1e-9, "|d3| / (6 |bend|) dt: {sigma}");
        assert_eq!(peak3_sigma(1.0, 2.0, 3.0, 0.0, DT), floor, "no bend");
        assert_eq!(peak3_sigma(f64::NAN, 2.0, 1.0, 0.0, DT), floor);
        assert_eq!(peak3_sigma(0.0, 1.0, 0.0, 100.0, DT), DT, "never more than an interval");
    }

    #[test]
    fn scripts_call_the_timing_functions_with_whole_numbers_or_not() {
        let e = engine();
        let eval = |src: &str| e.eval::<f64>(src).unwrap_or_else(|err| panic!("{src}: {err}"));
        assert_eq!(eval("cross_time(1, 3, 2.5, 40)"), 10.0);
        assert_eq!(eval("cross_time(1.0, 3.0, 2.5, 40.0)"), 10.0);
        assert_eq!(eval("cross_sigma(1, 3, -1, 2.5, 40)"), frame_sigma(40.0));
        assert!((eval("peak3(-1.69, -0.09, -0.49)") - 0.3).abs() < 1e-12);
        assert_eq!(eval("peak3_sigma(1, 2, 3, 0, 40)"), frame_sigma(40.0));
        assert!(e.eval::<f64>("peak3(\"a\", 1, 2)").is_err(), "a text is no number");
    }
}
