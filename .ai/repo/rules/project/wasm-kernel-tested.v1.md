---
id: project.wasm-kernel-tested
version: 1
kind: rule
title: The Rust WebAssembly kernel agrees with its TypeScript oracle
description: The landmark kernel compiled from Rust to wasm32 (no dependencies) is tested by cargo test and by a Vitest equivalence test that runs the built .wasm against the TypeScript reference on the synthetic athlete's frames; the browser path runs it under Playwright.
statement: Change the Rust kernel only together with its TypeScript oracle, keep `cargo test` and the Vitest equivalence test (same inputs, outputs equal within a stated tolerance) green, commit nothing built by hand, and build it only with at least 38 GiB free on this machine (the owner's disk floor; CI builds it on the runner).
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [wasm, rust, testing, performance]
---

# Rationale

The owner, 2026-12-06: "vše musí mít wasm". The pose model already runs in WebAssembly; the
kernel moves the per-frame landmark arithmetic there too (ADR 0003). Two implementations of
the same arithmetic are only safe while a test holds them equal.

# Required behaviour

- The TypeScript implementation stays as the oracle and the fallback when WebAssembly is
  unavailable.
- CI builds the kernel (`rustup target add wasm32-unknown-unknown`), runs `cargo test`, then the
  equivalence test, before the site is built.
- Local builds respect the disk floors (`.ai/repo/knowledge/curated/disk-floors.md`).

# Failure behaviour

CI fails on `cargo test` or the equivalence test; the site is not deployed.

# Verification

`cargo test` in the kernel crate and `yarn test` (the equivalence test is part of the unit suite).
