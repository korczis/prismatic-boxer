---
schema: feature/v1
id: legs-and-core
kind: feature
title: Lunges, jumping jacks, high knees and a plank, recognised and coached like the rest
short_title: Legs and core
headline: Lunges counted per leg, jumping jacks with their tempo, high knees that must reach the hips and a plank timed only while the body line holds, each told apart from the other exercises by itself.
summary: The lunge, jumping-jack, high-knee and plank analysers (lunges.ts, jumpingJacks.ts, highKnees.ts, plank.ts) join the coach through the exercise table; their thresholds, faults, guides, plans, settings, live charts and demo motions all derive from the same tables.
status: beta
weight: 12
domain: training
rules: [project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md]
related: [camera-recognition, exercise-guides, training-plans]
tags: [recognition, lunges, jumping-jacks, high-knees, plank]
---

## What it does

`src/analysis/lunges.ts` counts a rep when the front knee bends to `LUNGE_DOWN` or below and
straightens again past `LUNGE_UP`, credits it to the front leg and judges the knee past the toes,
the knee falling in and the torso leaning, at the bottom only. `src/analysis/jumpingJacks.ts`
counts arms over `JACK_ARMS_UP` with feet wider than `JACK_FEET_OPEN` hip widths and back,
reports a jack that went half way as incomplete and keeps its tempo. `src/analysis/highKnees.ts`
counts a thigh lifted to `HIGH_KNEE_UP` while the legs take turns, and names low knees and, seen
from the side, leaning back. `src/analysis/plank.ts`
adds time only while the shoulder-hip-ankle line stays at `PLANK_LINE` or straighter and names a
sagging or piked line after `PLANK_GRACE` ms. The coach tells each of them apart from push-ups, arm
circles and shadowboxing (`tests/unit/exercises.test.ts`, `tests/unit/high-knees.test.ts`,
`tests/fixtures/traces/`);
the training view charts the knees, the jack tempo, the thigh lift and the plank line live
(`src/ui/exerciseChart.ts`, `tests/e2e/exercises.spec.ts`).

## What it does not do

Its thresholds are tuned on the kinematic athlete, not on recorded people; a lunge seen from the
front cannot judge the knee past the toes, and a plank on the forearms is judged by the same line
as a high plank.
