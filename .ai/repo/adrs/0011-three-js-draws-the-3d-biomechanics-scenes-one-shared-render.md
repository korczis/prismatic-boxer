---
schema: adr/v1
id: adr-0011
kind: adr
title: three.js draws the 3D biomechanics scenes, through one shared renderer per page
status: accepted
date: 2026-12-07
tags:
  - visuals
  - biomechanics
provenance:
  origin: authored
  derived_from:
    - file:src/viz3d/view.ts
    - file:src/viz3d/renderer.ts
---

# 11. three.js draws the 3D biomechanics scenes, through one shared renderer per page

## Context

The owner's request of 2026-12-07 (root session 5304097b-312d-46e4-985f-14af3aac0b1b):
"pridej realtime, pridej dynamic, pridej generic / dynamic, pridej vic biomechanickych
vizualizaci - idealne realtime reusable component, webgl.js/three.js or so", refined the same
day to "obecnou 3d pruhlednou skeleton joint komponentu pro vizualizaci ruznych uderu, zasahu,
atp, embeddable, three.js, data driven, animated". The app had only 2D views of the body: the
overlay on the camera and the ECharts panels. MediaPipe already gives world landmarks in metres,
so the data for a 3D body exists; what was missing was a component that draws it, animates it
and can sit on any page, many times over.

## Decision

- **three.js (exact pin) draws every 3D biomechanics scene**, through `src/viz3d/`: the
  `<boxer-skeleton>` element, `mountSkeleton()`, the embed page `embed/`, the 3D gallery
  (`#/galerie`) and the 3D laboratory (`#/laborator`). It loads lazily: no initial chunk of the
  app imports it; the first element that connects does.
- **One WebGL context per page.** `src/viz3d/renderer.ts` owns one offscreen `WebGLRenderer` and
  one animation loop; each view renders with its own viewport and copies the picture into its
  own 2D canvas. A gallery of a dozen skeletons therefore costs one context (browsers drop the
  oldest beyond about 16) and one loop, and a lost context is restored for all views at once.
  Without WebGL the same camera projects the skeleton into the 2D canvas.
- **The scene is data.** A spec (`src/viz3d/spec.ts`, JSON Schema `SPEC_SCHEMA`) names frames, a
  trace, a technique or a sequence of techniques, events, layers, style, camera and playback;
  attributes and URL parameters are its flat form. Techniques come from
  `src/analysis/techniques.ts` through the demo athlete, so a technique added there plays in 3D
  with no edit here. The layers are a registry whose members select their metrics from
  `src/biomech/metrics.ts` by predicate (ADR 0009), and the per-frame values come from the
  biomechanics kernel twin, the same numbers the HUD shows.
- **The boundary.** three.js draws 3D scenes of the body only. Charts, graphs and every 2D
  picture stay on ECharts (ADR 0007), which is also the chart under the laboratory's skeleton.

## Alternatives rejected

- Raw WebGL: the glass shader, instancing, picking a camera and orbiting are all ours to write
  and keep; three.js gives them tested, with the lowest cost per feature.
- regl: a thinner functional wrapper over WebGL, but no scene graph, camera controls or helpers;
  we would rebuild half of three.js.
- babylon.js: a full engine (physics, GUI, inspector) several times the size of three.js for a
  scene of a few dozen meshes.
- p5.js in WEBGL mode: already in the stack for generative art, but its 3D has no instancing,
  one canvas per sketch (one context per card) and no orbit controls fit for touch.

## Consequences

- `three` is a dependency of the app bundle, in its own lazy chunk; the initial chunk does not
  grow.
- Every 3D view shares the frame budget: the loop measures its frame time and steps the pixel
  ratio down when the 95th percentile exceeds 14 ms; quality tiers cap it per device.
- Depth from one camera is MediaPipe's estimate; the pages say so wherever the body turns.
