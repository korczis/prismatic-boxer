---
schema: adr/v1
id: adr-0001
kind: adr
title: Camera-first recognition in the browser: MediaPipe in WebAssembly, no frame leaves the device
status: accepted
date: 2026-12-06
tags:
  - recognition
  - privacy
  - wasm
provenance:
  origin: authored
---

# 1. Camera-first recognition in the browser: MediaPipe in WebAssembly, no frame leaves the device

## Context

The owner, 2026-12-06: "ja to potrebuji napojit na rozpoznani obrazu / at to muzu jen zapnout
kameru a vse se diagnostikuje" (connect it to image recognition, so I can just turn on the camera
and everything is diagnosed). The person trains at home with a phone leaning on a bottle and
gloves on, so the app must need no typing, and the video is of a person in their home. The
owner's answers that set the repository up (rebuild here, public repository) are quoted in
`docs/decisions/0001-source-and-visibility.md`.

## Decision

Pose estimation runs in the browser: MediaPipe Pose Landmarker (full, float16) in WebAssembly,
on the GPU delegate with a CPU fallback (`src/vision/pose.ts`). The model and the runtime are
served by the site itself (`scripts/assets.mjs`, sha256 pinned). The landmarks feed the
analysers and the coach (`src/analysis/`), which recognise the exercise, count and diagnose. No
frame, landmark or journal entry is sent anywhere (rule `project.user-data-stays-local`).

## Alternatives rejected

- A server-side model (better accuracy per watt, worse everything else): uploads video of a
  person's home, needs hosting and an account, fails offline.
- TensorFlow.js MoveNet: fewer landmarks (17, no world coordinates); the analysers need the 3D
  world landmarks for elbow angles and the sagittal arm-circle angle.
- Manual counting only (the ChatGPT version): the owner asked for recognition explicitly.

## Consequences

- About 40 MB of model and runtime per first visit; cached by the browser afterwards.
- Accuracy depends on the phone's camera and placement; the thresholds are tuned on a model
  (`.ai/repo/knowledge/curated/recognition-tuned-on-a-model.md`) until real trainings are measured.
- The privacy claim on the landing page is enforced by a gate, not by intent.
