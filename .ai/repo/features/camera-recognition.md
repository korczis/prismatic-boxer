---
schema: feature/v1
id: camera-recognition
kind: feature
title: Turn on the camera and everything is diagnosed
short_title: Camera recognition
headline: The camera recognises push-ups, arm circles, shadowboxing, squats, lunges, jumping jacks and a plank, counts them and names form faults, all inside the browser.
summary: MediaPipe Pose Landmarker in WebAssembly gives the body's landmarks for every frame (docs/recognition.md lists those each analyser reads); the coach recognises the exercise and opens and closes a session around it; the analysers count reps, circles and punches and diagnose depth, body line, arm straightness, guard and punch extension.
status: stable
weight: 10
domain: training
rules: [project.input-gated, project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md, README.md]
adrs: [adr-0001, adr-0005]
related: [guided-routine, legs-and-core]
tags: [recognition, mediapipe, wasm, privacy]
---

## What it does

`Coach` (`src/analysis/coach.ts`) runs every analyser on every frame, recognises the exercise
after its evidence holds, and opens and closes a session around it; the training view
(`src/ui/train.ts`) saves each closed session to the journal.

The quality gate (`src/analysis/gate.ts`) stands in front of the analysers: where the count
would be wrong (a joint it reads is unseen, the camera is too slow, noise invents punches), nothing is
counted, the training view says why, and one prompt says what to do. Where only the advice would be
wrong, the cues pause and counting goes on (rule `project.input-gated`). Its rate limits are
derived from the measured accuracy of each gauge against an error budget from the literature
(`content/budgets/`, `content/quality/`, issue I007). Each budget has its own page, with its sources.

The demo athlete and the tests' fake camera sample the movement on a deterministic frame clock
(`src/vision/demo.ts`, `src/vision/camera.ts`). `?speed=` plays the demo faster and still samples
it at the demo's own rate (`DEMO_FPS`) per second of movement, and `?fps=` makes it a slower camera. A slowed test film is
timed in the movement's own time, so a slow CI runner samples it as finely as a phone would.

## What it does not do

It has not yet been measured against real trainings; its thresholds are tuned on the kinematic
athlete (`.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md`).

## On the landing

- Opens: `app/#/trenink?mode=auto&src=camera`
- Plays: `exercise=shadowbox camera=front hidden=hips,knees,ankles`
