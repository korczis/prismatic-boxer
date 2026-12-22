---
schema: knowledge/v1
id: angle-agreement-by-view
kind: knowledge
class: lesson
title: Joint angle agreement depends on view and on which observations survive
description: How to evaluate the angle reader before changing an exercise threshold.
status: verified
epistemics: observed
date: 2026-12-22
tags: [biomechanics, measurement, testing]
provenance:
  origin: authored
  derived_from:
    - file:src/analysis/squats.ts
    - file:src/replay/accuracy.ts
    - file:tests/unit/angle-agreement.test.ts
    - file:scripts/evidence/sim_angle.py
---

# Joint angle agreement by view

Report availability alongside agreement. A camera can lose exactly the part of a movement
that a threshold needs. A low error on the surviving observations cannot rule that out.

## What the 2026 studies support

- [Upper-limb validation, Sensors, 1 October](https://doi.org/10.3390/s26196248).
  Ten adults performed right-arm tasks with three camera positions and an optical reference.
  Sections 2 and 3.4 separate trajectory shape from agreement on peak movement. A consistent
  offset can accompany narrow limits for elbow flexion. Axial forearm rotation is much less
  constrained. Use distinct tests for planar angle, axial rotation and peak timing. A
  shoulder–elbow–wrist triangle alone cannot establish rotation about the forearm.
- [Single-camera knee validation, JMIR, 3 November](https://rehab.jmir.org/2026/1/e102399).
  The dynamic analysis retained 177 of 210 observations in 15 adults. Availability and
  agreement differed across tasks. The study distinguishes static targets, dynamic 2D
  annotation and confidence failures. Its confidence cutoff and task estimates do not
  calibrate this application. Neither study validates boxing technique from a webcam.

## Executable counterexamples

Run `yarn test tests/unit/angle-agreement.test.ts`. All inputs are constructed unit segments.
These tests exercise geometry, the visibility decision and the replay statistics. No
trained landmark model sees the inputs.

1. Rotate the thigh around the vertical shank. In 3D the included angle stays fixed.
   Orthographic projection shortens its horizontal component by cos(yaw). Four angles
   crossed with three views exercise `angleDeg` and `kneeAngle`. The projected branch
   deliberately discards depth. The actual squat reader uses world landmarks.
2. With included angles 60° and 120° at 60° yaw, projected errors have opposite signs.
   Their mean vanishes while the root mean square is about 19.1°. This is a geometric
   counterexample with two inputs. It is not a camera error budget.
3. In a separate four-observation sequence the maximum retained error is effectively
   zero at both full and half availability. Below the pairing floor the result is null.
   Count attempted observations before applying visibility, and preserve the reason for
   every loss. A missed measurement and a measured zero demand different decisions.

## How to apply this to the next replay study

Use one row per exercise, anatomical side, joint, movement phase, camera view, angle band
and rate. Name the reference and the input space. The reader returns the included angle.
For the clinical convention used by the knee study, flexion = 180° − included angle.
Convert both signals before computing signed error. Switching conventions flips the bias.

- Record attempted, visible, matched and missed counts separately. Report
  `matched / attempted` and the conditional error distribution. Keep false detections
  separate from missed detections. If there are no attempts the fraction is undefined.
- Pair readings once using the same joint, side and time. Split on lost tracking and
  discontinuities. Record latency before time alignment. Preserve the worst stratum in
  addition to any pooled result. `cellOf` summarizes paired errors. Its run count is not
  an observation denominator.
- Compare signed bias, absolute tail error, RMS error, peak offset and lag. For human
  validation, split by participant and session. Account for repeated measurements when
  estimating limits of agreement and bootstrap whole participants for uncertainty.
- Repeat on the same inputs with the gate disabled in an offline comparison only. Report
  how many additional readings that would admit and their errors. Never pass that branch
  to coaching. Preserve the existing budgets, confidence rules and local processing.

For the distinction between synthetic calibration and real performance see
[recognition on a model](recognition-tuned-on-a-model.md).
