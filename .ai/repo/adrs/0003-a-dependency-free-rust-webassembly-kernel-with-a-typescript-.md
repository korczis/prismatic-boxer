---
schema: adr/v1
id: adr-0003
kind: adr
title: A dependency-free Rust WebAssembly kernel with a TypeScript oracle
status: proposed
date: 2026-12-06
tags:
  - wasm
  - rust
  - testing
provenance:
  origin: authored
---

# 3. A dependency-free Rust WebAssembly kernel with a TypeScript oracle

## Context

The owner, 2026-12-06: "vše musí mít wasm" (everything must have WebAssembly), and the owner's
standing preference: Rust for performance. The pose model already runs in WebAssembly; the
per-frame arithmetic on 33 landmarks (smoothing, joint angles) runs in TypeScript. The machine
has tight disk floors (`.ai/repo/knowledge/curated/disk-floors.md`).

## Decision

The per-frame landmark arithmetic gets a Rust crate compiled to `wasm32-unknown-unknown` with no
dependencies (no wasm-bindgen: plain exported functions over linear memory), loaded by a small
TypeScript wrapper. The existing TypeScript code stays as the oracle and the fallback. A Vitest
equivalence test runs the built `.wasm` against the oracle on the synthetic athlete's frames; CI
builds the crate and runs `cargo test` before the site is built (rule
`project.wasm-kernel-tested`).

## Alternatives rejected

- AssemblyScript: no Rust toolchain needed, but not the owner's language for performance code,
  and a second TypeScript dialect to maintain.
- wasm-bindgen / wasm-pack: generated glue and a larger dependency tree for a handful of numeric
  functions.
- Rewriting the analysers in Rust: the state machines change often and are clearer in
  TypeScript; only the arithmetic is hot.

## Consequences

- Two implementations of one arithmetic, held equal by a test.
- CI needs the Rust toolchain with the wasm target; local builds wait for the disk floor.
