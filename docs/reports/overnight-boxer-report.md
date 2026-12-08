# Prismatic BoxER — engineering progress report

**Status:** partial, evidence-backed implementation; not a release report.
**Report date:** 2026-12-08.
**Baseline:** [`06962a4`](https://github.com/korczis/prismatic-boxer/commit/06962a446ef504b50b36352a7ed1a9236ae39286).
**Current work base:** `721ae55c` (current `origin/main` after the final rebase).
**Replay metrics change:** [`1813022`](https://github.com/korczis/prismatic-boxer/commit/1813022ce43068297fd0726ca987d0a0173b092c) on the isolated `boxer-validation-lab` branch.
**Production deployment:** unchanged by this work; no deployment was attempted.

## Executive assessment

BoxER already has deterministic landmark replay through its production `Coach`, synthetic
fixtures, and a replay regression gate. The initial forensic audit found two reproducible
counting/quality defects. Both were fixed and merged in [PR #14](https://github.com/korczis/prismatic-boxer/pull/14): push-up phase no longer survives tracking loss, and absent or malformed landmark confidence no longer means full visibility. Occluded wrists also make guard state unknown instead of producing a guard-down diagnosis.

This follow-up improves interpretation of the existing replay metrics. Empty exercise classes now
report `n/a` rather than a misleading 100%, count-based F1 is reported, and false starts are
explicitly reported as sessions per minute of labelled idle. The current trace schema contains
aggregate exercise counts, so it cannot produce event-level punch confusion matrices or timing
error. The perfect synthetic results below validate generator-to-analyser consistency only;
real-person recognition remains **unvalidated**.

The custom-definition CLI now formats nullable precision, recall and F1 safely. A smoke run of its
default sequence exposed a separate synthetic limitation: four push-ups were counted, but only one
of two labelled arm circles was counted (F1 0.6667). The command returned success because this
mode's existing acceptance condition checks that arm-circle activity is detected, not that both
circles are counted. The standard committed trace baseline does not cover this transition sequence;
this result is disclosed here rather than folded into the standard trace totals.

## Initial state and merged corrections

- The clean initial revision was `06962a446ef504b50b36352a7ed1a9236ae39286`. Its full `yarn verify`
  passed: TypeScript, unit coverage, build, browser tests, changed-line coverage, offline gates,
  and derived documentation.
- Initial unit coverage was 172 tests in 12 files; 57.48% lines, 57.11% statements, 52.31% branches,
  and 52.66% functions.
- A single 10,000-frame kernel microbenchmark measured 3,471 ns/frame WASM and 3,679 ns/frame
  TypeScript. It is an indicative Node microbenchmark, not model inference or camera-to-UI latency.
- `0a663f3` resets push-up transient state across missing/non-plank observations and unobservable
  counting arms. Its regression was observed failing before the fix with one phantom repetition.
- `24c5222` treats missing/non-finite visibility and non-finite coordinates as unseen, prevents
  counting push-ups from occluded arms, and reports shadowbox guard as unknown during relevant
  occlusion. These commits are in merged PR #14.

## Replay metric change in this worktree

`src/replay/score.ts` now reports count-based TP, FP, FN, precision, recall and F1. Metrics with no
denominator are `null`; F1 is `null` when the trace has neither labels nor predictions for that
exercise. A reviewed baseline regeneration sets unsupported empty-class recall values to `null`.
The console and generated replay page show these as `n/a` / `—`.

The session-level false-start rate is calculated as false-start sessions divided by labelled idle
minutes. This is **not** an event-level false-positive-per-minute measure. The replay labels do not
say when each repetition or punch happened, or its punch class; a confusion matrix and event-time
error would require a richer, independently annotated schema.

## Measured synthetic replay

Command: `yarn replay` on the checked-in `demo` and `squats` traces.

| Trace | Exercise | Labelled | Counted | Precision | Recall | F1 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| demo | arm circles | 16 | 16 | 1.0000 | 1.0000 | 1.0000 |
| demo | push-ups | 6 | 6 | 1.0000 | 1.0000 | 1.0000 |
| demo | shadowboxing | 20 | 20 | 1.0000 | 1.0000 | 1.0000 |
| body | lunges | 4 | 4 | 1.0000 | 1.0000 | 1.0000 |
| body | jumping jacks | 8 | 8 | 1.0000 | 1.0000 | 1.0000 |
| body | plank seconds | 10 | 9 | 1.0000 | 0.9000 | 0.9474 |
| squats | push-ups | 3 | 3 | 1.0000 | 1.0000 | 1.0000 |
| squats | squats | 6 | 6 | 1.0000 | 1.0000 | 1.0000 |

The remaining exercise/trace combinations have no labels and no predictions, and now show `n/a`.
Across the positive labels, the three synthetic traces labelled 73 aggregate counts and the coach
counted 72: one short plank interval remains a miss. Aggregate micro-F1 is 0.9931; the body trace's
plank F1 is 0.9474. It reported no false-start sessions in 1.25 minutes of labelled idle (0.00
session starts per negative minute). The demo athlete supplies both generated landmarks and much
of the expected truth, so these numbers must not be presented as human accuracy.

## Verification

| Check | Result |
| --- | --- |
| `yarn install --frozen-lockfile` | **Passed:** restored dependencies from the committed lockfile; no lockfile changes. |
| `yarn test --coverage` (before the final rebase, base `283b960`) | **Not green:** 982 passed, 1 skipped, 6 failed. Five WASM tests cannot run because `public/wasm/boxer_kernel.wasm` is absent. A separate `viz3d` color-scale expectation fails at `tests/unit/viz3d.test.ts:625`; this is outside the replay change and was not modified. |
| Focused replay and derived-page tests | **Passed:** 54 tests in 2 files, including nullable metric formatting. |
| `yarn typecheck` | **Passed** after restoring the locked `three` dependency. |
| `yarn replay` | **Passed:** deterministic checked-in traces hold their regression baseline. |
| `COVERAGE_BASE=origin/main node scripts/coverage.mjs --no-e2e` | **Passed:** 35 changed executable source lines covered, 0 exemptions. |
| `node scripts/readme.mjs --check` | **Passed:** 105 derived files current, 8 rasters present, relative links resolve. |
| `node scripts/gates/run.mjs --ci` | **Passed:** Flowbite, local-only, static-head/mobile-first, claims, NDA and SemVer gates. |
| Rust tests, WASM rebuild, production build and browser E2E after this change | **Not run:** available disk remained below the repository's 35 GiB build floor. The missing local WASM artifact was not worked around. |

The focused checks establish the changed metric behavior. They do not replace the full CI workflow.

## Human validation, privacy and performance

- **Human recognition validation:** not available. There is no consented, independently annotated,
  subject-disjoint camera dataset in the repository.
- **Calibration:** not available. The score is a deterministic count metric, not a probability.
- **Latency/memory/FPS:** not measured in this phase. The old kernel microbenchmark is not comparable
  to detector or end-to-end performance.
- **Privacy:** current traces contain landmarks, not images. Human landmarks remain personal data;
  no camera recording was collected or uploaded for this work.
- **Deployment:** not attempted. Production remains governed by the existing `main`/Pages release
  workflow; this report does not verify the current live revision.

## Remaining risks and next work

1. Define consented annotation metadata and per-event labels (punch start/peak/recovery, class,
   hand, repetition boundaries, unknown), then collect a subject-disjoint human validation set.
2. Obtain full CI evidence for the push-up/confidence fixes and this metric change: Rust tests,
   rebuilt WASM, full unit/E2E coverage and build. Local disk policy currently prevents this.
3. Separate person presence, pose availability and exercise-specific observability in user-facing
   diagnostics; the current presence badge remains a boolean proxy.
4. Investigate the observed `viz3d` color-scale test mismatch on the shared base, then rebuild and
   run the Rust/WASM and browser gates on a host meeting the repository's disk requirements.
5. Add the custom push-up-to-circles transition to the committed replay corpus and decide whether
   its success contract should require exact circle count; the current smoke mode only requires
   detection of the following activity.

No 10/10 score is warranted. Synthetic regression coverage is useful, but recognition correctness,
real-world robustness, calibration and representative-device performance remain unverified.

## Source records

- [Reliability audit](../audit/README.md)
- [Risk register](../audit/risk-register.md)
- [Quality baseline](../audit/quality-baseline.md)
- [Replay schema and metrics](../replay.md)
- [PR #14 with the merged recognition corrections](https://github.com/korczis/prismatic-boxer/pull/14)
- [Draft PR #86 for the replay metrics change](https://github.com/korczis/prismatic-boxer/pull/86)
