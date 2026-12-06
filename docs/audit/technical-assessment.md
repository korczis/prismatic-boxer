# BoxER technical assessment — forensic baseline

**Status:** M1 audit complete

**Baseline revision:** [`06962a446ef504b50b36352a7ed1a9236ae39286`](https://github.com/korczis/prismatic-boxer/commit/06962a446ef504b50b36352a7ed1a9236ae39286)

**Assessment date:** 2026-12-07
**Scope:** browser pose acquisition, analysis, synthetic replay, Rust/WASM signal kernel, workout/session persistence, user diagnostics, tests, CI and publication contracts.

## Executive assessment

BoxER is a coherent, browser-local prototype with unusually strong deterministic engineering foundations for a small exercise tracker: the camera path, synthetic source, analysis, workout runner, journal and kernel are separated; the Rust kernel has a TypeScript oracle; CI exercises unit and browser paths; and the published revision is checked against the tested commit. These properties make the system inspectable and changeable.

The system has **not demonstrated real-world movement recognition accuracy**. The available recognizer tests run the same deterministic kinematic athlete used by the demo and use hand-authored expected outcomes. There is no human-labelled pose/video dataset or subject-disjoint evaluation result in the repository. Therefore the recognizer's validity outside those synthetic cases is unknown.

The most consequential confirmed implementation gaps are: missing landmark visibility is interpreted as perfect visibility; push-up phase state survives missing or non-plank observations; and punch decisions expose only a class/count without evidence quality or an abstention result. These are bounded candidates for small follow-up milestones, not grounds for claiming measured accuracy improvement.

## System and integration contracts

- [`src/vision/source.ts`](../../src/vision/source.ts) defines the common source contract: a pose (nullable), optional video, and source-clock timestamp.
- [`src/vision/pose.ts`](../../src/vision/pose.ts) maps the first MediaPipe pose and tries GPU before CPU. It currently only checks that both landmark arrays are nonempty.
- [`src/vision/camera.ts`](../../src/vision/camera.ts) opens a single-pose detector, timestamps calls using `performance.now()`, enforces strictly increasing timestamps, skips while inference is busy, and exposes a rounded detections-per-second counter.
- [`src/kernel/index.ts`](../../src/kernel/index.ts) and [`crates/kernel/src/lib.rs`](../../crates/kernel/src/lib.rs) implement a One Euro filter and joint-angle table with a TS fallback/oracle. The camera smooths non-null poses before handing them to the analysis layer.
- [`src/analysis/`](../../src/analysis/) runs push-up, arm-circle and shadowboxing analyzers. [`src/analysis/coach.ts`](../../src/analysis/coach.ts) runs all three on each frame and selects one exercise by ordered heuristics.
- [`src/demo/synth.ts`](../../src/demo/synth.ts) is both the camera-free demo and the source of most analyzer test movements.
- [`src/workout/runner.ts`](../../src/workout/runner.ts) owns the timer/routine state. [`src/store/journal.ts`](../../src/store/journal.ts) stores journal data in local storage and makes repeated saves idempotent by run identity/content hash.
- [`src/ui/train.ts`](../../src/ui/train.ts) owns the training view and renders presence and detection status. The pose overlay mirrors image X for the camera preview; analysis uses the model's landmark side labels and world coordinates.
- [`project.user-data-stays-local`](../../.ai/repo/rules/project/user-data-stays-local.v1.md) and [`docs/privacy.md`](../privacy.md) define local processing and persistence. [`project.new-code-tested`](../../.ai/repo/rules/project/new-code-tested.v1.md) requires changed source lines to run under Vitest and browser coverage. [`project.production-verified`](../../.ai/repo/rules/project/production-verified.v1.md) defines deployed completion.

The public app is static, the source declares MIT, CI builds the Rust/WASM kernel and Chromium tests the UI, and Pages runs a production browser check after deployment. A dependency-wide license inventory was not present in the inspected project artefacts; licensing of bundled model/runtime assets remains to be verified separately.

## Coordinate and observation assumptions

[`src/vision/types.ts`](../../src/vision/types.ts) documents image coordinates as normalized frame coordinates with Y down, and world landmarks as metre-like coordinates centered around the hips with camera-oriented axes. `drawPose` mirrors only the displayed image X. Exercise analysis does not receive a camera-mirror or stance setting, and its `left`/`right` labels are model/anatomical-side labels; it cannot currently promise lead/rear terminology.

The analyzers use confidence from `world` landmarks, but [`visibility()`](../../src/analysis/geometry.ts) defaults absent confidence to `1`. Presence requires at least one shoulder confidence at the threshold. This supports upper-body boxing when hips are outside the crop, but the single `present` boolean conflates person presence with pose usability. A false result is rendered as “Nikdo v záběru” even when a person may be present but the required shoulder landmarks are weak or occluded.

Push-up geometry uses world-space joint angles and image-space sag/pike sign. Circle/punch geometry uses world-space distances and planes. No coordinate-frame validity or anatomical-side confidence object is carried with the pose. The current convention is documented, but its runtime validity is not checked.

## Confirmed findings

Detailed evidence, reproduction procedures, proposed corrections and acceptance criteria are in the [risk register](risk-register.md). The highest-priority confirmed findings are:

1. Missing `visibility` is treated as confidence `1`, potentially allowing incomplete or malformed observations to satisfy analyzer thresholds.
2. Push-up state (`up`/`down`, EMA, minima and rep start) is preserved when a frame is absent or torso is no longer plank-like; a later top pose can complete a cycle despite the intervening unobserved interval.
3. Shadowboxing only emits `straight`, `hook` or `uppercut` punch events; the event contract has no explicit unknown/abstention, input quality, confidence semantics, evidence or reason codes.
4. Automatic exercise selection is fixed-priority logic; guard-up alone is sufficient shadowboxing evidence after the hold interval, and torso tilt takes precedence over other evidence.
5. UI presence status is a binary shoulder-threshold result and cannot explain “person present, joints insufficient”.
6. Camera `fps` is detections per second over accepted inference timestamps; it is not source-camera FPS and does not report inference latency, dropped-frame duration or total UI pipeline latency.

These are verified from code and existing tests. The claim that any one of them causes a particular frequency of real-user false counts remains unverified until replay/consented human data is available.

## Hypotheses requiring replay or human evidence

- Wrist/arm occlusion and left/right crossings may cause stale or implausible circle/punch decisions; current synthetic fixtures do not cover these sequences.
- Wrist waving, face scratching, adjusting glasses, raising a bent guard, and partial/slow punches may be confused with punch classes. No adversarial human movement fixture currently establishes the frequency.
- Reacquisition after a long arm-circle visibility gap may connect stale winding state to a later sample. This code path needs a timestamp/dropout regression fixture before classifying it as a runtime defect.
- `toPoseFrame` does not enforce equal 33-landmark arrays or finite coordinates. The deployed MediaPipe model may always satisfy shape, but malformed/custom results can reach array indexing and geometry without explicit validation.
- Actual detector and render performance, memory growth, GPU-to-CPU fallback cost, and phone performance have not been measured. The kernel-only Node microbenchmark does not represent camera-to-screen latency.
- Accessibility, contrast and glove usability have broad browser coverage but no dedicated assistive-technology or in-training field evaluation result in the baseline.
- The exact licenses/attribution requirements for every model/runtime asset are not summarized by a checked-in SBOM or license report.

## M1 acceptance criteria

- Record the exact baseline revision and reproducible commands/results without writing a changing test count into ordinary derived docs.
- Preserve the current code as a reference point before recognizer changes.
- Inventory verified code-path gaps separately from claims requiring adversarial replay or human validation.
- Document score semantics and mark empirical categories unverified where no suitable data exists.
- Run `majordomus check` before milestone completion; do not claim publication for a feature branch.

## See also

- [Risk register](risk-register.md): finding-level evidence and acceptance criteria.
- [Quality baseline](quality-baseline.md): reproducible baseline measurements and category scores.
- [Recognition rules](../recognition.md): current documented analyzer heuristics.
- [Testing](../testing.md): existing test and CI contracts.
- [AI supervision](../ai.md): repository governance and completion rules.
