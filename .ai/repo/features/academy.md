---
schema: feature/v1
id: academy
kind: feature
title: A curriculum derived from everything the app recognises
short_title: Academy
headline: Akademie - a course for the exercises and for each kind of technique, every lesson with a page to read, a demo to watch and a camera to try it, ordered from punches to combinations and done from the journal.
summary: src/academy/curriculum.ts derives the courses from the entity world of src/entities/ (the exercise kind and every technique kind), orders a combination after the techniques its TECHNIQUES seq is made of, and reads each lesson's state from the journal or from a tick kept on the device (ACADEMY_KEY); src/ui/academy.ts draws it at #/akademie?course=.
status: stable
weight: 26
domain: learning
rules: [project.everything-interlinked, project.new-code-tested, project.e2e-covers-ui, project.bilingual-web]
docs: [docs/app.md, docs/architecture.md]
related: [library, entity-pages, boxing-techniques, guided-routine, journal-history]
tags: [academy, curriculum, lessons, techniques, progress]
---

## What it does

A course per kind the app teaches by movement: the exercises first, then every technique kind of
the registry (`courseKinds`). Its lessons are the kind's rows; a combination comes after the
punches and footwork it is made of (`depthOf` over `TECHNIQUES` `seq`), and names them as the
lessons to take first. Each lesson leads to its entity page (understand), the demo athlete
doing it (watch, where a demo programme plays its motion), and the training view in front of the
camera (try it). A lesson is done when the journal holds a training of it (`exerciseCount`,
`techniqueCount`), or when the person ticks it; the ticks stay on the device (`ACADEMY_KEY`). The
page shows the whole academy's progress, each course's, and the next lesson whose prerequisites are
done (`tests/unit/academy.test.ts`, `tests/e2e/academy.spec.ts`).

## What it does not do

It holds no lesson text of its own: every title, summary and figure is the entity's. A stance is
never stored in the journal, so only a tick finishes it; and a tick is a person's word, not a
measurement.

## On the landing

- Opens: `app/#/akademie`
- Plays: `technique=uppercut`
