---
schema: feature/v1
id: boxing-techniques
kind: feature
title: Punches, defence, combinations and stance, recognised and graded
short_title: Boxing techniques
headline: Punches, defences, combinations and the stance recognised in shadowboxing, each punch graded, the session marked and a rank earned.
summary: src/analysis/techniques.ts reads straight punches, hooks, uppercuts, body hooks, body uppercuts and overhands, the slip, roll, duck, block and parry, the 1-2, 1-2-3 and 1-1-2 combinations and the stance; src/analysis/grading.ts scores each punch, grades the session and ranks the journal.
status: stable
weight: 30
domain: training
rules: [project.new-code-tested, project.e2e-covers-ui]
docs: [docs/recognition.md, docs/glossary.md]
adrs: [adr-0001, adr-0005]
related: [camera-recognition, glossary]
tags: [boxing, recognition, grading]
---

## What it does

While shadowboxing, every punch is named by kind and hand (lead or rear, from the stance), scored
on its extension, retraction, rotation, cover and speed, and counted into combinations. The session gets a school grade from the
mean score of its punches; the overview shows the rank the journal has earned and what the next
one needs.

## What it does not do

It marks techniques the camera cannot tell apart reliably as experimental, and gives no rank
before a punch was graded.
