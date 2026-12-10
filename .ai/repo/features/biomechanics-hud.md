---
schema: feature/v1
id: biomechanics-hud
kind: feature
title: The body's numbers drawn over the camera, from one metric table
short_title: Biomechanics HUD
headline: Joint angles, punch speed, sway, energy and rep tempo drawn over the live picture, charted live, and explained with their formula and limits.
summary: The Rust kernel (with its TypeScript twin) turns smoothed landmarks into speeds, angles, energy and work; one metric table in src/biomech/metrics.ts drives the overlay layers, the live ECharts, the developer panel, the in-app help and docs/biomechanics.md.
status: stable
weight: 20
domain: analysis
rules: [project.wasm-kernel-tested, project.viz-ergonomics, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/biomechanics.md, docs/wasm.md]
adrs: [adr-0003, adr-0009]
related: [camera-recognition, wasm-kernel]
tags: [biomechanics, hud, echarts, wasm, biomech]
---

## What it does

The overlay draws the skeleton and the readouts at the joints, the centre of mass, a peak meter
and an energy sparkline (`src/biomech/hud.ts`); motion layers are skipped under
`prefers-reduced-motion`. Live charts are opt-in and go through the one ECharts layer. Every
metric says whether it is measured or an estimate, and which joints it needs.

Every number carries the dossier's class (`src/biomech/evidence.ts`, from
`docs/evidence/forensic-biomechanics.md` section 8b): Measured ±U, Estimate, Indicative, or
Hypothetical ("model, assumed mass") for force, energy, work and power. A number whose values a
quality file measured (`content/quality/`) is hidden below the pose rate that file shows it from,
with "the camera is too slow for this measurement (needs ≥ N fps)". Above that rate it states its
95th-percentile error at the highest measured rate not above the current one. Where that error
carries no information (over twice the budget, or over half the value), no number is shown, only
a comparison with the session's average, labelled Indicative, with the rate the dossier needs:
a punch's peak speed is never a number from a phone. The panel, the charts and the live exercise
chart show all of this; the HUD hides the number through `format()` and shows no label yet. The
analyses page shows stored punch speeds only against the person's own trainings, and the AR pads
label the fist's speed towards the camera Hypothetical and show it as no number.

## What it does not do

It shows no number the camera cannot support: a metric whose joints are hidden stays silent,
and estimates are marked as such. It never presents peak punch speed, acceleration, force,
impulse, punch power, out-of-plane angles or far-side joints as measured from a phone's camera.
No real person has been measured; the errors are against the synthetic athlete's truth.

## On the landing

- Opens: `app/#/trenink?mode=auto&src=demo&demo=shadowbox&panel=charts&go=1`
- Plays: `exercise=shadowbox colorBy=speed`
