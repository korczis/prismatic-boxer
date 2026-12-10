---
id: project.input-gated
version: 1
kind: rule
title: Unreliable input counts nothing
description: The quality gate in front of the analysers holds back reps only where the count would be wrong and cues where the advice would be, and its frame-rate limits follow from the replayed corpus: reps pause only below the rate where the corpus starts inventing counts.
statement: Feed every exercise analyser of the coach through `QualityGate` (src/analysis/gate.ts), take an exercise's key joints only from `NEEDS` (src/vision/framing.ts), and change a frame-rate limit only together with the measured table it follows from.
status: active
class: blocking
depends_on: [project.new-code-tested@1]
tags: [recognition, quality, testing]
---

# Rationale

Unreliable input counted and corrected reps nobody did (roadmap R04, issue I007). No real person has
been measured, so the gate must not switch off counting that works. A hand-typed
limit drifts from what the analysers can read; one held to the replay does not.

# Required behaviour

- A new exercise gets its `NEEDS` row and both rate limits, and the gate's replay cases cover it.
- Reps pause only where the count without the gate would be wrong; where only the advice would be,
  only the cues pause. `NEEDS` says which joints the count reads.
- While counting is paused the coach adds no rep and no cue, and prompts at most once in
  `PROMPT_EVERY`.
- The gate holds back fewer than 2 % of true reps on clean traces, and in every replay that counts
  right without it with up to 5 cm of noise, the feet hidden (push-ups) or the far shoulder hidden
  (shadowboxing).

# Failure behaviour

`yarn test` fails in `tests/unit/gate.test.ts`; `node scripts/readme.mjs --check` fails when the
table in `docs/recognition.md` is stale.

# Verification

`tests/unit/gate.test.ts` and, in a real browser, `tests/e2e/quality-gate.spec.ts`.
