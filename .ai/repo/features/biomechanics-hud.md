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
tags: [biomechanics, hud, echarts, wasm]
---

## What it does

The overlay draws the skeleton and the readouts at the joints, the centre of mass, a peak meter
and an energy sparkline (`src/biomech/hud.ts`); motion layers are skipped under
`prefers-reduced-motion`. Live charts are opt-in and go through the one ECharts layer. Every
metric says whether it is measured or an estimate, and which joints it needs.

## What it does not do

It shows no number the camera cannot support: a metric whose joints are hidden stays silent,
and estimates are marked as such.

## On the landing

- Title: "Biomechanika živě"
- Title (en): "Live biomechanics"
- Line: "Úhly kloubů, rychlost úderu, výkyv, energie a tempo přes živý obraz, s grafy a vysvětlením vzorce i jeho mezí."
- Line (en): "Joint angles, punch speed, sway, energy and tempo over the live picture, charted, with each formula and its limits explained."
- Opens: `app/#/trenink?mode=auto&src=demo&demo=shadowbox&panel=charts&go=1`
- Action: "Ukázka s grafy"
- Action (en): "Demo with charts"
