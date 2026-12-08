---
schema: feature/v1
id: boxing-techniques
kind: feature
title: Punches, defence, footwork, pivots, combinations and stance, recognised and graded
short_title: Boxing techniques
headline: Every basic punch (head and body), defences, footwork, pivots, combinations and the stance recognised in shadowboxing, each punch graded, the session marked and a rank earned.
summary: src/analysis/techniques.ts holds one row per technique; src/analysis/shadowbox.ts reads straight punches to the head and the body, hooks, uppercuts, body hooks, body uppercuts and overhands, src/analysis/defence.ts the slip, roll, duck, block and parry, src/analysis/footwork.ts steps forward, back and to each side, shuffles, pendulum steps, angle steps, circling, switches of stance and lead- and rear-foot pivots (a lead pivot after a lead hook is a check hook), and the run of punches names the 1-2, 1-1-2, 1-2-3, 1-2-3-2, 1-6-3-2, 1-2-pivot and 1-back combinations; src/analysis/grading.ts scores each punch, grades the session and ranks the journal.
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

Footwork is read from the feet (ankle, heel and toe) in the picture, in the person's own torso
lengths: sideways steps from where the feet stand, steps towards or away from the camera from the
body growing or shrinking in the picture, pivots and switches of stance from the turn of the hips
and shoulders with one foot planted. A move that follows a punch within the combination gap closes
the combination (1-2 and a pivot, a jab and a step back).

The punch list follows the `England Boxing Coaching Handbook Part 1 (v8, 2022)`: stance, guard and
footwork (pp. 66-69), straight lead and rear hand to the head and the body (pp. 72-75), bent-arm
punches (pp. 76-79), the push away (step back) and the side step, where the foot nearer the
direction moves first (pp. 86-87). Pivots, the shuffle, the pendulum step, the switch of stance
and circling come from common coaching practice; that handbook does not list them.

Every technique and combination has a guide (`#/navody?t=<id>`, `src/guides/techniques.ts`):
mechanics, kinetic chain, faults and fixes, drills with a runnable demo, variants, a progression
tied to the grading, and the camera's reliability, all numbers quoted from the constants.

## What it does not do

It marks techniques the camera cannot tell apart reliably as experimental, and gives no rank
before a punch was graded. It reads no footwork without both feet in view (a desk camera), never
grades footwork, and accuracy on people is not measured: every rule is held by the synthetic
athlete's drills.

## On the landing

- Title: "Boxerské techniky"
- Title (en): "Boxing techniques"
- Line: "Každý základní úder na hlavu i na tělo, kryty, práce nohou a kombinace, rozpoznané ve stínovém boxu a oznámkované."
- Line (en): "Every basic punch to the head and body, defences, footwork and combinations, recognised while you shadowbox and graded."
- Opens: `app/#/trenink?mode=auto&src=demo&demo=shadowbox`
- Action: "Ukázka shadowboxu"
- Action (en): "Shadowboxing demo"
