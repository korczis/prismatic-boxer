---
schema: feature/v1
id: ambient-background
kind: feature
title: Every page has a living background drawn from the app's own signal
short_title: Living background
headline: Živé pozadí - a blurred p5 field behind every page that moves with the demo athlete, follows the live pose while training, and takes the hue of the page's kind.
summary: src/ambient/ mounts one fixed layer behind the landing, the app and the project page. A lazily loaded p5 sketch draws it at a fraction of the screen's resolution; particles flow with the athlete's joints, wrists leave light streaks and every wrist-speed peak sends a pulse. Its opacity is a contrast budget computed from the theme tokens, so every text over it keeps WCAG AA; reduced motion, save-data, weak and slow devices each get a cheaper form, and the settings keep the person's choice.
status: stable
weight: 45
domain: project
rules: [project.mobile-first, project.e2e-covers-ui, project.new-code-tested, project.readme-derived, project.production-verified, project.user-data-stays-local]
docs: [docs/architecture.md]
related: [landing, camera-recognition, glossary, library]
tags: [p5, ambient, accessibility, performance, settings]
---

## What it does

`mountAmbient(document.body)` (one line in `src/main.ts`, `src/landing/main.ts` and
`src/landing/project-page.ts`) prepends `#ambient`, a fixed, `aria-hidden` layer at
`z-index: -1`. Its p5 sketch (`src/ambient/sketch.ts`, a normal lazy chunk sharing the landing's
p5 build `src/landing/p5.ts`) draws:

- a field of particles whose flow is the athlete's joints (`TRACKED`) with their velocities
  (`src/ambient/signal.ts`): near a moving joint a particle takes a share of its velocity and
  swirls around it, elsewhere it drifts;
- a light streak behind each wrist (`TRAIL` positions) and a soft pulse wherever a wrist's speed
  peaks above `PULSE_SPEED` shoulder widths per second (at most one per `PULSE_GAP_MS` a hand);
- a glow over the hips that swells with the athlete's mean joint speed.

The signal is the demo athlete (`DEMO` of `src/demo/synth.ts`) everywhere, and the live pose on
the training page: `src/ui/train.ts` hands every frame to `ambient.pose()`, and the layer
returns to the demo when no pose came for `STALE_MS`.

The page's kind sets the hue and the motion (`LOOKS`, `MOTIONS` in `src/ambient/kinds.ts`). An
entity's kind is a library kind (exercise, plan, technique, fault, metric, grade, rank, term),
read from the address by `appKind()` (`?kind=`, `?group=`, the group of `?term=`, or a path
starting with a kind); the app's places have their own (`ROUTE_KIND`). A page may also call
`ambient.set({ source, palette, intensity })`.

The colours are theme tokens resolved in the browser (`src/ambient/tokens.ts`), the glowing shade of
the kind's colour family and the brand's primary; in the light theme a pastel of them. The layer's
opacity is `budget()` of `src/ambient/palette.ts`: the highest at which every mix of its
colours, over every surface it shows through, keeps every text token (`TEXT_TOKENS`) at
`AA` + `AA_MARGIN`.

Cost and respect (`decide()` and `degrade()` of `src/ambient/policy.ts`): the full tier draws at
`TIERS.full.scale` of the screen and at most `TIERS.full.fps`; a device with at most `LOW_CORES`
cores or `LOW_MEMORY_GB` GB, and the training view (`lighten()`: the pose model and its live
charts need the main thread), get the lite tier; a run whose own frames average more than
`FRAME_BUDGET_MS` over `MEASURE_FRAMES` steps down a tier, and lite steps down to a still.
Reduced motion draws one still; save-data paints a CSS gradient and never downloads the sketch;
a hidden tab, an off-screen layer or `IDLE_MS` without any input or live pose pauses it; an
exception in the sketch removes the layer.

The settings (`src/ambient/settings.ts`, a card in `#/nastaveni`) switch it off, set its
intensity (`AMBIENT_KEY`, applied at once and kept), say what it does now and why, and explain
every colour and motion from the same tables.

## What it does not do

It is not a second renderer of the athlete: no skeleton is drawn, only the field it stirs; the
3D component (feat/biomech-3d) stays the only 3D renderer. A pulse is a wrist-speed peak, not a
recognised punch: the training view counts and grades punches. It never covers content (the
layer is below everything and takes no pointer events) and never sends anything anywhere.

## How it is held

`tests/unit/ambient.test.ts` holds the colour maths, the budget for every kind on both
stylesheets in both themes (tokens read from `src/styles.css`, `src/landing/landing.css` and
Tailwind's own theme), every decision of the policy, the kinds of every route and entity, the
signal's pulses on the demo athlete's punches, and the stored choice.
`tests/e2e/ambient.spec.ts` checks in Chromium that the layer renders inked pixels behind the
content of every page, follows the kind and the theme, follows the live pose while
training, pauses when hidden, shows a still under reduced motion, paints CSS under save-data
without fetching the sketch, steps down on a weak or slow device, removes itself on failure,
keeps the settings, and keeps every text over it at AA while axe agrees; it also records the
frame time and the main-thread share with the layer on and off. `tests/e2e/prod.spec.ts`
measures the same on production after every deploy.
