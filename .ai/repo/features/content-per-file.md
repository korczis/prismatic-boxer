---
schema: feature/v1
id: content-per-file
kind: feature
title: Exercises are scripts and thresholds are files, one per definition
short_title: Content per file
headline: One file per threshold and per exercise; push-ups are a Rhai script the WebAssembly kernel runs, and the analyser laboratory turns its thresholds.
summary: content/ holds the definitions, scripts/content.mjs checks them and derives the kernel's and the app's tables, and the kernel runs each exercise script in a sandbox once per frame. Push-ups are the first domain; its decision record plans the rest.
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
each push-up slider is a parameter of the script and links to its threshold's file.

## What it does not do

A script has no fallback: when it does not load or fails, the app says so, push-ups are not counted
and everything else goes on. The other exercises are still TypeScript (I038).

## On the landing

- Title: "Cvik jako soubor"
- Title (en): "An exercise is a file"
- Line: "Jeden soubor na každý práh a cvik; kliky jsou skript v Rhai, který spouští jádro ve WebAssembly."
- Line (en): "One file per threshold and per exercise; push-ups are a Rhai script the WebAssembly kernel runs."
- Opens: `projekt/#f-content-per-file`
- Action: "Záznam funkce"
- Action (en): "Feature record"
