---
schema: adr/v1
id: adr-0012
kind: adr
title: One file per definition, and exercise logic as Rhai scripts in the WebAssembly kernel
status: accepted
date: 2026-12-07
tags:
  - content
  - wasm
  - rhai
provenance:
  origin: authored
  derived_from:
    - file:scripts/content.mjs
    - file:crates/kernel/src/scripts.rs
---

# 12. One file per definition, and exercise logic as Rhai scripts in the WebAssembly kernel

## Context

The owner, 2026-12-07: "vse musi byt data driven / idealne rhai -> rust -> wasm / per file / vse
per file". Until then every definition (thresholds, exercises, techniques, guides, plans) was a
TypeScript table, and every exercise's logic a TypeScript class.

A spike (I036, commit `46cee79`, removed once measured) compiled the push-up machine three ways and
ran it in CI, [run 47919758522](https://github.com/korczis/prismatic-boxer/actions/runs/47919758522):
ubuntu-latest, Node 22.23.5, Rhai 1.27.0, 9 000 frames times 5 passes after 900 warm-up frames.

| Build | Raw B | gzip B | brotli B | Script compile | Per frame p50 / p95 / p99 |
| --- | --- | --- | --- | --- | --- |
| the shipped kernel before Rhai | 75 632 | 18 672 | 15 656 | — | — |
| the machine in plain Rust | 922 | 441 | 416 | — | 0.098 / 0.230 / 0.318 µs |
| the machine in Rhai, lean features | 447 463 | 150 686 | 118 448 | 3.25 ms | 2.933 / 6.422 / 10.754 µs |
| the machine in Rhai, default features | 767 190 | 258 554 | 194 655 | 6.04 ms | 3.303 / 5.922 / 10.167 µs |

No build imports anything from its host, the script agreed with the plain Rust on every frame, and
the operation budget stopped `loop {}`.

The first draft of this ADR chose JSON files with a generic state machine in Rust and a TypeScript
twin, with Rhai only where a machine would not do. The owner was asked (AskUserQuestion, session
5304097b-312d-46e4-985f-14af3aac0b1b, answered 2026-12-07T21:17:54Z) and overruled it:

> Question: "Tvoje "ano" chci vyložit správně: má logika (např. stavový automat kliku) běžet jako
> Rhai skripty v Rust kernelu ve WASM, i za cenu +118 KB brotli a toho, že TS fallback ani
> generátory dokumentace tu logiku nepřečtou? Nebo souhlasíš s ADR 0012: JSON soubor na každou
> definici plus obecný automat v Rustu, a Rhai jen tam, kde automat nestačí?"
>
> Answer: "Rhai v kernelu"

## Decision

- **Layout.** `content/<kind>/` holds one file per definition; each kind has its JSON Schema in
  `content/schema/`. A threshold is `content/thresholds/<NAME>.json`. An exercise is its logic,
  `content/exercises/<id>.rhai`, beside its interface, `content/exercises/<id>.json`: the
  thresholds, signals, state, phases, gauges and faults the script may name.
- **Logic in scripts, numbers in data.** A script writes no number but 0 and 1. Every threshold is
  a file the kernel, the app, the guides and the documentation generator all read, so no
  generator has to read logic.
- **Loader.** `scripts/content.mjs --write` derives `crates/kernel/src/content.rs`, which embeds
  every script and its interface in the kernel, and `src/content/generated.ts`, which imports
  every definition into the app.
- **Engine.** `crates/kernel/src/scripts.rs` runs Rhai with the lean feature set. Each script is
  compiled once when the kernel starts. An analyser opens an instance with its own state, and
  thresholds are parameters of the instance, so the analyser laboratory recounts with its own.
- **Sandbox.** A raw engine (no packages, modules, time or print), five host functions, strict
  variables, 10 000 operations a frame, and a WebAssembly module that imports nothing.
- **No TypeScript twin of a script.** The golden outcomes in `tests/fixtures/content/`, written by
  the TypeScript analyser before it was deleted, take over as the oracle: every trace, programme
  and motion of the synthetic athlete, at 10, 30 and 60 fps.
- **A failure is shown, and the rest counts.** When the kernel does not load, or a script fails on
  a frame, the app shows an alert and that exercise is not counted. The exercises without a
  script, the timer and the manual count go on. A failed download is not final: it is tried
  again with growing waits, and at once when the browser is back online, and the alert goes when
  the kernel arrives. A script that does not compile or fails stays off. In Node a failure
  throws, so no test or document is made of reps nobody counted.
- **The app does not wait for the kernel.** It loads behind the page; only the views that run the
  analysers while they draw wait for it, and open under the alert when the first try fails. A
  download is given up only when it brings nothing for `KERNEL_STALL`, never for being slow. A
  first version waited with a top-level await, which delayed the whole app and lost the simulated
  time of the browser tests
  ([run 47939050307](https://github.com/korczis/prismatic-boxer/actions/runs/47939050307)).
- **Offline.** The service worker stores the kernel, with the scripts inside, on the first
  install; the thresholds are in the app's chunks.
- **Gate.** `scripts/content.mjs --check` (CI and `yarn build`) refuses a file outside a known
  kind, a broken schema, a name the interface does not declare or never uses, a number in a
  script, and a derived file that is stale or edited by hand. Rule `project.content-per-file`.
- **Budget.** CI measures the shipped kernel (`node scripts/wasm.mjs --measure`) and refuses more
  than 5 % growth over `crates/kernel/measured.json` or a p95 above 100 µs a frame. The kernel
  first shipped with the scripts has 519 060 bytes (167 059 gzip, 130 986 brotli), compiles them in
  8.21 ms and spends p50 4.5, p95 8.26 and p99 11.82 µs on a frame of push-ups
  ([run 47933877133](https://github.com/korczis/prismatic-boxer/actions/runs/47933877133)); the
  current record is in [docs/wasm.md](../../../docs/wasm.md#the-exercise-scripts).

ADR 0003 stands for the filter, the angles and the biomechanics: their TypeScript twin stays the
fallback and the oracle. Its "dependency-free" no longer holds: the crate has one dependency,
Rhai, pinned exactly.

## Alternatives rejected

- **JSON plus a generic machine in Rust with a TypeScript twin.** About 0.4 KB brotli and 0.1 µs a
  frame against 118 KB and 3 µs, a fallback without WebAssembly, and logic the generators could
  read. Size was the weaker argument: the page already loads a pose model of several megabytes.
  The fallback, the oracle and readable logic were the stronger ones. The owner chose scripts.
- **Rhai with its default features.** 76 KB more brotli for language features no script uses.

## Consequences

- Other machines need no Rust to work on the docs: CI uploads each kernel as `kernel-<hash of its
  sources>`, and `node scripts/readme.mjs` and `yarn test` fetch the matching one
  ([docs/wasm.md](../../../docs/wasm.md#building-it)). A change to the kernel's sources has to
  be pushed and built by CI first.
- Push-ups made in the moment before the kernel has loaded are not counted.
- A new kind of signal or report needs Rust or TypeScript; a changed rule or number does not.

## Migration plan (I038)

One domain per pull request. Each starts with a
commit of golden outcomes written by the code it replaces, and ends with that code deleted.

1. Squats (I042): the push-ups' cycle over the knee angle; the same host functions.
2. Arm circles (I043): the winding angle stays a signal computed in TypeScript, the script counts turns.
   Adds a host function that counts with a direction.
3. Lunges (I044), jumping jacks (I045) and the plank (I046), which adds a host function that
   reports time held.
4. Shadowboxing and techniques (I047): one script per technique over the stroke's features. The largest
   step; measure the cost per frame before choosing how many scripts run on each one.
5. The remaining thresholds (I038): framing, signal quality and grading.
6. Guides, glossary, plans and labels (I038): data without logic, a JSON file each, no script.

## Addendum: windows of rows (proposed, 2026-12-08)

Status: proposed. It is not part of the decision until the owner accepts it.

Lunges (I044) judge their form from a quantile over the frames at the bottom of the step, and the
plank (I046) decides whether the elbows are still from a quantile over the last seconds. A script
holds numbers, not arrays: the engine is built with `no_index` and `no_object`. So the kernel offers
**windows**: tables of named columns that the interface declares
(`"windows": {"bottom": ["t", "knee", "ahead", "valgus", "lean"]}`, at most 4 windows of up to 8
columns each). The script changes them through these host functions:

- `keep(window, column, value, ...)` appends one row and names every column exactly once.
- `rows(window)`, `first(window, column)`, `quantile(window, column, q)` and
  `quantile_where(window, column, by, limit, q)` read.
- `forget(window)` and `forget_before(window, t)` drop rows (the first column is the row's time).

The rules:

- A window refuses a row past 1024 and never drops one by itself.
- A value that is not a number (NaN included) is refused when the row is kept.
- A quantile takes the value at `(n - 1) q` rounded half up, as the TypeScript analysers do.
- Equal values sort stably.
- A read of an empty window is refused, so a script checks `rows` first.
- Sorting is charged to the frame's operation budget.
- `scripts/content.mjs` refuses, when the content is built, a window or column the interface does
  not declare, a row kept without one of its columns or with one twice, and a window never kept.
  The kernel refuses the same while the script runs.

Rows are kept with named pairs rather than a map (`keep(window, #{...})`). A map needs the engine's
object maps, so the kernel would lose `no_object` and grow. The kernel's size is the scarcer budget
(`node scripts/wasm.mjs --measure`), and named pairs keep what the map would give: every column is
named, checked by the gate and the host, and a missing, unknown or repeated column is refused.
