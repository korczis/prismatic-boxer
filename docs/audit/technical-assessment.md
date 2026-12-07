# BoxER technical assessment

**Audit baseline:** [`06962a4`](https://github.com/korczis/prismatic-boxer/commit/06962a446ef504b50b36352a7ed1a9236ae39286),
2026-12-07.
**Re-checked against:** `main` at [`093c6ef`](https://github.com/korczis/prismatic-boxer/commit/093c6effa256ebb983137fe6da62662c16b97bfe)
with this branch's corrections applied.
**Scope:** browser pose acquisition, analysis, synthetic replay, the Rust/WebAssembly kernel,
workout and session persistence, user diagnostics, tests, CI and publication contracts.

## Executive assessment

BoxER is a coherent, browser-local prototype with unusually strong deterministic engineering
foundations for a small exercise tracker: the camera path, the synthetic source, the analysis,
the workout runner, the journal and the kernel are separated; the Rust kernel has a TypeScript
twin and oracle; CI exercises the unit and browser paths; and the published revision is checked
against the tested commit.

The system has **not demonstrated real-world movement recognition accuracy**. The recogniser
tests run the same deterministic kinematic athlete as the demo, with hand-authored expected
outcomes. There is no human-labelled pose/video dataset or subject-disjoint evaluation in the
repository, so the recogniser's validity outside those synthetic cases is unknown.

At the baseline the most consequential confirmed gaps were: a missing landmark confidence read
as full visibility; push-up phase surviving missing or non-plank observations; and punch
decisions exposing only a class and a count. This branch corrects the first two; `main` has since
added technique grades that abstain on a weak signal, but the punch count still cannot abstain.

## System and integration contracts

- [`src/vision/source.ts`](../../src/vision/source.ts) defines the common source contract: a
  nullable pose, an optional video, and the frame's time on the source's own clock.
- [`src/vision/pose.ts`](../../src/vision/pose.ts) maps the first MediaPipe pose and tries the GPU
  before the CPU. It checks only that both landmark arrays are non-empty.
- [`src/vision/camera.ts`](../../src/vision/camera.ts) opens a single-pose detector, stamps frames
  on the stream's clock (`FrameClock`, spaced as the camera spaced them), keeps timestamps strictly
  increasing, skips while a detection runs, records each detection's duration (`detectMs`) and
  exposes a rounded detections-per-second counter.
- [`src/kernel/index.ts`](../../src/kernel/index.ts) and
  [`crates/kernel/src/lib.rs`](../../crates/kernel/src/lib.rs) implement a One Euro filter and a
  joint-angle table; [`src/kernel/biomech.ts`](../../src/kernel/biomech.ts) and
  [`crates/kernel/src/biomech.rs`](../../crates/kernel/src/biomech.rs) the biomechanics (speeds,
  accelerations, energy, sway). Each Rust part has a TypeScript twin as fallback and oracle.
- [`src/analysis/`](../../src/analysis/) runs the push-up, arm-circle and shadowboxing analysers;
  shadowboxing adds defence, stance, combinations and technique grading, and
  [`quality.ts`](../../src/analysis/quality.ts) withholds a technique score on a weak signal.
  [`coach.ts`](../../src/analysis/coach.ts) runs all three on each frame and picks one exercise
  by ordered heuristics.
- [`src/demo/synth.ts`](../../src/demo/synth.ts) is both the camera-free demo and the source of
  most analyser test movements.
- [`src/workout/runner.ts`](../../src/workout/runner.ts) owns the timer and routine state.
  [`src/store/journal.ts`](../../src/store/journal.ts) keeps the journal in local storage; saving
  is idempotent by record id and content hash.
- [`src/ui/train.ts`](../../src/ui/train.ts) owns the training view, its presence badge and its
  signal meter; [`src/biomech/`](../../src/biomech/) draws the overlay, the live charts and the
  hints that say why nothing counts. The overlay mirrors image X for the camera preview; the
  analysis uses the model's landmark side labels and world coordinates.
- [`project.user-data-stays-local`](../../.ai/repo/rules/project/user-data-stays-local.v1.md)
  and [`docs/privacy.md`](../privacy.md) define local processing and persistence.
  [`project.new-code-tested`](../../.ai/repo/rules/project/new-code-tested.v1.md) requires changed
  source lines to run under Vitest or the browser suite.
  [`project.production-verified`](../../.ai/repo/rules/project/production-verified.v1.md) defines
  deployed completion.

The public app is static, the source declares MIT, CI builds the Rust/WebAssembly kernel and
tests the UI in Chromium, and Pages runs a production browser check after deployment. No
dependency-wide licence inventory exists; the licensing of the bundled model and runtime remains
to be verified separately.

## Coordinate and observation assumptions

[`src/vision/types.ts`](../../src/vision/types.ts) documents image coordinates as normalised frame
coordinates with Y down, and world landmarks as metre-like coordinates around the hips with
camera-oriented axes. `drawPose` mirrors only the displayed image X. The analysis labels sides by
the model's anatomical labels; lead/rear comes from a stance read from depth
([`stance.ts`](../../src/analysis/stance.ts)), experimental by its own note.

The analysers use the confidence of the `world` landmarks. With this branch,
[`visibility()`](../../src/analysis/geometry.ts) reads a missing or non-finite confidence, or a
non-finite coordinate, as 0; at the baseline it read a missing confidence as 1. The biomechanics
kernel still reads a non-finite confidence of a placed joint as 1. Presence needs at least one
shoulder at the threshold, which supports upper-body boxing with the hips out of the crop, but
the single `present` boolean conflates person presence with pose usability: the badge reads
“Nikdo v záběru” even when a person is in view with weak shoulders. The biomechanics hints and
the framing guide do name the missing joints.

Push-up geometry uses world-space joint angles and an image-space sag/pike sign. Circle and punch
geometry use world-space distances and planes. No coordinate-frame validity or side-confidence
object travels with the pose.

## Findings

Evidence, reproduction, corrections and acceptance criteria are in the
[risk register](risk-register.md):

1. A missing `visibility` read as confidence 1 (R-01): corrected on this branch for counting,
   framing, guide shots and the overlay; the biomechanics kernel remains.
2. Push-up state survived an absent frame or a non-plank torso, so a later top pose could
   complete a cycle across the gap (R-02): corrected on this branch.
3. Punch events have no unknown/abstention, input quality, evidence or reason codes (R-03):
   technique grades now abstain on `main`; counts do not.
4. Automatic exercise selection is fixed-priority logic; a raised guard alone is shadowboxing
   evidence after the hold, and torso tilt wins first (R-04).
5. The presence badge is a binary shoulder threshold (R-05): partly mitigated by the hints.
6. Camera `fps` is detections per second (R-06): `main` adds stream-clock timing, detection
   duration and a p95 pose latency; skipped frames and render time are still unmeasured.

These are verified from the code and the existing tests. Any claim that one of them causes a
particular frequency of real-user false counts remains unverified until replay or consented human
data exists.

## Hypotheses requiring replay or human evidence

- A whole-arm dropout may still join an arm-circle turn across a gap longer than `BRIDGE_MS`
  (register H-01).
- Waving, face scratching, adjusting glasses, a bent guard, partial or slow punches may be
  confused with punch classes; no adversarial human movement fixture establishes the frequency.
- `toPoseFrame` does not enforce equal 33-landmark arrays; a malformed or custom result can reach
  array indexing.
- Detector and render performance, memory growth, GPU-to-CPU fallback cost and phone performance
  are unmeasured beyond the in-app signal meter and a Node kernel microbenchmark.
- Accessibility has broad browser coverage but no assistive-technology or in-training field
  evaluation.
- The licences and attribution of every model and runtime asset are not summarised by a
  checked-in SBOM or licence report.

## Acceptance criteria of the audit

- Record the exact baseline revision and reproducible commands and results without writing a
  changing test count into derived docs.
- Separate verified code-path gaps from claims that need adversarial replay or human validation.
- Mark empirical categories unverified where no suitable data exists.
- Do not claim publication for a feature branch.

## See also

- [Audit entry point](README.md): baseline, corrections and boundaries.
- [Risk register](risk-register.md): finding-level evidence and acceptance criteria.
- [Quality baseline](quality-baseline.md): baseline measurements and category scores.
- [Recognition rules](../recognition.md): the documented analyser heuristics.
- [Testing](../testing.md): the test and CI contracts.
- [AI supervision](../ai.md): repository governance and completion rules.
