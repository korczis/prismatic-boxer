---
schema: feature/v1
id: wasm-kernel
kind: feature
title: The landmark arithmetic runs in Rust compiled to WebAssembly
short_title: WASM kernel
headline: Per-frame landmark arithmetic runs in a dependency-free Rust WebAssembly kernel, held equal to its TypeScript oracle by a test.
summary: A Rust crate compiled to wasm32-unknown-unknown exports plain functions over linear memory; the TypeScript implementation is the oracle and the fallback; CI builds the crate, runs cargo test and the Vitest equivalence test on the synthetic athlete's frames.
status: stable
weight: 30
domain: project
rules: [project.wasm-kernel-tested, project.new-code-tested]
docs: [README.md]
adrs: [adr-0003]
related: [camera-recognition]
tags: [wasm, rust, performance]
---

## What it does

It moves the hot arithmetic of every camera frame into WebAssembly next to the pose model.

## What it does not do

It does not replace the analysers' state machines, which stay in TypeScript.
