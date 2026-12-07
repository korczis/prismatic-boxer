# BoxER baseline and first verified correction

This is the concise audit entry point requested by the engineering mission. It summarizes the initial revision, reproducible baseline, current change and limits; detailed finding records remain in the linked audit pages.

## Initial state

- Initial revision: [`06962a446ef504b50b36352a7ed1a9236ae39286`](https://github.com/korczis/prismatic-boxer/commit/06962a446ef504b50b36352a7ed1a9236ae39286).
- Isolated branch: `boxer-10-10-audit`.
- Clean-baseline `yarn verify` passed: TypeScript, unit suite, build, desktop/mobile Playwright, changed-source coverage, offline gates and derived docs.
- Rust and WASM kernel were exercised in the exact baseline CI run. A local Rust test/build was not repeated because 37 GiB was available while repository policy requires at least 45 GiB for Rust tests and 38 GiB to start a WASM build.
- The existing Node kernel microbenchmark measured 3,471 ns/frame WASM and 3,679 ns/frame TypeScript in one short run. This does not measure pose inference or camera-to-UI latency.
- No human-labelled pose/video fixture or subject-disjoint recognition result was found. Real-world accuracy is **not available**.

## Implemented correction

`PushupAnalyzer` now abandons transient repetition state when the pose is missing or no longer plank-like. A regression reproduces the baseline failure (the old state machine counted a rep across an unobserved bottom-to-top gap); the corrected implementation emits no complete rep across that gap. Cumulative counts are preserved. The tradeoff is conservative loss of an in-progress rep after tracking loss.

The focused regression, complete analysis/Coach coverage, TypeScript typecheck, unit suite, changed-line coverage and offline gates pass after the change. The new input-quality regressions also prove that missing/non-finite confidence is not treated as visible, push-ups do not count while both arm chains are occluded, and occluded wrists do not trigger a guard-down fault. The full post-change build/browser suite remains pending: free disk is below the repository's 35 GiB build floor, so request branch CI for that evidence.

## Current boundaries

- The demonstrated correction is one deterministic synthetic failure, not a population-level accuracy improvement.
- No calibration dataset supports probability semantics. Existing event classes remain heuristic classifications without explicit abstention.
- Pose quality remains a binary presence proxy; this change adds conservative confidence handling but not a full person/pose/exercise observability state model. MediaPipe's actual missing-confidence rate and human performance remain unmeasured.
- Camera FPS is accepted detector calls per second, not end-to-end latency.
- Feature-branch changes are not deployed; production remains the independently verified baseline revision until repository CI and publication gates complete.

## See also

- [Technical assessment](../audit/technical-assessment.md): architecture, contracts and assumptions.
- [Risk register](../audit/risk-register.md): finding severities, reproduction and acceptance criteria.
- [Quality baseline](../audit/quality-baseline.md): detailed measurements and provisional scoring.
- [Recognition rules](../recognition.md): existing analyzer behavior.
- [Testing](../testing.md): repository verification chain.
