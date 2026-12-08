---
schema: feature/v1
id: ambient-background
kind: feature
title: Every page has a living background drawn from the app's own signal
short_title: Living background
headline: Živé pozadí - a blurred p5 field behind every page that moves with the demo athlete, makes way for training and 3D, and takes the hue of the page's kind.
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

The signal is the demo athlete (`DEMO` of `src/demo/synth.ts`). The page's own work outranks
decoration (`makeWay()` of `src/ambient/policy.ts`). Where a pose is recognised, the training page
and the AR pads (`posesAt()` of `src/ambient/app.ts`), there is no layer at all: no canvas, no loop,
no blur, since even a still is composited again under every frame of the camera. While a 3D skeleton
is on screen, on any page, the landing's live cards included, it is one still without the blur. The
skeletons' one loop (`src/viz3d/renderer.ts`) says when the first comes and the last leaves
(`RUNNING_EVENT` of `src/viz3d/running.ts`); no list names the pages that have one.

The page's kind sets the hue and the motion (`LOOKS`, `MOTIONS` in `src/ambient/kinds.ts`). An
entity's kind is its registry's (`src/entities/registry.ts`), read from the address by `appKind()`
(`#/k/<kind>`, `?kind=`, `?group=` or the group of `?term=`); every route of `src/ui/routes.ts` has its own (`ROUTE_KIND`). A page may also call
`ambient.set({ palette, intensity })`.

The colours are theme tokens resolved in the browser (`src/ambient/tokens.ts`), the glowing shade of
the kind's colour family and the brand's primary; in the light theme a pastel of them. The layer's
opacity is `budget()` of `src/ambient/palette.ts`: the highest at which every mix of its
colours, over every surface it shows through, keeps every text token (`TEXT_TOKENS`) at
`AA` + `AA_MARGIN`. Translucent strokes rounded to whole levels drift past the colours they are drawn
in, so the sketch clamps its canvas after every frame to `bounds()` of those colours, the darkest
and the lightest pixel the budget counted.

Cost and respect (`decide()` and `degrade()` of `src/ambient/policy.ts`): the full tier draws at
`TIERS.full.scale` of the screen and at most `TIERS.full.fps`; a device with at most `LOW_CORES`
cores or `LOW_MEMORY_GB` GB gets the lite tier; a run whose median frame
(`src/ambient/meter.ts`: the last `MEASURE_FRAMES`, after `WARMUP_FRAMES`) costs more than
`FRAME_BUDGET_MS`, or comes more than `LATE_FACTOR` times later than the tier asks (the blur is
the compositor's work, which the sketch cannot time), steps down a tier, and lite steps down to
a still. A step down or a failure holds until the page is loaded again or the person uses the
switch (`limit()`). The sketch is fetched when the page is idle, after its own first render.
Reduced motion draws one still; save-data paints a CSS gradient and never downloads the sketch;
a hidden tab, an off-screen layer or `IDLE_MS` without any input pauses it; an
exception in the sketch removes the layer. The service worker stores the sketch on first use, not
on install (`LAZY_MODULES` of `src/pwa/precache.ts`, beside the 3D engine); offline without it, the page shows the CSS
gradient, does not reload itself for a lost decoration, and asks again when the network is back. A height change
within `KEEP_HEIGHT` (a phone's address bar) leaves the canvas alone, and paper shows no layer.

The settings (`src/ambient/settings.ts`, a card in `#/nastaveni`) switch it off, set its
intensity (`AMBIENT_KEY`, applied at once and kept), say what it does now and why, and explain
every colour and motion from the same tables. The landing and the project page have the same
switch in their navbar (`[data-ambient-toggle]`; in the menu on the narrowest phones), so moving content can
be stopped where it moves (WCAG 2.2.2). Other open tabs follow the choice; with the storage
blocked it holds for the page.

## What it does not do

It is not a second renderer of the athlete: no skeleton is drawn, only the field it stirs; the
3D component (`src/viz3d/`) stays the only 3D renderer. A pulse is a wrist-speed peak, not a
recognised punch: the training view counts and grades punches. It never covers content (the
layer is below everything and takes no pointer events) and never sends anything anywhere.

## How it is held

`tests/unit/ambient.test.ts` holds the colour maths, the budget for every kind on both
stylesheets in both themes (tokens read from `src/styles.css`, `src/landing/landing.css` and
Tailwind's own theme), every decision of the policy, the kinds of every route and entity,
that every view with a camera (read from the sources) has no layer, the
signal's pulses on the demo athlete's punches, and the stored choice. `tests/unit/viz3d.test.ts` holds the skeletons' signal.
`tests/e2e/ambient.spec.ts` checks in Chromium that the layer renders inked pixels behind the
content of every page, follows the kind and the theme, is wholly off while training, stands still beside a 3D skeleton (guides, glossary, landing cards) and moves again without one, is
fetched only after the page's first render, pauses when hidden, shows a still under reduced motion, paints CSS under save-data
without fetching the sketch, steps down on a weak or slow device and remembers it, removes itself on failure, keeps one loop
after tab switches, leaves the page's canvases scrollable by touch, keeps its picture through a
resize, obeys the settings, the navbar switch and another tab, and keeps every text over it at AA
on every view in both themes, with a screenshot proving the model counts what the screen shows;
axe judges the pages without the layer (`withoutLayer()`), since over a canvas it judges nothing; it also records the
frame time and the main-thread share with the layer on and off.
`tests/e2e/pose-rate.spec.ts` logs the pose rate with the background on, off and as a still layer,
on one runner, for every pull request that changes `src/ambient/`. `tests/e2e/prod.spec.ts`
measures the same on production after every deploy.

## On the landing

- Title: "Živé pozadí"
- Title (en): "Living background"
- Line: "Rozmazané pole za každou stránkou se hýbe s ukázkovým sportovcem a ustoupí tréninku; vypneš ho v nastavení."
- Line (en): "A blurred field behind every page moves with the demo athlete and makes way for training; switch it off in the settings."
- Opens: `app/#/nastaveni`
- Action: "Otevřít nastavení"
- Action (en): "Open the settings"
