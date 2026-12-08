---
schema: feature/v1
id: legs-and-core
kind: feature
title: Squats, lunges, jumping jacks and a plank, recognised and coached like the rest
short_title: Legs and core
headline: Squats counted to depth, lunges counted per leg, jumping jacks with their tempo and a plank timed only while the body line holds, each told apart from the other exercises by itself.
summary: The squat, lunge, jumping-jack and plank analysers (squats.ts, lunges.ts, jumpingJacks.ts, plank.ts) join the coach through the exercise table; their thresholds, faults, guides, plans, settings, live charts and demo motions all derive from the same tables.
status: stable
weight: 12
domain: training
rules: [project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md]
related: [camera-recognition, exercise-guides, training-plans]
tags: [recognition, squats, lunges, jumping-jacks, plank]
---

## What it does

`src/analysis/squats.ts` counts a rep when the knees bend to `SQUAT_DOWN` or below and straighten
past `SQUAT_UP` again, and names a bend to `SQUAT_SHALLOW` that never reached `SQUAT_DOWN` a shallow squat
(`tests/e2e/squats.spec.ts`, `tests/fixtures/traces/squats.trace.json`). `src/analysis/lunges.ts` counts a rep when the front knee bends to `LUNGE_DOWN` or below and
straightens again past `LUNGE_UP`, credits it to the front leg and judges the knee past the toes,
the knee falling in and the torso leaning, at the bottom only. `src/analysis/jumpingJacks.ts`
counts arms over `JACK_ARMS_UP` with feet wider than `JACK_FEET_OPEN` hip widths and back,
reports a jack that went half way as incomplete and keeps its tempo. `src/analysis/plank.ts`
adds time only while the shoulder-hip-ankle line stays at `PLANK_LINE` or straighter and names a
sagging or piked line after `PLANK_GRACE` ms. The coach tells each of them apart from push-ups, arm
circles and shadowboxing (`tests/unit/exercises.test.ts`, `tests/fixtures/traces/body.trace.json`);
the training view charts the knees, the jack tempo and the plank line live
(`src/ui/exerciseChart.ts`, `tests/e2e/exercises.spec.ts`).

## What it does not do

Its thresholds are tuned on the kinematic athlete, not on recorded people; a lunge seen from the
front cannot judge the knee past the toes, and a plank on the forearms is judged by the same line
as a high plank.

## On the landing

- Title: "Nohy a střed těla"
- Title (en): "Legs and core"
- Line: "Dřepy do hloubky, výpady na každou nohu, panáky s tempem a plank, který se měří, jen dokud drží linie těla."
- Line (en): "Squats counted to depth, lunges per leg, jumping jacks with their tempo, and a plank timed only while your body line holds."
- Opens: `app/#/navody?ex=squats`
- Action: "Návod na dřep"
- Action (en): "Squat guide"
