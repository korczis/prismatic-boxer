---
schema: feature/v1
id: content-per-file
kind: feature
title: Exercises are scripts and thresholds are files, one per definition
short_title: Content per file
headline: One file per threshold and per exercise; push-ups, squats, arm circles, jumping jacks, lunges and the plank are Rhai scripts the WebAssembly kernel runs, and the analyser laboratory turns their thresholds.
summary: content/ holds the definitions, scripts/content.mjs checks them and derives the kernel's and the app's tables, and the kernel runs each exercise script in a sandbox once per frame. Push-ups were the first domain, squats the second, arm circles the third, jumping jacks the fourth, lunges the fifth and the plank the sixth; the decision record plans the rest.
status: stable
weight: 35
domain: project
rules: [project.content-per-file, project.wasm-kernel-tested]
docs: [docs/content.md, docs/wasm.md]
adrs: [adr-0012]
related: [wasm-kernel, analyser-lab]
tags: [content, rhai, wasm]
---

## What it does

A threshold is changed in one JSON file, an exercise's logic in one script. The app, the kernel,
the guides and the documentation follow. In the analyser laboratory (`#/analyzator?ex=pushups`)
each push-up, squat, arm-circle, jumping-jack, lunge and plank slider is a parameter of its script and links to its threshold's file.
Each script is held to the golden outcomes its TypeScript analyser wrote before it was deleted, on
every trace, programme and motion at every frame rate of `RATES` (`tests/unit/content-parity.test.ts`).

## What it does not do

A script has no fallback: when it does not load or fails, the app says so, push-ups, squats, arm
circles, jumping jacks and lunges are not counted and the plank is not timed, their landing charts
say why, and everything else goes on. Shadowboxing and its techniques are still TypeScript (I047).

## On the landing

- Opens: `projekt/#f-content-per-file`
