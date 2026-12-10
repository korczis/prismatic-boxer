---
schema: feature/v1
id: wasm-kernel
kind: feature
title: The per-frame arithmetic runs in Rust compiled to WebAssembly
short_title: WASM kernel
headline: Smoothing, joint angles and biomechanics run in a Rust WebAssembly kernel held equal to its TypeScript oracle by a test; the kernel also runs the exercise scripts.
summary: A Rust crate compiled to wasm32-unknown-unknown exports plain functions over linear memory; the TypeScript implementation is the oracle and the fallback; CI builds the crate, runs cargo test and the Vitest equivalence test on the synthetic athlete's frames.
status: stable
weight: 30
domain: project
rules: [project.wasm-kernel-tested, project.new-code-tested]
docs: [docs/wasm.md, docs/biomechanics.md]
adrs: [adr-0003, adr-0012]
related: [camera-recognition, content-per-file]
tags: [wasm, rust, performance, kernel]
---

## What it does

It moves the hot arithmetic of every camera frame into WebAssembly next to the pose model:
the One Euro filter, the joint angles, the biomechanics (`crates/kernel/src/biomech.rs`) and the
exercise scripts of `content/` (`crates/kernel/src/scripts.rs`). The Vitest equivalence test
(`tests/unit/kernel-wasm.test.ts`) runs the built kernel against its TypeScript oracle.

## What it does not do

It does not yet run every analyser: push-ups, squats, arm circles, jumping jacks, lunges and the
plank are scripts in the kernel; shadowboxing and its techniques are still TypeScript (I047).

## On the landing

- Opens: `projekt/#f-wasm-kernel`

## Existence

- api: not applicable, a runtime rather than data: the exercise scripts it runs are served by the exercises resource (api/v1/<lang>/exercises/<id>.json), and boxer_replay_score runs the kernel itself
