# BoxER risk register

Found at the audit baseline `06962a4`; every status, file and line below was re-checked against
`main` at `093c6ef` with the corrections of PR #14 applied; links to a line are permalinks to
that commit, so they show the code the finding describes. The register separates **verified**
code behaviour from **hypotheses** about real-world failure. Severity is the impact if the
behaviour occurs; confidence is confidence in the finding, not recognition confidence. No
frequency estimate exists without human-labelled observations.

## Verified risks

### R-01 — Missing or malformed landmark evidence could be accepted as visible

- **Status / severity / finding confidence:** Corrected in PR #14 and regression-tested /
  High / High. How often MediaPipe omits a confidence is unmeasured.
- **User impact:** Before the correction, an absent or non-finite confidence counted as full
  visibility, and non-finite world coordinates could enter the geometry.
- **Root cause:** `visibility(l)` defaulted a missing confidence to `1`; the framing guide and the
  guide shots had the same fallback. Push-up state could advance from a model-guessed arm, and
  the guard timer treated occluded wrists as a dropped guard.
- **Evidence:** [`geometry.ts:40-47`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/geometry.ts#L40-L47),
  [`pushups.ts:52-58`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/pushups.ts#L52-L58),
  [`shadowbox.ts:342-366`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/shadowbox.ts#L342-L366),
  [`framing.ts:81-82`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/framing.ts#L81-L82),
  [`catalogue.ts:106-108`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/guides/catalogue.ts#L106-L108),
  [`draw.ts:28-37`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/draw.ts#L28-L37); regressions in
  [`analysis.test.ts`](../../tests/unit/analysis.test.ts),
  [`framing.test.ts`](../../tests/unit/framing.test.ts) and
  [`vision.test.ts`](../../tests/unit/vision.test.ts).
- **Reproduction:** Remove the confidence of both shoulders, or make their coordinates or
  confidence non-finite: `present()` rejects them. Hide both push-up arms through a synthetic
  drill: no repetition counts. Hide both wrists through a guard-down sequence: no guard fault, and
  the snapshot's `guardUp` is `null` (unknown).
- **Correction implemented:** A missing or non-finite confidence, or a non-finite coordinate,
  reads as visibility 0; a finite confidence is clamped to 0..1. The framing guide, the guide
  shots and the pose overlay no longer assume a missing confidence is visible. Push-up tracking
  resets when the counting arm is not seen. The guard state is nullable and occlusion pauses the
  guard-down timer.
- **Kernel follow-up (#19, done):** The biomechanics kernel and its TypeScript twin read a
  missing or non-finite confidence of a placed joint as 0, through one `confidence()` each
  ([`biomech.rs:184-192`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/crates/kernel/src/biomech.rs#L184-L192),
  [`biomech.ts:207-213`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/kernel/biomech.ts#L207-L213)); the biomechanics skeleton
  ([`skeleton.ts:95`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/biomech/skeleton.ts#L95)) and the replay trace encoder use
  `visibility()`. Parity tests on the same frames: `an_unknown_confidence_is_not_seen` in
  `biomech.rs` and "an unknown confidence is not seen" in
  [`biomech.test.ts`](../../tests/unit/biomech.test.ts).
- **Remaining:** none. The landing hero and the live demo read confidence through `visibility()`
  since PR #27 (`src/landing/live.ts`, `src/landing/hero.ts`).
- **Acceptance evidence:** The unit suite, the type check and the changed-line coverage gate
  pass. This verifies the input contract on synthetic data only; it says nothing about how often
  MediaPipe omits a confidence or about real-world accuracy.

### R-02 — Push-up phase crosses unobserved or non-plank intervals

- **Status / severity / finding confidence:** Corrected in PR #14 and regression-tested /
  High / High.
- **User impact:** A descent stayed pending while the athlete left the view, lost the required
  joints or changed posture; a later extended-arm plank then completed a full repetition with no
  observed ascent.
- **Root cause:** `PushupAnalyzer.update` returned early at its eligibility check without
  resetting `phase`, the elbow filter, the minima or the start time; completion is `phase ===
  'down'` followed by an extended elbow.
- **Evidence:** [`pushups.ts:47-58`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/pushups.ts#L47-L58) (the checks, now
  resetting), [`pushups.ts:64-96`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/pushups.ts#L64-L96) (the state machine),
  [`pushups.ts:100-109`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/pushups.ts#L100-L109) (`resetTracking`).
- **Reproduction:** `does not complete a repetition across a lost-pose interval` in
  [`analysis.test.ts`](../../tests/unit/analysis.test.ts) feeds a descent to the bottom, then
  `null`, then the top. Before the fix it failed with one rep (expected none); after it, it
  passes. `keeps the reps before a tracking loss and counts again once the pose returns` holds
  the other side: reps before a one-second gap are kept, and counting resumes after it.
- **Correction implemented:** On a missing pose, a non-plank posture or an unseen counting arm,
  the transient push-up state and its filter reset. Cumulative reps, partials and faults are
  kept. The rep in progress is abandoned, not interpolated across the gap.
- **Acceptance evidence:** The regressions above, the continuous synthetic rep and fault tests
  and the Coach session tests pass. A brief tracking loss may now discard a real rep in
  progress; this false-negative trade-off is deliberate and should be measured on consented
  recordings before a gap tolerance is tuned.

### R-03 — Punch events cannot abstain or explain their evidence

- **Status / severity / finding confidence:** Partly addressed on `main` / High / High.
- **What `main` changed:** Punches are now `straight`, `hook`, `uppercut`, `bodyHook`,
  `bodyUppercut`, `overhand` or `bodyStraight`, with a lead/rear role, a combination number and a technique
  grade. The grade abstains: no technique score is given while the signal meter reads under
  `SCORE_MIN_FPS` poses per second or a 95th-percentile pose latency over `SCORE_MAX_LATENCY`
  ([`quality.ts`](../../src/analysis/quality.ts)), and the UI says so.
- **Remaining impact:** The punch *count* still cannot abstain: a punch class is emitted as soon
  as its geometric thresholds match, with no unknown outcome, input-quality field, reasons or
  algorithm version, so users may infer more certainty than the implementation supports.
- **Evidence:** [`shadowbox.ts:16-22`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/shadowbox.ts#L16-L22) (the event
  type), [`shadowbox.ts:191-264`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/shadowbox.ts#L191-L264) (the per-hand
  classification).
- **Reproduction:** Type-level inspection: no event variant or field carries unknown, abstention,
  quality, evidence, reasons, version or confidence semantics. The tests in
  [`analysis.test.ts`](../../tests/unit/analysis.test.ts) assert exact synthetic labels.
- **Proposed correction:** A versioned event envelope and an internal decision trace; heuristic
  values are named heuristic scores, never probabilities. Abstention only after tests define
  observability and evidence thresholds.
- **Acceptance criteria:** A stable serialisable schema with explicit unknown/abstained outcomes
  and documented score semantics; deterministic replay reproduces each decision and its trace
  from a recorded pose and configuration; journal and session compatibility stay tested; human
  accuracy stays explicitly unclaimed.

### R-04 — Exercise choice is ordered heuristics, not conflict-resolving evidence

- **Status / severity / finding confidence:** Verified code behaviour / Medium / High.
- **User impact:** Simultaneous or ambiguous evidence is silently assigned to push-ups, then arm
  circles, then shadowboxing. With four more exercises since, the order is longer but still
  fixed: a lying torso (push-ups or plank), lunges, jumping jacks, arm circles, squats,
  shadowboxing ([`coach.ts`](../../src/analysis/coach.ts)). A stationary raised guard is enough shadowboxing evidence, and
  torso tilt wins before any other signal.
- **Root cause:** `Coach.evidence` returns from a hard-coded priority sequence. The hold interval
  stabilises an already selected label but does not compare evidence strength or expose a
  conflict or an unknown reason. Arm circles win only while the arms still turn at
  `CIRCLING_SPEED`, which narrows but does not remove the ordering. Since PR #14, occluded
  wrists make `guardUp` unknown, so they no longer count as guard evidence.
- **Evidence:** [`coach.ts:203-210`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/coach.ts#L203-L210),
  [`coach.ts:8-9`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/coach.ts#L8-L9),
  [`coach.ts:109-131`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/coach.ts#L109-L131).
- **Reproduction:** Feed a standing pose with the synthetic raised guard past `DETECT_HOLD`: the
  shadowboxing snapshot reports guard up and the last branch accepts it. The tests prove stable
  generated exercises but not a stationary raised guard as an adversarial case.
- **Proposed correction:** Collect per-exercise evidence with its validity and quality, resolve
  conflicts explicitly, add entry/exit hysteresis and an unknown/idle state; keep the fixed mode.
- **Acceptance criteria:** Adversarial fixtures cover guard-only, mixed evidence, rapid
  transitions and loss/recovery; no session opens on weak or conflicting evidence; transition
  tests show no lost or duplicated action.

### R-05 — Presence label conflates person presence with analysable pose

- **Status / severity / finding confidence:** Partly mitigated on `main` / Medium / High.
- **What `main` changed:** The biomechanics hints name the reason nothing counts (`hidden`:
  "Ramena nevidím dost jistě", `wristsUnsure`, `jumpy`; [`diagnose.ts`](../../src/biomech/diagnose.ts)),
  and the framing guide lists per exercise the joint groups still missing
  ([`framing.ts`](../../src/vision/framing.ts)).
- **Remaining impact:** The presence badge is still one boolean: a person in frame whose
  shoulders fall under the threshold reads “Nikdo v záběru” (“Nobody in frame”).
- **Root cause:** `present` returns a boolean from the array length and one shoulder threshold;
  `Coach` emits only `present: boolean`; the UI maps `false` to the generic no-person text.
- **Evidence:** [`body.ts:63-66`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/body.ts#L63-L66),
  [`coach.ts:29`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/coach.ts#L29),
  [`train.ts:167-172`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/ui/train.ts#L167-L172).
- **Reproduction:** A frame with valid landmarks but both shoulder confidences under 0.5:
  `present` is false and the badge reads “Nikdo v záběru”.
- **Proposed correction:** Separate detector person presence, tracking, pose usability and
  per-exercise observability in the event contract, and let the badge use them.
- **Acceptance criteria:** Chest-up boxing works without hips; no generic absence text while
  the detector reports a person; mobile end-to-end tests cover each state.

### R-06 — Camera FPS indicator is not an end-to-end performance metric

- **Status / severity / finding confidence:** Partly addressed on `main` / Medium / High.
- **What `main` changed:** Frames are stamped on the stream's own clock, spaced as the camera
  spaced them ([`camera.ts:40-62`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/camera.ts#L40-L62)); each detection's
  duration is recorded as `detectMs` ([`camera.ts:206-220`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/camera.ts#L206-L220))
  and shown in the biomechanics developer panel; the training view's signal meter reads the frame
  rate in source time and the 95th-percentile pose latency, and gates technique scores on them
  ([`train.ts:211`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/ui/train.ts#L211), [`quality.ts`](../../src/analysis/quality.ts)).
- **Remaining impact:** Callbacks skipped while a detection runs are not counted, render and
  update time is not measured, and no harness reports percentiles per device. `CameraSource.fps`
  is still accepted detections per second
  ([`camera.ts:238-243`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/camera.ts#L238-L243)).
- **Proposed correction:** Bounded diagnostics for skipped/busy frames and render duration; no
  telemetry, no camera data leaves the device.
- **Acceptance criteria:** A documented benchmark harness reports p50/p95/p99 and drop rates with
  its environment and method.

## Hypotheses and unmeasured risks

| ID | Severity | Confidence | User impact / root-cause hypothesis | Evidence and reproduction needed | Proposed correction and acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| H-01 | Medium | Low | `main` now joins an arm's turn over a gap only within `BRIDGE_MS` and `BRIDGE_TURN` ([`armCircles.ts:60-67`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/armCircles.ts#L60-L67)) and resets the windings when nobody boxes. A frame with neither arm readable skips the winding step ([`armCircles.ts:154`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/armCircles.ts#L154)) without advancing its last time, so the `neighbours` exemption ([`armCircles.ts:95`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/analysis/armCircles.ts#L95)) may still join samples across a longer whole-arm dropout (at most half a turn, by `wrapPi`). | A dropout regression at several durations with both arms under 0.5 visibility. | Advance the winding's clock on an unreadable frame, or bound the exemption by time; a test shows no turn joined across a dropout longer than `BRIDGE_MS`. |
| H-02 | High | Low | Waving, face-scratching, adjusting glasses or a bent guard may satisfy a punch rule. `main` excludes some cases: punches only while upright, no hook from winding outwards, no uppercut from raising straight arms. | Independent adversarial trajectories, then consented human annotations. | Temporally coherent per-hand trajectory and adequate quality; abstain on out-of-distribution motion; precision/recall on held-out subjects. |
| H-03 | Medium | Medium | Rapid hand crossing may pair an observed wrist with the wrong side or alias a direction. | Single-person model; no hand-crossing or mirrored dataset. Reproduce with transformed and occluded sequences. | Keep anatomical labels and mark ambiguity when side evidence is weak; test only label-invariant transformations. |
| H-04 | Medium | Medium | A malformed pose may cause exceptions or nonsense geometry. Since PR #14, non-finite coordinates and confidences read as unseen in the analysers, but `toPoseFrame` ([`pose.ts:19-24`](https://github.com/korczis/prismatic-boxer/blob/093c6effa256ebb983137fe6da62662c16b97bfe/src/vision/pose.ts#L19-L24)) still accepts any non-empty arrays. | Tests with short or unequal arrays, negative timestamps. | Validate the shape at the pose boundary; an invalid frame becomes an explicit tracking failure and counts nothing. |
| H-05 | High | High | Synthetic-only recognition tests cannot establish validity on new people: the generator and the recogniser share assumptions. The biomechanics metrics are measured against analytically known motion ([`strokes.ts`](../../tests/unit/strokes.ts)); the recognisers still are not. | No labelled human recording or annotation manifest in the repository. | Keep synthetic metrics separate; a consent-aware, subject-disjoint protocol before any real-world accuracy claim. |
| H-06 | Medium | Medium | `main` reads orthodox/southpaw from shoulder and guard depth and labels punches lead/rear ([`stance.ts`](../../src/analysis/stance.ts)), experimental by its own note: depth is the pose model's weakest axis. A wrong stance swaps every lead/rear label. | Stance fixtures with turned and mirrored athletes; a field check of the depth signal. | An explicit stance setting beside the inferred one; tests for anatomical versus display labels. |
| H-07 | Medium | Medium | Licence and attribution obligations for the bundled model and runtime may be incomplete. | MIT app licence; no dependency-wide licence inventory or SBOM. No violation established. | Inventory direct and transitive dependency and asset licences; record the notices. |
| H-08 | Medium | Low | The detector, the UI or memory may bottleneck on a phone. | Only a Node kernel microbenchmark and the in-app signal meter; no per-device percentile measurement. | Profile available hardware before optimising; record device, browser, model, delegate and latency percentiles. |

## Prioritisation

1. **Done in PR #14:** push-up discontinuity reset (R-02), missing-confidence and occlusion
   semantics (R-01), each with adversarial unit regressions.
2. **Next:** the H-01 dropout regression, the presence badge (R-05). The landing's confidence
   default (R-01) was corrected in PR #27.
3. Pose quality and a versioned event/decision-trace contract (R-03, R-04).
4. **Done:** the replay harness scores the coach on labelled synthetic traces against a committed
   baseline ([replay](../replay.md)); human validation stays separate (H-05).
5. Human data collection, the licence inventory and on-device measurement need consented data or
   hardware; none may be simulated as done.

## See also

- [Audit entry point](README.md): baseline, corrections and boundaries.
- [Technical assessment](technical-assessment.md): architecture and operating assumptions.
- [Quality baseline](quality-baseline.md): the measured starting point and scores.
- [Recognition rules](../recognition.md): the heuristics as documented.
- [Privacy](../privacy.md): the local-data constraint.
