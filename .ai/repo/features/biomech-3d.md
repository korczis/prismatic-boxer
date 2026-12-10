---
schema: feature/v1
id: biomech-3d
kind: feature
title: A transparent 3D skeleton of every technique, embeddable, data driven and animated
short_title: 3D skeleton
headline: Every technique as a glass body with its bones, joints, hand trails and hits, turnable in 3D, in a gallery, a laboratory with live charts, and any page through <boxer-skeleton> or an iframe.
summary: src/viz3d/ turns landmarks (a technique of the table through the demo athlete, a recording, or frames given as data) into an animated `three.js` scene; layers select their metrics from the metric table, and one shared WebGL renderer draws every skeleton on a page.
status: stable
weight: 25
domain: spatial
rules: [project.viz-ergonomics, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/embedding.md, docs/biomechanics.md]
adrs: [adr-0011, adr-0009]
related: [biomechanics-hud, boxing-techniques]
tags: [biomechanics, viz3d, threejs, embed]
---

## What it does

- `#/galerie`: every technique of `src/analysis/techniques.ts` as a small skeleton that plays by
  itself; one button stops them all; each card opens the technique in the laboratory.
- `#/laborator`: one skeleton with every control (play, scrub, speed, camera presets, orbit by
  mouse, touch and keyboard, maximise and back by a button or Escape), the layers explained, a live chart of the
  clip that seeks the skeleton when clicked, the values of the shown layers in a table, and its
  whole state in the address. `?src=demo` shows the demo athlete live.
- Every page that explains a movement shows it: the guides of techniques and exercises with their
  faults (`#/navody`), the entity pages (`#/k`) and the glossary (`#/slovnik`), with one slider,
  pause, full screen and the moment in the address. It loads when it comes near the screen;
  without WebGL the 2D figure stays (`src/viz3d/panel.ts`, `tests/e2e/viz3d.spec.ts`). Footwork carries the body through the room.
- The training view shows the body live in 3D under the picture (`?3d=1`, a button over the
  picture), off by default; its values are marked as estimates (`src/viz3d/live.ts`).
- In VR (WebXR `immersive-vr`: the Quest browser, Android Chrome with a headset) the laboratory
  and every figure in full screen offer "Prohlédnout ve VR": the skeleton at true size to walk
  around, the joint values beside the joints, the controllers playing, pausing, scrubbing and
  slowing it; where the device has `immersive-ar` it stands on the room's floor. The page's one
  renderer goes into the session; the button shows only where the browser says yes, and its code
  loads on the click (`src/viz3d/xr-button.ts`, `src/viz3d/immersive.ts`; tested in Meta's IWER
  emulator, `tests/e2e/viz3d.spec.ts`).
- `<boxer-skeleton>`, `mountSkeleton()` and `embed/?technique=…`: the same view on any page.
  Hits come with a flash, a shockwave, a force arrow and the target pad; a hit is a punch
  the kernel counted, and its force is the kernel's estimate.

## What it does not do

Depth from one camera is an estimate: a body turned away from the lens is drawn as MediaPipe
guesses it. The force of a hit is a mean over the stroke from the forearm and hand's energy, not
a measured impact.

## On the landing

- Opens: `app/#/laborator`
- Plays: `technique=hook camera=three-quarter`
