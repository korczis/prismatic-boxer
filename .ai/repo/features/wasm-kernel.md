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
tags: [wasm, rust, performance]
---

## What it does

It moves the hot arithmetic of every camera frame into WebAssembly next to the pose model:
the One Euro filter, the joint angles and the biomechanics (`crates/kernel/src/biomech.rs`).

## What it does not do

It does not yet run every analyser: push-ups are a script in the kernel, the other exercises'
state machines are still TypeScript.

## On the landing

- Title: "Jádro v Rustu"
- Title (en): "Rust kernel"
- Line: "Vyhlazení, úhly kloubů a biomechanika běží v jádře z Rustu ve WebAssembly; test ho drží shodné s dvojčetem v TypeScriptu."
- Line (en): "Smoothing, joint angles and biomechanics run in a Rust kernel compiled to WebAssembly, kept equal to its TypeScript twin by a test."
- Opens: `projekt/#f-wasm-kernel`
- Action: "Záznam funkce"
- Action (en): "Feature record"
