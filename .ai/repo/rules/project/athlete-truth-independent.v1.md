---
id: project.athlete-truth-independent
version: 1
kind: rule
title: The synthetic athlete's truth never comes from the code it judges
description: The Synthetic Athlete Engine (src/athlete) knows what the athlete did by construction; it imports nothing of the analysis, keeps the observer the only place where landmarks are corrupted, holds the demo facade to the athlete it replaced, and its committed scenarios are written by the builders, never by hand to make a test pass.
statement: Never import a recogniser, the coach, src/replay, the UI or the browser into src/athlete (vector arithmetic from src/analysis/geometry.ts and the landmark table of src/vision/types.ts are the only outside imports); corrupt landmarks only in the observer, never in the ground truth; keep every named motion, drill and programme of src/demo/synth.ts equal to the frozen legacy oracle within 1e-9 unless a documented change says otherwise; version the scenario format (boxer.scenario/v1) and the engine (ENGINE_VERSION) when their meaning changes; regenerate a committed scenario only from its builder, and never to turn a red test green.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [testing, synthetic, determinism, recognition]
---

# Rationale

A recogniser tested on movement that the recogniser itself labelled proves nothing. The engine
exists so that the truth is known independently of BoxER's analysis (docs/athlete.md): the
scenario says what happens, the engine computes it, a simulated camera corrupts it, and only then
does the coach see it. If the truth ever borrowed from the analysis, or the camera's noise leaked
into the truth, every synthetic result would be circular.

# Required behaviour

- `src/athlete/` imports only its own modules, the vector arithmetic of
  `src/analysis/geometry.ts` and the landmark table of `src/vision/types.ts`.
- The ground truth (`sample`) is pure and random-access; noise, occlusion, dropout and cropping
  happen in `observe` only.
- The demo facade (`src/demo/synth.ts`) matches the frozen legacy athlete
  (`tests/unit/legacy-synth.ts`) within 1e-9; a deliberate difference is named in the test and
  in docs/athlete.md.
- A scenario or engine change that alters what a stored scenario means bumps its version.
- `tests/fixtures/scenarios/*.json` are written by the builders in the test that checks them
  (`UPDATE_SCENARIOS=1`), and a regeneration is reviewed as a change of behaviour.

# Failure behaviour

The unit gate fails: Scenario G of `tests/unit/athlete.test.ts` refuses any other import,
Scenario D a corrupted truth, `tests/unit/athlete-compat.test.ts` a drift of the demo athlete,
and `tests/unit/athlete-replay.test.ts` a committed scenario the builders no longer write.

# Verification

`yarn test` (the gate `unit` of `.ai/repo/ci/gates.yaml`).
