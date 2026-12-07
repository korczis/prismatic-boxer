---
schema: adr/v1
id: adr-0005
kind: adr
title: One source of poses: the kinematic athlete drives the demo, the landing and every test
status: accepted
date: 2026-12-07
tags:
  - testing
  - recognition
provenance:
  origin: extracted
  derived_from:
    - file:src/demo/synth.ts
    - file:docs/testing.md
---

# 5. One source of poses: the kinematic athlete drives the demo, the landing and every test

## Context

Recognition is judged by numbers: reps counted, faults named, seconds accounted. Nobody can be
filmed for every test run, a recording of a person in their home is personal data in a public
repository, and a demo that runs a different code path from the camera proves nothing about the
camera. The landing page was also to show the real recognition, not an animation of it.

## Decision

`src/demo/synth.ts` is a kinematic athlete: two-bone inverse kinematics with ±2 mm noise,
yielding frames in the pose model's own shape (33 landmarks, image and world). It is the one
source of poses for:

- the demo mode of the app (`src/vision/demo.ts`, `?src=demo`);
- the landing's live athlete and vital signs (`src/landing/motions.ts`, `live.ts`, `vitals.ts`);
- every unit test of the analysers, the coach and the kernel, with expected values typed by hand;
- the camera path end to end: `tests/e2e/synthetic-video.ts` renders the athlete into a video
  that Chromium's fake camera plays to the real pose model (`framing.spec.ts`,
  `biomech-camera.spec.ts`);
- the README and docs figures (`scripts/readme/data.mjs`).

Every technique and fault gets a drill, and a negative drill, in `synth.ts` before a threshold is
trusted. A report from a real training is reproduced as a synthetic motion first.

A recording of a real person is opt-in and local: `BOXER_REAL_VIDEO` and `BOXER_REAL_LANDMARKS`
must name a path outside the repository (the specs refuse one inside it), and
`*.landmarks.json` is ignored by git.

## Alternatives rejected

- Recorded clips of people in the repository: personal data in a public tree, and a fixed set of
  clips cannot be swept over speed, angle, frame rate or fault.
- A demo animation separate from the analysers: it would show what the code is meant to do, not
  what it does.
- Mocking the pose model in the end-to-end suite: the model's own output (a wrist drawn in to the
  shoulder while it crosses the chest) is what broke arm circles on 2026-12-07; only the real
  model on rendered pictures shows it.

## Consequences

- The thresholds are tuned on a model of a person, and real-world accuracy stays unmeasured until
  real trainings are recorded (`.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md`).
- The athlete has to grow with the product: every new technique costs a drill and a negative.
- `modelWindmill()` in the test helpers replays what the real model outputs, where the kinematic
  athlete's perfect landmarks hide a failure.
