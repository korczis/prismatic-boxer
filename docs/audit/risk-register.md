# BoxER risk register — baseline revision `06962a4`

This register distinguishes **verified** code behavior from **hypotheses** about real-world failure. Severity is impact if the behavior occurs; confidence describes confidence in the finding, not recognition confidence. No frequency estimates are available without human-labelled observations.

## Verified risks

### R-01 — Missing or malformed landmark evidence could be accepted as visible

- **Status / severity / finding confidence:** Corrected and regression-tested / High / High. Current MediaPipe metadata frequency remains unmeasured.
- **User impact:** Before correction, absent/non-finite confidence could be treated as full visibility, and non-finite world coordinates could enter geometry. The occurrence rate in current detector results is not measured.
- **Root cause:** `visibility(l)` previously defaulted missing confidence to `1`; framing had the same fallback. Push-up state could also advance using a model-guessed arm, and guard-down timing treated occluded wrists as a fault.
- **Evidence:** [`geometry.ts`](../../src/analysis/geometry.ts), [`pushups.ts`](../../src/analysis/pushups.ts), [`shadowbox.ts`](../../src/analysis/shadowbox.ts), [`framing.ts`](../../src/vision/framing.ts), and regressions in [`analysis.test.ts`](../../tests/unit/analysis.test.ts) and [`framing.test.ts`](../../tests/unit/framing.test.ts).
- **Reproduction:** Remove confidence from both shoulder landmarks or set their coordinates/confidence to non-finite values; `present()` now rejects them. Hide both push-up arms throughout a synthetic drill; no repetition is counted. Hide both wrists during a guard-down sequence; no guard fault is emitted and the snapshot reports unknown guard state.
- **Correction implemented:** Missing/non-finite confidence and non-finite coordinates now yield zero measurement visibility; framing and guide shot selection no longer assume missing confidence is visible. Push-up tracking resets if the selected arm is not sufficiently observed. Guard state is nullable and occlusion pauses guard-down judgments.
- **Acceptance evidence:** `yarn test --coverage`: 271 passed, 1 skipped; TypeScript typecheck and changed-line coverage pass. This verifies deterministic synthetic/input-contract behavior only; it does not establish how often MediaPipe omits confidence or real-world detection accuracy.

### R-02 — Push-up phase crosses unobserved or non-plank intervals

- **Status / severity / finding confidence:** Verified code behavior / High / High.
- **User impact:** A descent can remain pending while the subject leaves view, loses required joints, or changes posture. A later extended-arm plank observation can increment a full repetition without observed ascent continuity.
- **Root cause:** `PushupAnalyzer.update` returns early at the eligibility check without resetting or suspending `phase`, minima or timing. Completion is then based on `phase === 'down'` followed by an extended elbow.
- **Evidence:** [`pushups.ts:47-50`](../../src/analysis/pushups.ts#L47), [`pushups.ts:54-86`](../../src/analysis/pushups.ts#L54).
- **Reproduction:** Added `does not complete a repetition across a lost-pose interval` to [`analysis.test.ts`](../../tests/unit/analysis.test.ts). It feeds continuous descent to bottom, then `null`, then top observations. Before the fix the test failed with `reps = 1` (expected `0`). After the fix it passes.
- **Correction implemented:** On missing pose or non-plank posture, transient push-up tracking and its EMA reset. Cumulative rep/partial/fault totals remain unchanged. The system conservatively abandons the in-progress repetition; it does not interpolate a completion through the gap.
- **Acceptance evidence:** The red/green regression above is observed; continuous synthetic repetition/fault tests and Coach session tests pass after the change. A brief tracking loss may now discard a real repetition in progress; this false-negative tradeoff is deliberate and should be measured on consented recordings before tuning gap tolerance.

### R-03 — Punch events cannot abstain or explain their evidence

- **Status / severity / finding confidence:** Verified contract limitation / High / High.
- **User impact:** The UI and journal can count a `straight`, `hook` or `uppercut` without communicating ambiguity, input quality, or why that label was selected. Users may infer more technique certainty than the implementation supports.
- **Root cause:** `ShadowboxEvent` represents only a punch class and timestamp/hand, or a fault. Classification is a handful of geometric threshold tests; it emits a punch as soon as the thresholds match.
- **Evidence:** [`shadowbox.ts:6-11`](../../src/analysis/shadowbox.ts#L6), [`shadowbox.ts:82-124`](../../src/analysis/shadowbox.ts#L82), [`shadowbox.ts:127-136`](../../src/analysis/shadowbox.ts#L127).
- **Reproduction:** Type-level inspection shows there is no event variant/field for unknown, abstention, quality, evidence, reasons, algorithm version, or confidence semantics. Existing tests assert exact synthetic class labels in [`analysis.test.ts`](../../tests/unit/analysis.test.ts).
- **Proposed correction:** Introduce a versioned event envelope and internal decision trace; call heuristic values heuristic scores, never probabilities. Add abstention only after tests define observability and evidence thresholds.
- **Acceptance criteria:** Stable serializable schema has explicit unknown/abstained outcomes and documented score semantics; deterministic replay reproduces decision and trace from recorded pose/config; existing journal/session compatibility remains tested; human accuracy remains explicitly unclaimed.

### R-04 — Exercise choice is ordered heuristics, not conflict-resolving evidence

- **Status / severity / finding confidence:** Verified code behavior / Medium / High.
- **User impact:** Simultaneous/ambiguous evidence is silently assigned to push-ups, then circles, then shadowboxing. A stationary raised guard qualifies as shadowboxing evidence; torso tilt wins before other signals.
- **Root cause:** `Coach.evidence` returns from a hard-coded priority sequence. The hold interval stabilizes an already selected label but does not compare evidence strength or expose conflict/unknown reasons.
- **Evidence:** [`coach.ts:168-175`](../../src/analysis/coach.ts#L168), [`coach.ts:7-10`](../../src/analysis/coach.ts#L7), [`coach.ts:103-125`](../../src/analysis/coach.ts#L103).
- **Reproduction:** Feed standing pose with the synthetic raised guard until evidence persists through `DETECT_HOLD`; the shadowboxing snapshot reports guard-up and is accepted by the final evidence branch. The current tests demonstrate stable generated exercises but do not test stationary raised guard as adversarial exercise selection.
- **Proposed correction:** Collect per-exercise evidence with validity/quality, resolve conflicts explicitly, add entry/exit hysteresis and an unknown/idle state. Keep manual/fixed mode available.
- **Acceptance criteria:** Adversarial fixtures cover guard-only, mixed evidence, rapid transitions and loss/recovery; no session opens on weak/conflicting evidence; transition tests show no lost or duplicated actions.

### R-05 — Presence label conflates person presence with analyzable pose

- **Status / severity / finding confidence:** Verified UI/data-contract limitation / Medium / High.
- **User impact:** A person can be physically in frame but fail the shoulder visibility threshold; UI labels this “Nikdo v záběru” (“Nobody in frame”). It cannot explain which exercise-required joints are missing.
- **Root cause:** `present` returns a boolean using array length and one shoulder threshold; `Coach` emits only `present: boolean`; the UI maps `false` to a generic no-person string.
- **Evidence:** [`body.ts:78-82`](../../src/analysis/body.ts#L78), [`coach.ts:28-29`](../../src/analysis/coach.ts#L28), [`train.ts:140-144`](../../src/ui/train.ts#L140).
- **Reproduction:** Provide a frame with valid person landmarks but both shoulder visibility values below 0.5. `present` is false and the training view's false state reads “Nikdo v záběru”. Existing upper-body tests cover visible shoulders with hidden hips, not low-confidence shoulders while a person remains detectable.
- **Proposed correction:** Separate detector person presence, tracking availability, pose usability and exercise-specific observability. Render action-oriented missing-joint guidance when person presence is available.
- **Acceptance criteria:** Chest-up boxing works without hips; missing wrist/shoulder messages identify required landmarks; no generic absence message is used when the detector reports a person but pose quality is insufficient; mobile E2E covers states.

### R-06 — Camera FPS indicator is not an end-to-end performance metric

- **Status / severity / finding confidence:** Verified measurement semantics / Medium / High.
- **User impact:** A stable-looking FPS number cannot reveal long inference calls, source-frame drops, UI stalls, or latency from capture to feedback. Hardware performance claims based on this field would be misleading.
- **Root cause:** `CameraSource.measure` calculates a rounded rate from accepted `performance.now()` timestamps after detection. Busy callbacks are skipped without counting them, and inference/render timings are not recorded.
- **Evidence:** [`camera.ts:171-181`](../../src/vision/camera.ts#L171), [`camera.ts:198-203`](../../src/vision/camera.ts#L198), [`train.ts:181-187`](../../src/ui/train.ts#L181).
- **Reproduction:** The `fps` value is derived only from calls that reached `measure`; it is not based on source callback metadata. Current tests validate this detections-per-second behavior, not end-to-end latency.
- **Proposed correction:** Add bounded diagnostics for callback intervals, skipped/busy frames, inference duration and render/update duration; preserve privacy and avoid telemetry.
- **Acceptance criteria:** A documented benchmark harness reports p50/p95/p99 and drop rates with environment/method; UI names the value as inference/detection rate until source FPS is measured; no camera data leaves the device.

## Hypotheses and unmeasured risks

| ID | Severity | Confidence | User impact / root-cause hypothesis | Evidence and reproduction needed | Proposed correction and acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| H-01 | High | Low | Arm-circle winding might bridge occlusion/reacquisition using stale samples. | `armCircles.ts` returns early when no arms are available; add dropout sequences at several durations and compare event output. No observed real-user failure established. | Reset or re-prime per-side temporal state after a bounded gap; tests ensure no full cycle is inferred across missing evidence. |
| H-02 | High | Low | Waving, face-scratching, glasses adjustment or bent guard may satisfy a punch rule. | Existing generated jab/cross/hook/uppercut only; create independent adversarial trajectories and then consented human annotations. | Require temporally coherent per-hand trajectory and adequate quality; abstain for out-of-distribution motion; report precision/recall on held-out subjects. |
| H-03 | Medium | Medium | Short/rapid hand crossing may pair an observed wrist with the wrong side or alias direction. | Single-person model and no hand-crossing/mirrored-coordinate dataset. Reproduce with transformed and occluded sequences; account for cases where labels become unobservable. | Preserve anatomical labels and mark ambiguity when side evidence is inadequate; test only transformations where label invariance is valid. |
| H-04 | Medium | Medium | Malformed pose output may cause exceptions or nonsensical geometry. | `toPoseFrame` accepts any nonempty arrays; test unequal/short arrays, NaN, Infinity, negative timestamps and invalid confidence. Deployed model behavior remains unknown. | Validate input contract at pose boundary; invalid frames become explicit tracking/quality failures and cannot count events. |
| H-05 | High | High | Synthetic-only evaluation cannot establish validity on new people because generator and recognizer share assumptions. | `synth.ts` drives demo and analyzer tests; repository search found no labelled human recording or annotation manifest. This is a validation gap, not evidence that the generator is wrong. | Keep synthetic metrics separate; define consent-aware, subject-disjoint real-data protocol before any real-world accuracy claim. |
| H-06 | Medium | High | Anatomical left/right may be mistaken for screen-side or lead/rear after mirror/display changes. | Drawing mirrors only image X; analysis uses side labels and has no stance input. Current app may avoid displaying lead/rear terms. | Add explicit camera orientation and stance semantics only with UI contract and tests for anatomical vs display labels. |
| H-07 | Medium | Medium | License/attribution obligations for bundled model/runtime may be incomplete. | App license is MIT; no repository-wide license inventory/SBOM inspected. No violation established. | Inventory direct/transitive dependency and asset licenses, record required notices, and add reproducible check if policy permits. |
| H-08 | Medium | Low | Detector, UI and memory may bottleneck on phone hardware. | Only a Node microbenchmark for the small kernel exists; camera-to-screen, browser GPU/CPU, memory and mobile tests are not measured. | Profile representative available hardware before optimizing; record device/browser/model/delegate and latency percentiles. |

## Prioritization

1. **M2:** push-up discontinuity reset/recovery and missing-confidence/occlusion semantics now have adversarial unit regressions.
2. **M3:** pose quality and versioned event/decision trace contract; correct presence messaging.
3. **M4:** deterministic replay/evaluation harness and synthetic metrics, kept distinct from human validation.
4. **M5:** per-hand boxing and UX work only after evidence contract and independent adversarial sequences exist.
5. Human data collection, license inventory and on-device performance measurement require the corresponding consented data or available hardware/environment; none may be simulated as completed.

## See also

- [Technical assessment](technical-assessment.md): architecture and operating assumptions.
- [Quality baseline](quality-baseline.md): measured starting point and scoring.
- [Recognition rules](../recognition.md): current heuristic semantics.
- [Privacy](../privacy.md): local-data constraint.
