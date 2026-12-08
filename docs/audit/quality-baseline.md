# BoxER quality baseline

**Baseline revision:** `06962a446ef504b50b36352a7ed1a9236ae39286`
**Date:** 2026-12-07
**Dataset class:** deterministic synthetic and software integration only; no human accuracy result.

A record of the baseline, kept as measured: its numbers and scores describe `06962a4`, not later
`main`. Which findings `main` and PR #14 have since addressed is in the
[risk register](risk-register.md).

## Reproducible checks and measurements

| Check | Command / evidence | Result | Interpretation |
| --- | --- | --- | --- |
| Unit suite with V8 coverage | `yarn test --coverage` | All unit tests passed. 57.48% line, 57.11% statement, 52.31% branch, 52.66% function coverage over all measured source. | Aggregate repository coverage is not recognition accuracy; project gate checks changed executable lines separately. |
| Rust/WASM artifact equivalence | `yarn test tests/unit/kernel-wasm.test.ts --silent=false` | Passed; artifact present; TS/WASM output equivalence checked on 300 jittered poses with worst coordinate error under 1e-4 and joint-angle tolerance under 1e-3. | Tests the locally built artifact through its wrapper against the TS implementation; local Rust build/tests were not rerun due repository disk floor. |
| Kernel microbenchmark | Same command; existing test loops 10,000 frames over 200 pre-generated jittered poses in Node with `process.hrtime.bigint()`. | WASM 3,471 ns/frame; TypeScript 3,679 ns/frame in this run. | A single short Node run; ~5.6% lower observed time for WASM in this sample. Not a stable benchmark, not detector/inference, and not browser/device performance. |
| Runtime/toolchain | `node --version`, `yarn --version`, `rustc --version`, `cargo --version` | Node v22.20.7; Yarn 1.22.22; rustc 1.90.0; cargo 1.90.0. | macOS runner/workstation context; no device model/CPU description was captured. |
| Available disk / Rust restriction | `df -h .`; `.ai/repo/knowledge/curated/disk-floors.md` | 37 GiB free; local Rust build floor 38 GiB and cargo test/pre-push floor 45 GiB. | Rust tests/build were intentionally not run locally; exact baseline commit had CI Rust/Pages verification evidence from the prior task. |
| Production publication | Prior recorded Pages run `47710223401`; `node scripts/gates/published.mjs` passed on baseline revision. | CI, Deploy and Verify production succeeded; live revision matched `06962a44`. | Applies only to baseline `main` commit; this feature branch has not been published. |
| Full project verification | `yarn verify` | Passed on the clean baseline revision in the isolated worktree: typecheck, unit coverage, production build, desktop/mobile browser tests, changed-line coverage, static gates and derived docs. The browser runner printed repeated Monocart “added coverage data” warnings; it still produced coverage and the gate passed. | This validates software integration at the baseline revision; it does not establish human recognition accuracy. |

## First before/after regression

| Case | Before | After | Scope of conclusion |
| --- | --- | --- | --- |
| Continuous push-up descent to bottom, one missing-pose interval, then return to top | Regression failed: a complete repetition was emitted despite no observed ascent through the gap. | The same regression passes: the active phase resets at the gap and no complete repetition is emitted. Existing continuous synthetic analysis and Coach tests pass. | One deterministic synthetic counterexample is fixed. This is not a measured real-world false-positive reduction; a brief loss can now conservatively discard a rep in progress. |

The recognized synthetic expectations in [`tests/unit/analysis.test.ts`](../../tests/unit/analysis.test.ts) include ten continuous push-ups in 20 s, circle direction/count cases, and a four-punch synthetic sequence (`left:straight`, `right:straight`, `left:hook`, `right:uppercut`). [`tests/unit/coach.test.ts`](../../tests/unit/coach.test.ts) checks generated sessions and counts. These are deterministic regression examples, **not** precision/recall, false-positive rates, confidence calibration, or human-performance estimates. No confusion matrix or statistically meaningful interval can be computed without independently labelled cases.

## 0–10 assessment

Scale: 0 = absent or unusable; 5 = coherent partial implementation with material gaps; 10 = independently reproducible evidence meets the user’s stated contract. Scores below are provisional engineering assessments from the baseline source and available tests, not independent certification. Empirical recognition categories remain **unverified** rather than receiving a score.

| Dimension | Baseline score | Evidence and limitation |
| --- | ---: | --- |
| Recognition correctness | **Unverified** | Synthetic expected cases pass; no held-out human-labelled set, confusion matrix, precision/recall, or counting error against human ground truth. |
| Robustness | **4/10 (provisional)** | Upper-body/no-hip tests exist, but confidence defaults to 1 and push-up state survives missing/non-plank frames; occlusion and irregular-time adversaries are sparse. |
| Scientific validation | **2/10 (provisional)** | Reproducible synthetic test harness and kernel microbenchmark exist; no consented annotations, subject split, or real-world evaluation. |
| Architecture | **7/10 (provisional)** | Clear source/analysis/workout/store boundaries; Rust kernel has TS oracle/fallback and deterministic interfaces. Current pose and event contracts lack explicit quality/epistemic states. |
| Performance | **Unverified** | One small Node WASM/TS microbenchmark only. No detector, browser pipeline, phone, memory, or latency percentile evidence. |
| UX | **5/10 (provisional)** | Camera errors and training flows exist with demo fallback, but binary presence status mislabels insufficient pose quality and no live confidence/diagnostic layers exist. No field usability study. |
| Accessibility | **Unverified** | Desktop/mobile Chromium coverage exists; no complete assistive-technology, reduced-motion, contrast audit, or glove usability evaluation was run in this baseline. |
| Privacy | **7/10 (provisional)** | Local processing/storage is an enforced repository contract with static gate; human security/privacy audit and full dependency/asset license inventory are not evidenced here. |
| Test quality | **6/10 (provisional)** | Deterministic analyzer, kernel equivalence, broad UI tests and changed-line coverage gate; synthetic closed-world limitation and aggregate source coverage do not establish recognition quality. |
| Maintainability | **7/10 (provisional)** | Small domain modules, documented constants, CI, ADRs and generated docs; no trend/maintenance study. Existing feature records include a product-schema warning in `.ai/repo/features/wasm-kernel.md` (`beta` is outside the accepted status enum), unrelated to the audit baseline. |
| Product usefulness | **Unverified** | App can run camera-free demos and record workouts, but sustained usefulness and trust among real trainees/coaches have not been measured. |

No category is scored 10. Several important dimensions are unverified because the required independent or hardware evidence does not exist in this baseline.

## Baseline acceptance and comparison protocol

- Use commit `06962a446ef504b50b36352a7ed1a9236ae39286` as the pre-change baseline.
- Preserve current analyzer expected sequences as regression tests; do not use synthetic cases as human-performance claims.
- For changed recognition code, compare exact event streams/counts and add the adversarial case that motivated the change.
- For later evaluation tooling, report synthetic and consented human datasets separately, with schema/version/split and subject-disjoint membership.
- For performance changes, identify browser/runtime/hardware, warm-up, sample count and p50/p95/p99; do not compare this Node microbenchmark as if it were camera latency.
- For deployed completion, use the repository publication gate only after all CI and production browser gates pass.

## See also

- [Audit entry point](README.md): baseline, corrections and boundaries.
- [Technical assessment](technical-assessment.md): system contracts and audit summary.
- [Risk register](risk-register.md): actionable findings and testable acceptance criteria.
- [WASM kernel](../wasm.md): historical kernel benchmark methodology.
- [Testing](../testing.md): reproducible test and deployment commands.
