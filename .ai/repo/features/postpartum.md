---
schema: feature/v1
id: postpartum
kind: feature
title: A careful programme for moving again after birth, in its own pink theme
short_title: Po porodu
headline: Po porodu - breathing, the pelvic floor, gentle mobility, callanetics, yoga and pilates in short days that start only once a doctor or physiotherapist has cleared the person, opened from the landing in the Růžová theme.
summary: content/postpartum/programme.json holds every day, move and text as data (each text a LocalizedText); src/ui/postpartum.ts draws it at #/po-porodu, times what a camera cannot see and counts a move only when BoxER recognises it; src/theme/themes.ts is the registry of the themes, Růžová among them, that every page's head, the charts and the skeleton read.
status: stable
weight: 30
domain: training
rules: [project.programme-careful, project.themes-as-data, project.user-data-stays-local, project.bilingual-web, project.e2e-covers-ui]
docs: [docs/postpartum.md, docs/themes.md]
related: [guided-routine, exercise-guides, training-plans]
tags: [postpartum, programme, themes, timer]
---

## What it does

The days start after one confirmation, kept on the device as one word (`boxer.postpartum.v1`),
that a doctor or physiotherapist cleared the person. Breathing, the pelvic floor, mobility and
callanetics are timed, never counted; a move is counted exactly when BoxER recognises it (an
analyser's exercise or a script under `content/exercises/`), so the moves still without one show
as coming with their guides. The landing's *Po porodu* section opens the page in the Růžová
theme, each style filtering its days (`?style=`) (`tests/unit/postpartum.test.ts`,
`tests/e2e/postpartum.spec.ts`).

## What it does not do

It judges no condition, promises no result and makes no medical claim. It leaves out crunches,
sit-ups, planks, push-ups and jumps and says the reason is caution, without diagnosing anything.

## On the landing

- Opens: `app/#/po-porodu`
