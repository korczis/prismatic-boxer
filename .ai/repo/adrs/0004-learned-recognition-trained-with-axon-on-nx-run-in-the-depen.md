---
schema: adr/v1
id: adr-0004
kind: adr
title: Learned recognition trained with Axon on Nx, run in the dependency-free WebAssembly kernel
status: accepted
date: 2026-12-06
tags:
  - recognition
  - ml
  - wasm
  - privacy
provenance:
  origin: authored
---

# 4. Learned recognition trained with Axon on Nx, run in the dependency-free WebAssembly kernel

## Context

The owner, 2026-12-06: "zapoj axon/nx best of best" (plug in Axon/Nx, best of best), then
"expand the whole thing and polish everything; everything data-driven; convert everything to
derived, inferred, dynamic, generic and real".

Recognition today is hand-tuned rules over MediaPipe landmarks (`src/analysis/`), tuned on the
kinematic athlete of `src/demo/synth.ts` and not yet measured on a person
(`.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md`). Three constraints bind any
change: no frame, landmark or journal entry leaves the device (ADR 0001, rule
`project.user-data-stays-local`); the per-frame arithmetic is a dependency-free Rust crate with
a TypeScript oracle (ADR 0003); and every number on a page is derived (rules
`project.everything-interlinked`, `project.readme-derived`).

What was checked on 2026-12-06, and how:

- **Nx family on Hex** (`https://hex.pm/api/packages/<name>`): Nx and EXLA 1.1.0 (2026-11-27,
  1.0.0 on 2026-09-10), Axon 0.9.0 (2026-09-21, requires `nx ~> 1.0` and `polaris ~> 0.2`),
  Polaris 0.2.0, Bumblebee 0.8.0, Scholar 0.5.0, EMLX 0.6.0 (2026-11-28), Torchx 1.1.0. The
  ONNX bridges are stale: `axon_onnx` 0.4.0 (2023-03-12, requires `axon ~> 0.5`, `nx ~> 0.5`)
  and Ortex 0.1.10 (2024-11-19).
- **`axon_onnx` in practice** (`Mix.install`, Elixir 1.19.0 on OTP 28):
  - with Axon 0.9: Hex refuses the pair ("axon >= 0.9.0 is incompatible with axon_onnx >=
    0.4.0": Nx 1.x against `nx ~> 0.5`);
  - release 0.4.0 with Axon 0.8.1 and Nx 0.13.1: does not compile (`lib/axon_onnx/shared.ex:58:
    undefined function transform/2`, the same failure as upstream issue #55);
  - `master` (`a9256dd`, last commit 2024-03-06) with Axon 0.8.1 and Nx 0.13.1: compiles, then
    fails to export a two-layer dense network (`:erlang.tuple_to_list` on a tensor) and a
    convolution network (`CaseClauseError {:s, 32}` in `nx_to_tensor_proto/2`); given an
    `Axon.ModelState` it fails at once (`Enumerable not implemented`).
  - Upstream pull requests #61 ("Axon 0.8 compatibility", 2026-01-18) and #62 ("support modern
    Axon and Nx shapes", 2026-07-26) are open without review
    (`https://github.com/elixir-nx/axon_onnx/pulls`). Neither was run here.
- **Axon 0.9.0 on Nx 1.1.0 without the exporter** (`Mix.install`, Nx's binary backend, no
  EXLA): a 1-D convolution, global pooling and dense network trained with `Axon.Loop.trainer`;
  the returned `Axon.Loop.State` holds the parameters in `step_state.model_state` as named
  tensors (`conv_0.kernel` of shape {5, 48, 16}: width, inputs, outputs), each readable with
  `Nx.to_binary`, and `Axon.build`'s predict function ran on them. The exporter this decision
  needs is a walk over those tensors.
- **onnxruntime-web 1.31.1** (npm, 2026-11-12; `npm pack`, sizes of `package/dist`):
  `ort-wasm-simd-threaded.wasm` 14 848 852 bytes, 3 792 507 with gzip -9, 2 390 236 with
  Brotli 11; the JSEP (WebGPU) build 29 520 971 bytes; the loader `ort.wasm.min.mjs` 53 725
  bytes. Threads need cross-origin isolation, which GitHub Pages cannot grant, so it would run
  single-threaded. The MediaPipe runtime this site already serves is 14 936 533 bytes.
- **The owner's private Elixir umbrella** already uses the family: its lock pins Nx 0.13.1,
  Axon 0.8.1, EXLA 0.13.1 (XLA 0.10.0), Polaris 0.1.0, Scholar 0.4.2 and Bumblebee 0.7.1;
  several apps build dense, LSTM, GRU and attention networks with `Axon.Loop`, EXLA is optional
  and set as the default backend on the host CPU in one place, and nothing there exports to
  ONNX. It is one major Nx version behind, and as a private repository it is not named in
  this public one (rule `project.nda-never-named`).

## Decision

- **Train with Axon 0.9 on Nx 1.1** in a Mix project under `ml/` in this repository, on EXLA's
  host CPU client (EMLX where Metal helps; the network is small enough that the CPU is
  enough). It reads one corpus manifest, `ml/corpus.json`, written by
  `scripts/ml/corpus.mjs`: synthetic sequences generated from `PROGRAMMES` with seeded
  augmentation and labelled by the athlete's own event times, plus recorded sessions described
  by hash, labels and split.
- **Export weights, not a graph.** The exporter writes the parameters as little-endian f32
  (`Nx.to_binary`) with a JSON layout of layers, shapes, offsets and the input normalisation,
  plus golden vectors (inputs from the corpus and `Axon.predict` outputs). The files are
  served by the site and pinned by sha256 in `scripts/assets.mjs`, like the pose model.
- **Run the network in the kernel crate**: a causal temporal convolution network and two
  per-frame heads (exercise, events), sized in `docs/ml.md` from the derived feature width,
  behind a few more exported C functions, with a TypeScript twin as oracle. Vitest and
  `cargo test` hold both to the golden vectors. No dependency is added (ADR 0003 stands).
- **Record landmarks only with consent, only on the device.** A recorder in the app, off by
  default, keeps landmarks, visibility and timestamps (never frames) in IndexedDB under a
  `*_KEY` constant so the privacy page's derived storage table lists it, and lets them leave
  only as a file the person exports. Recordings are personal data and are never committed.
- **Measure before adopting.** `scripts/ml/evaluate.mjs` runs the rules and the model through
  one harness and writes `ml/results.json`; the metrics region of `docs/ml.md` is rendered from
  it. A model replaces the rules for one exercise only when, on the recorded test split, its
  count error is lower and its false-count rate is not higher. Until then it runs in shadow
  mode beside the rules.

## Alternatives rejected

- **Axon → `axon_onnx` → onnxruntime-web.** The exporter does not resolve, compile or export
  with any current Axon (above), and the runtime is megabytes of WebAssembly for a network
  measured in kilobytes. Revisit only if `axon_onnx` releases a version that exports this
  network and the runtime cost is justified by a model the kernel cannot run.
- **A Rust ONNX runtime (tract) in the kernel.** Breaks ADR 0003's dependency-free crate and
  still needs the broken exporter.
- **Nx on a server for opt-in analysis of recorded sessions.** Uploading landmark sequences
  breaks the product's promise and rule `project.user-data-stays-local`, needs a host and
  accounts the static site does not have, and fails offline. Nx stays on the trainer's own
  machine, reading files the owner exported.
- **Training in the private umbrella.** Its Nx is a major version behind, a public repository
  cannot depend on or name it, and the weights must be reproducible from this repository.
- **TensorFlow.js or PyTorch for training.** The owner asked for Axon and Nx, and the
  toolchain would add a second ecosystem for the same few layers.
- **Bumblebee.** It serves pretrained transformer models; no pretrained model fits counting
  repetitions from 33 landmarks, and none is needed at this size.

## Consequences

- Slices, each its own pull request with its tests: the athlete's event export and the
  synthetic manifest with the rules' baseline; the recorder with consent and end-to-end tests;
  the `ml/` project and its exporter; inference in the kernel with its equivalence test and
  shadow mode; the first recorded measurement.
- CI gains an Elixir job for `ml/` that tests the exporter and the golden vectors and never
  trains; training is a deliberate act committed with the manifest hash it used.
- Until a recorded measurement exists, no accuracy is claimed for the rules or the model, and
  this decision stays proposed. It becomes accepted, or is withdrawn, with the numbers of
  `ml/results.json`.
- See `docs/ml.md` for the pipeline, the derived corpus, feature and network tables, and the
  metric definitions.
