# BoxER reliability audit

The entry point of the reliability audit: where it started, what it corrected, and what it still
cannot claim. The findings, their evidence and their acceptance criteria are in the pages linked
below; every source reference there was checked against `main` at
[`093c6ef`](https://github.com/korczis/prismatic-boxer/commit/093c6effa256ebb983137fe6da62662c16b97bfe)
with the corrections of PR #14 applied.

## Initial state

- Audit baseline: [`06962a4`](https://github.com/korczis/prismatic-boxer/commit/06962a446ef504b50b36352a7ed1a9236ae39286).
  The [quality baseline](quality-baseline.md) records what was measured there and is kept as that
  record. `main` has moved since (technique recognition, biomechanics, frame timing); the
  [risk register](risk-register.md) says which findings those changes already address.
- Clean-baseline `yarn verify` passed: types, unit suite, build, desktop/mobile Playwright,
  changed-line coverage, offline gates and derived docs.
- No human-labelled pose/video fixture or subject-disjoint recognition result exists. Real-world
  accuracy is **not available**.

## Corrections merged in PR #14

- **Push-ups across a tracking loss** ([R-02](risk-register.md#r-02--push-up-phase-crosses-unobserved-or-non-plank-intervals)):
  `PushupAnalyzer` abandons the repetition in progress when the pose is missing, no longer
  plank-like, or its counting arm is not seen. A regression reproduced the baseline failure (a
  full rep counted across an unobserved bottom-to-top gap); counting resumes once the pose
  returns, and the reps before the gap are kept. The trade-off is a conservatively lost rep.
- **Unknown landmark confidence** ([R-01](risk-register.md#r-01--missing-or-malformed-landmark-evidence-could-be-accepted-as-visible)):
  a landmark without a finite confidence, or with a non-finite coordinate, is unseen in the
  analysers, the framing guide, the guide shots and the pose overlay. Occluded wrists make the
  guard unknown instead of a guard-down fault.

Every changed line runs under the unit suite (`node scripts/coverage.mjs`); the build, the
WebAssembly kernel and the browser suite run in CI.

## Current boundaries

- The demonstrated corrections are deterministic synthetic counterexamples, not a
  population-level accuracy improvement.
- No calibration dataset supports probability semantics; punch classes are heuristic and a punch
  count cannot abstain.
- Pose quality reaches the presence badge as one boolean; the biomechanics hints and the framing
  guide say more, the badge does not.
- The biomechanics kernel and its TypeScript twin read a missing or non-finite confidence as 0
  since #19 (see R-01).

The replay harness treats an exercise with no labels and no counts as undefined rather than
perfect, and reports count-based F1 and a 95 % Wilson interval on recall; the cited definitions,
the error budget and what a count-based score cannot measure are in
[the replay harness](../replay.md#the-score).

## See also

- [Technical assessment](technical-assessment.md): architecture, contracts and assumptions.
- [Risk register](risk-register.md): finding severities, reproduction and acceptance criteria.
- [Quality baseline](quality-baseline.md): measurements and provisional scores at the baseline.
- [Recognition rules](../recognition.md): the analysers' behaviour.
- [Testing](../testing.md): the repository's verification chain.
