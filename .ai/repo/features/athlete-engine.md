---
schema: feature/v1
id: athlete-engine
kind: feature
title: A synthetic athlete whose every move is known, seen through a camera that makes mistakes
short_title: Synthetic Athlete Engine
headline: Scenarios composed from named motions, the ground truth known by construction, a simulated camera that adds noise, hides joints and loses frames, and the coach compared with what really happened.
summary: src/athlete compiles a versioned scenario (boxer.scenario/v1) of motions and operators into a deterministic, random-access ground truth with stance and handedness kept apart; an observer turns it into the landmarks a pose model would report; src/replay/synthetic.ts runs them through the app's own coach and pairs what it recognised with what was done; the demo athlete is a facade over it, held to the old athlete by a test; the landing's laboratory drives it live.
status: active
weight: 28
domain: project
rules: [project.athlete-truth-independent, project.new-code-tested, project.e2e-covers-ui, project.readme-derived]
docs: [docs/athlete.md, docs/replay.md, docs/testing.md]
adrs: [adr-0005]
related: [camera-recognition, boxing-techniques, landing]
tags: [synthetic, testing, determinism, replay]
---

## What it does

A scenario is JSON: an athlete (stance, handedness, proportions) and a tree of motions under
sequence, repeat, loop, delay, parallel, time scale, mirror, transform and blend. The engine
answers what the athlete did at any millisecond, the observer what a camera would have seen, and
the comparison what the coach recognised against the truth. The builders are plain functions,
the format validates with a path for every error, and a scenario's hash names it exactly.
Steps, pivots and switches of stance carry the athlete's place, turn and leading side from motion
to motion, resolved when the scenario is compiled, so any time can still be asked for on its own.

## What it does not do

It is kinematic: no mass, force or balance. What the coach counts on it is consistency with the
engine, not accuracy on people; that is measured only on recordings of people.
