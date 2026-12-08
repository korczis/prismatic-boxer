---
schema: feature/v1
id: exercise-guides
kind: feature
title: Guides and a framing overlay that say where to stand
short_title: Guides and framing
headline: A guide for each exercise and each boxing technique quotes the thresholds of the code, and an overlay over the camera says whether to step back, come closer or move.
summary: Guides list the faults the analysers report, with numbers filled from their constants and figures drawn from the demo athlete; the overlay shows the joints seen and the reach of each arm.
status: stable
weight: 26
domain: learning
rules: [project.user-data-stays-local, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md]
adrs: [adr-0005, adr-0010]
related: [camera-recognition]
tags: [guides, framing, overlay]
---

## What it does

`src/guides/catalogue.ts` is validated against the analysers; `src/vision/framing.ts` judges each
picture and `src/ui/framing.ts` draws the answer (`tests/e2e/framing.spec.ts`). The form and each
fault the demo athlete can show move in 3D (`src/viz3d/panel.ts`).

`src/guides/techniques.ts` builds a guide for every row of `TECHNIQUES` and every combination
(`#/navody?t=<id>`): what it is, both stances, step-by-step mechanics, the kinetic chain, faults
and fixes, drills with a runnable demo, variants, a progression ladder tied to `grading.ts`,
how the camera judges it and how reliably, the 3D skeleton doing it, and links. The coaching lives in
`src/guides/coaching.ts`; everything else is derived. `tests/unit/technique-guides.test.ts` and
`tests/e2e/technique-guides.spec.ts` (a phone and a desktop width) cover it.

## What it does not do

It does not count circles whose wrists leave the picture; it asks the person to step back.

## On the landing

- Title: "Návody a záběr"
- Title (en): "Guides and framing"
- Line: "Návod ke každému cviku a technice s prahy, které používá kód, a překryv, který řekne, jestli ustoupit, přijít blíž nebo se posunout."
- Line (en): "A guide for every exercise and technique with the thresholds the code uses, and an overlay that tells you to step back, come closer or move over."
- Opens: `app/#/navody`
- Action: "Otevřít návody"
- Action (en): "Open the guides"
