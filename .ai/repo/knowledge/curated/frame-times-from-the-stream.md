---
schema: knowledge/v1
id: frame-times-from-the-stream
kind: knowledge
class: lesson
title: "A speed over one frame needs the camera's frame spacing, not the page's callback time"
description: "Before computing any per-frame speed, velocity, power or tempo from camera frames, or when a measured speed varies more than the movement did."
status: verified
epistemics: observed
date: 2026-12-07
tags:
  - camera
  - biomechanics
  - timing
provenance:
  origin: authored
---

# Frame times come from the stream

## What was observed (2026-12-07)

- With frame times taken from the page's callback, the same punch read **3.6 to 5.2 m/s**. The
  callbacks arrived up to 15 ms late, by a different amount each frame, and a speed computed over
  one frame inherited that error (commit `d640358`).
- `requestVideoFrameCallback` reports each frame's `mediaTime`, its place in the stream. Its
  spacing is the camera's; the page's clock is only when the page got round to it.

## What the code does now

`FrameClock` (`src/vision/camera.ts`) keeps the page's clock as the reference but spaces frames
by `mediaTime`: the offset between the two follows the promptest callback, may drift slowly
(`DRIFT_MS`) and resets on a jump (`MAX_LATE_MS`). A stream without a clock, or one that stands
still or starts over, falls back to the page's time. Tested under "frame clock" in
`tests/unit/vision.test.ts` and `tests/unit/ui.test.ts`.

## How to apply

- Never difference positions over `performance.now()` deltas of render callbacks; take the frame
  time `CameraSource` hands out.
- When a per-frame metric is noisy, check the frame spacing before smoothing the metric: a
  filter hides a timing error and also blunts a real peak.
- A new speed metric is tested on motion of a known speed at several frame rates
  (`tests/unit/strokes.test.ts`, ADR 0009).
