---
id: project.input-gated
version: 1
kind: rule
title: Unreliable input counts nothing
description: The quality gate in front of the analysers holds back reps and cues while a joint the exercise needs is unseen or jumping, or the poses come too slowly, and its frame-rate limits follow from the replayed corpus.
statement: Feed every exercise analyser of the coach through `QualityGate` (src/analysis/gate.ts), take an exercise's key joints only from `NEEDS` (src/vision/framing.ts), and change a frame-rate limit only together with the measured table it follows from.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [recognition, quality, testing]
---

# Rationale

An unreliable joint counted and corrected reps nobody did (roadmap R04, issue I007). A hand-typed
limit drifts from what the analysers can read; one held to the replay does not.

# Required behaviour

- A new exercise gets its `NEEDS` row and both rate limits, and the gate's replay cases cover it.
- While the input is unreliable the coach adds no rep and no cue, and prompts at most once in
  `PROMPT_EVERY`.
- On clean traces the gate holds back fewer than 2 % of true reps.

# Failure behaviour

`yarn test` fails in `tests/unit/gate.test.ts`; `node scripts/readme.mjs --check` fails when the
table in `docs/recognition.md` is stale.

# Verification

`tests/unit/gate.test.ts` and, in a real browser, `tests/e2e/quality-gate.spec.ts`.
