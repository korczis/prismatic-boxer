---
schema: feature/v1
id: camera-recognition
kind: feature
title: Turn on the camera and everything is diagnosed
short_title: Camera recognition
headline: The camera recognises push-ups, arm circles, shadowboxing, lunges, jumping jacks and a plank, counts them and names form faults, all inside the browser.
summary: MediaPipe Pose Landmarker in WebAssembly gives the body's landmarks for every frame (docs/recognition.md lists those each analyser reads); the coach recognises the exercise and opens and closes a session around it; the analysers count reps, circles and punches and diagnose depth, body line, arm straightness, guard and punch extension.
status: stable
weight: 10
domain: training
rules: [project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md, README.md]
adrs: [adr-0001, adr-0005]
related: [guided-routine, legs-and-core]
tags: [recognition, mediapipe, wasm, privacy]
---

## What it does

`Coach` (`src/analysis/coach.ts`) runs every analyser on every frame, recognises the exercise
after its evidence holds, and opens and closes a session around it; the training view
(`src/ui/train.ts`) saves each closed session to the journal.

## What it does not do

It has not yet been measured against real trainings; its thresholds are tuned on the kinematic
athlete (`.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md`).

## On the landing

- Title: "Rozpoznání kamerou"
- Title (en): "Camera recognition"
- Line: "Kamera pozná kliky, točení rukama, shadowbox, dřepy, výpady, panáky i plank, spočítá je a pojmenuje chyby. Všechno v prohlížeči."
- Line (en): "The camera recognises push-ups, arm circles, shadowboxing, squats, lunges, jumping jacks and the plank, counts them and names your form faults, all in the browser."
- Opens: `app/#/trenink?mode=auto&src=camera`
- Action: "Trénovat s kamerou"
- Action (en): "Train with the camera"
