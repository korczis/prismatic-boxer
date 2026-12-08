---
schema: feature/v1
id: ar-targets
kind: feature
title: Virtual focus mitts over the camera picture, hit by recognised punches
short_title: AR pads
headline: AR lapy - virtual pads placed from your own shoulders, hit only by punches the camera recognises, scored live and saved as one training.
summary: src/ar/ places the pads from the pose, judges hits with the shadowbox analyser, plays the demo athlete as a sparring partner and opens an optional WebXR session; src/ui/ar.ts is the #/ar view with live charts and its Czech manual, docs/ar.md the method.
status: draft
weight: 45
domain: spatial
rules: [project.everything-interlinked, project.readme-derived, project.e2e-covers-ui]
docs: [docs/ar.md]
adrs: [adr-0001, adr-0002, adr-0005]
related: [boxing-techniques, camera-recognition, biomechanics-hud, journal-history]
tags: [ar, webxr, shadowbox, training]
---

## What it does

Pads appear next to the athlete's body in the sequence of a drill (combinations from the
analyser's own table, on a beat the person sets), each with its punch number. A pad is hit only
by a punch the shadowbox analyser recognises, thrown by the right hand, whose fist landed on the
pad. The drill waits for a held guard in a good picture and pauses when nobody is in view. Hits, misses, accuracy and reaction times are charted live and the
drill is saved as one journal record. The wrist trails, the hit cones and the guard are drawn
over the picture. Where the browser offers WebXR, an immersive preview shows the demo drill's pads.

Every hit and miss is also a plain data event (`padHitEvents`, `PadHitEvent`) that other code
reads without the view, the hook for a 3D replay.

## What it does not do

It does not measure impact: a hit is a landing point and a speed, never a force. The pad
positions are measured on the demo athlete. The WebXR preview judges nobody's punches.

## Condition for leaving experimental

A labelled landmark trace of real punches, from a person who consented, replayed through
`padHitEvents`. Until then every number behind this feature comes from the synthetic athlete.

## On the landing

- Title: "AR lapy"
- Title (en): "AR pads"
- Line: "Virtuální lapy podle tvých ramen; trefí je jen úder, který kamera pozná, a celé kolo se uloží jako trénink."
- Line (en): "Virtual pads placed from your own shoulders; only a punch the camera recognises hits them, and the round is saved as a workout."
- Opens: `app/#/ar?src=demo`
- Action: "Vyzkoušet na ukázce"
- Action (en): "Try it on the demo"
