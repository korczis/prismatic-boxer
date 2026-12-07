//! The cycle machine as a Rhai script: compiled once, its AST and scope cached, evaluated per
//! frame inside a sandbox (a raw engine: no standard library, no modules, no print, no time; an
//! operation budget per evaluation). The WebAssembly module imports nothing from its host, so
//! a script has no I/O to reach.

use rhai::{Engine, EvalAltResult, Scope, AST};

use crate::{
    ALPHA, DOWN, INPUTS, IN_ELBOW, IN_GATE, IN_HAS_LINE, IN_LINE, IN_SIGN, LINE, SHALLOW, UP,
};

pub const SCRIPT: &str = include_str!("../pushups.rhai");

/// Operations one frame may spend; the machine needs about a hundred.
pub const MAX_OPERATIONS: u64 = 10_000;

struct Compiled {
    engine: Engine,
    ast: AST,
    scope: Scope<'static>,
}

static mut COMPILED: Option<Compiled> = None;

fn compiled() -> &'static mut Option<Compiled> {
    // SAFETY: single-threaded WebAssembly; every export runs to completion before the next.
    unsafe { &mut *core::ptr::addr_of_mut!(COMPILED) }
}

/// A raw engine with the sandbox's limits.
fn sandboxed() -> Engine {
    let mut e = Engine::new_raw();
    e.set_max_operations(MAX_OPERATIONS);
    e.set_max_variables(64);
    e.set_max_string_size(256);
    e
}

fn fresh_scope() -> Scope<'static> {
    let mut s = Scope::new();
    s.push_constant("UP", UP);
    s.push_constant("DOWN", DOWN);
    s.push_constant("SHALLOW", SHALLOW);
    s.push_constant("LINE", LINE);
    s.push_constant("ALPHA", ALPHA);
    for name in ["gate", "elbow", "has_line", "line", "sign", "t"] {
        s.push(name, 0.0_f64);
    }
    s.push("phase", 0 as rhai::INT);
    s.push("primed", false);
    s.push("ema", 0.0_f64);
    s.push("min_e", 180.0_f64);
    s.push("min_l", 180.0_f64);
    s.push("l_sign", 0.0_f64);
    s.push("start", 0.0_f64);
    s.push("ev", 0 as rhai::INT);
    s
}

/// Compiles the script and keeps it; 0 on success, -1 on a parse error.
pub fn compile() -> i32 {
    let engine = sandboxed();
    match engine.compile(SCRIPT) {
        Ok(ast) => {
            *compiled() = Some(Compiled { engine, ast, scope: fresh_scope() });
            0
        }
        Err(_) => -1,
    }
}

/// One frame; the event code, -1 before compile(), -2 over budget, -3 any other error.
pub fn step(t: f64, x: &[f64; INPUTS]) -> i32 {
    let Some(c) = compiled().as_mut() else { return -1 };
    c.scope.set_value("gate", x[IN_GATE]);
    c.scope.set_value("elbow", x[IN_ELBOW]);
    c.scope.set_value("has_line", x[IN_HAS_LINE]);
    c.scope.set_value("line", x[IN_LINE]);
    c.scope.set_value("sign", x[IN_SIGN]);
    c.scope.set_value("t", t);
    match c.engine.eval_ast_with_scope::<rhai::INT>(&mut c.scope, &c.ast) {
        Ok(v) => v,
        Err(e) => match *e {
            EvalAltResult::ErrorTooManyOperations(..) => -2,
            _ => -3,
        },
    }
}

/// Runs a script that never ends under the same limits: 1 when the budget stopped it.
pub fn sandbox() -> i32 {
    let engine = sandboxed();
    let mut scope = Scope::new();
    match engine.eval_with_scope::<rhai::INT>(&mut scope, "let x = 0; loop { x += 1; } x") {
        Err(e) if matches!(*e, EvalAltResult::ErrorTooManyOperations(..)) => 1,
        _ => 0,
    }
}
