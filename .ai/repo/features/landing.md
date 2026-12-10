---
schema: feature/v1
id: landing
kind: feature
title: The landing page shows the real recognition running
short_title: Landing
headline: Pohotovost pro tvou techniku - the story told as a hospital chart, with the synthetic athlete and the real analysers running live on the page.
summary: The landing (index.html, src/landing/) draws the kinematic athlete with p5.js, runs it through the same Coach the app uses, shows every exercise and technique as a live 3D card that leads into the app, and charts the elbow angle and arm-circle angle against exported thresholds; every section links to the code it describes.
status: stable
weight: 10
domain: project
rules: [project.viz-ergonomics, project.everything-interlinked, project.flowbite-gate, project.mobile-first, project.e2e-covers-ui]
docs: [README.md, docs/architecture.md]
adrs: [adr-0001, adr-0005, adr-0007, adr-0008]
related: [camera-recognition, readme-figures]
tags: [landing, p5, echarts, alpine, flowbite]
---

## What it does

It explains BoxER (Box + ER, an emergency room for your technique) section by section, each
step naming the mechanism behind it. Live cards show every exercise and boxing technique in
motion. The page also charts measured motion and starts the app in camera, demo or routine mode.
A laboratory runs the athlete at a chosen speed and camera noise through the app's live
biomechanics charts; further sections show the Prismatic family, the algoglyph physics and what
is new in the app: the news (`#novinky`, `src/landing/news.ts`) is every feature record that a
feat change of the changelog names by its id or a tag, release by release, and each entry whose
record has a `Plays` line is a live card of the carousel (`#ukazky`) that plays the demo athlete
through the shared 3D skeleton and links to the feature's place in the app and to its entry. The footer links the app, the docs and the family, and lists the owner's
projects BoxER is built on, from `src/landing/ecosystem.ts`.

### Honest claims (plan issues I014 and I025)

- The hero states the method (MediaPipe Pose on the device, then rules with exported
  thresholds; no trained classifier) and the sample behind it, read from `src/landing/evidence.ts`.
- "Metoda a vzorek" (`#metoda`) shows the labelled synthetic sample (events per exercise and
  negative stretches, summed from the same truth the replay harness scores), the real-person
  sample (`REAL`, which a unit test checks against `tests/fixtures/traces/`), and the pilot's
  stage B (`STAGE_B`, which a unit test reads back out of `docs/roadmap.md`). The page asks
  `mayClaimAccuracy` before it shows an accuracy figure: reps, people, phones and negative
  segments must all reach stage B.
- The visitor replays the labelled synthetic trace through the app's jitter filter (the kernel's
  TypeScript twin) and coach in the page and adds camera noise (`?rnoise=`). The result is shown
  as it is, a punch lost to the filter at the trace's frame rate included; a unit test holds the
  counts of every slider position. Each exercise shows its counts against the labelled n, never a
  ratio, stacked so they fit on the narrowest phone width the mobile-first gate
  ([`tests/e2e/mobile-first.spec.ts`](../../../tests/e2e/mobile-first.spec.ts)) checks.
- The hero athlete and the virtual camera read a joint's confidence by the app's one rule
  (`visibility` in `src/analysis/geometry.ts`): a missing, NaN or infinite confidence is unseen,
  so it is neither drawn nor counted in the framing.
- The number and the names of the exercises in the copy come from `EXERCISES`: the meta
  description, the triage station, the diagnosis (which analysers are Rhai scripts, from
  `EXERCISE_FILES`) and where to put the phone (each guide's camera facing). The hero and the
  laboratory offer every exercise the synthetic athlete performs alone (`programmeFor` in
  `src/landing/motions.ts`), then its faults.
- Every mark leads to its place in the app (liveness audit of 2026-12-09, plan I068-I073): each
  station of the chart and of the pipeline, each teaser number (the frames sent off the device are
  `uploadCalls()`, counted in `src/` by the build), each algoglyph plate's rows (the snapshot's
  day beside its count), each Po porodu style (`#/po-porodu?style=`), each feature of
  `/projekt/` with an app `Opens`. The navbar is built from the page's own sections; the
  routine's numbers are the default routine's (`src/landing/control.ts`).
  `tests/e2e/regions.spec.ts` clicks every one of them.
- The plan count and the glossary (count and one term per group) are whole-card links
  (`data-card`) into the app, derived from `PLANS` and `GLOSSARY`.
- The gate `scripts/gates/claims.mjs` (run by `scripts/gates/run.mjs`, so by gate `gates`)
  refuses a typed percentage or an accuracy figure in the landing source, `index.html` or the
  built pages without a stated sample size (for an accuracy word only `n = …` counts as one). It
  reads whole string expressions, text nodes with their neighbours, and `content`, `alt`, `title`
  and `aria-label`; `tests/unit/gates.test.ts` proves it refuses.

### The framing check, on a virtual camera and then on the visitor's own

- "Zkontroluj záběr" (`#zaber`) moves a virtual camera over the synthetic athlete (presets,
  zoom and pan sliders, motion picker, pause, full screen with its controls and Escape; state in
  `?vf=&vz=&vx=`, `?max=zaber`). The app's own `assessFraming` and `framingOverlay` judge every
  frame; the joints seen are listed below the picture. Push-ups have their own presets, because
  lying down the check judges neither size nor centre.
- Expandable sections explain how to use it, what each advice means with its thresholds read
  from `src/vision/framing.ts`, what to do about it, and what the check cannot tell.
- "Trénovat s kamerou" opens the training, where the person starts the camera. "Zkontrolovat
  záběr" in the hero and the section's call to action open the app's camera with
  the framing overlay at once (`APP_ROUTES.framing`), and say that the training records what it
  recognises; `tests/e2e/landing-framing.spec.ts` runs it from
  the landing to an `ok` verdict on Chromium's fake camera.

### Live cards (plan issue I040)

- "Technika v pohybu" (`#cviky`) has one card per row of `EXERCISES` and `TECHNIQUES`, filtered by
  group (`src/landing/tiles.ts`); a new row is a new card with no edit. A card is one link
  (`data-card`) to the row's page in the app; `tests/e2e/cards.spec.ts` judges the section.
- A card on screen mounts the shared 3D skeleton (`<boxer-skeleton>`, `src/viz3d/`) over its still
  and drops it when it leaves, so the WebGL renderer loads with the first card seen and the page holds one
  WebGL context. An exercise is played from frames of its guide's motion, a technique by its id.
- "Nastavit" under a card opens its speed, view, side, stance (boxing only), pause, full screen
  and links to the guide and the 3D laboratory. The address keeps it
  (`?card=&cs=&cv=&cd=&ct=`, `?cg=` the group, `?cp=0` paused, `?max=karta`).
- Under reduced motion the cards are stills and the renderer loads only for a card the person opens
  or after they press play. When the 3D code does not load, the stills stay and the page says so.
- The analyses card shows the weekly load of the demo journal, labelled as demo data, or the
  visitor's own journal when this browser has one. The threshold gauge replays the synthetic
  athlete through the real coach and shows the training overlay's gauge (`?gauge=`).
- The hero athlete stays p5 (it is on screen at first paint, where the WebGL renderer must not load) and the
  virtual camera stays 2D (the framing overlay judges image coordinates).

### Every feature, and how BoxER is built, from the repository

- "Co BoxER umí" (`#funkce`, after the hero) has one card per stable or draft record of
  `.ai/repo/features`, grouped by the record's `domain` in the domains' weight order
  (`src/landing/showcase.ts`, `featureGroups`). A card is one link (`data-card`) to the
  record's `Opens` address, with its status badge (`stable`, `draft`; a `deprecated` record is
  listed nowhere) and its call to action. The address is the record's `## On the landing`
  line `Opens`; the words are `{cs, en}` pairs keyed by the record in
  the catalogue's showcase namespace (`content/i18n/showcase.json`) (`feature.<id>.title`), since the records stay English. A
  new record is a new card with no landing edit; without its pairs it still appears, in its
  English words, linked to its anchor on the "under the hood" page, and
  `tests/unit/landing-showcase.test.ts` (`copyFindings`) refuses that in this repository.
  The plan catalogue follows, by family (`programmeFamilies`, the levels of `PLANS`).
- "Jak je BoxER postavený" (`#jak-je-postaveny`) tells the `.ai` layer, Majordomus supervision,
  the Rust kernel with its Rhai scripts and local-only privacy; every number in it
  (`repoFacts`: rules in force and how many block, decisions, features, gates, declared tests,
  releases, closed plan issues, kernel tests and exercise scripts) is counted from the files at
  build time and shown beside the file it was counted in, with the commit it was counted at.
  The `project` domain's features are its cards.
- Every section ends with one call to action (`data-cta`), the whole width on a phone;
  `tests/e2e/landing-story.spec.ts` follows each at a phone's and a desktop's width in
  both themes.
- The new words are messages of the catalogue's showcase namespace (`content/i18n/showcase.json`), read with `tr`, ready for
  the English pages.

ECharts loads when the vital-sign charts come near the screen, not with the first paint. Each
vital-sign and laboratory chart fills the viewport by its button and returns with Escape
(`src/ui/viz-frame.ts`, the app's own helper).

## What it does not do

It records nothing: the landing's simulator keeps no journal. It claims no accuracy on people:
nobody has measured it yet. The virtual camera shows the synthetic athlete without measurement
noise; on a real camera light, clothing and gloves matter too.

## On the landing

- Opens: `projekt/#f-landing`

## Existence

- api: not applicable, a page that tells the story; the data it shows live (exercises, techniques, changes) is served by those resources
- mcp: not applicable, a page that tells the story; an assistant reads what it shows through the exercises, techniques and changelog tools
