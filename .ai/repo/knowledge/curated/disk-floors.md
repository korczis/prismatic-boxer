---
schema: knowledge/v1
id: disk-floors
kind: knowledge
class: constraint
title: "Disk floors on the owner's Mac: 38 GiB free to start a Rust build, stop below 35 GiB"
description: "Before building the Rust WebAssembly kernel locally, installing browsers, or any build that writes gigabytes."
status: verified
epistemics: observed
date: 2026-12-06
tags:
  - disk
  - rust
  - wasm
  - build
provenance:
  origin: authored
---

# Disk floors

## What is true

- The owner's rule on the shared Mac: 35 GiB free for builds and derives, 45 GiB for Rust tests
  and pre-push of large crates. Start a cargo build only at 38 GiB or more, with a guard that
  stops it below 35 GiB. `df -h /System/Volumes/Data` is the measure; `du` misleads on APFS.
- On 2026-12-06 the volume moved between 11 GiB and 37 GiB free while this repository was built.
- The kernel crate has no dependencies, so its build is small (wasm32-unknown-unknown, release),
  but the floor is the owner's and is not waived for small builds.
- CI (ubuntu runner) builds the kernel on every push, so a local build is never required to land
  a change; build locally only above the floor, with `CARGO_INCREMENTAL=0` and the target inside
  the repository (ignored by git).

## How to apply

Check `df` before `cargo build`; below the floor, push the branch and let CI build and test the
kernel, and say so in the report.

See also: rule `project.wasm-kernel-tested`.
