---
schema: adr/v1
id: adr-0008
kind: adr
title: The product speaks Czech; code, documents and records are English
status: superseded
date: 2026-12-08
superseded_by: adr-0014
tags:
  - ui
  - language
provenance:
  origin: authored
  derived_from:
    - file:src/ui/labels.ts
---

# 8. The product speaks Czech; code, documents and records are English

> Superseded on 2026-12-08 by [ADR 0014](0014-the-served-web-speaks-czech-and-english-with-a-switcher-and-.md):
> the served web speaks Czech and English. The half about code, documents and records stands
> there unchanged.

## Context

The person BoxER is built for trains in Czech: the owner's brief named the exercises Točení
rukama, Kliky and Shadowboxing, and spoken cues have to be understood with gloves on and the
phone a few metres away. The owner's standing order is that code, documents and records are in
English, with proper nouns kept as they are.

## Decision

- Everything a person sees or hears in the product is Czech: `<html lang="cs">` on the landing
  and the app, labels and counted words in `src/ui/labels.ts`, speech cues with
  `lang = 'cs-CZ'` (`src/device/audio.ts`), routes such as `#/trenink`.
- Counted words agree with the number in the three Czech forms (`countWord`: 1 klik, 2 kliky,
  5 kliků), tested in `tests/unit/ui.test.ts`.
- Source code, comments, tests, commit messages, the README, `docs/` and `.ai/` are English;
  Czech product strings appear there quoted, as the names they are.

## Alternatives rejected

- An English UI: the owner is the first user, and spoken cues in a second language cost
  attention mid-set.
- Internationalisation now: one language is served; a message catalogue would be machinery with
  one entry per key. It stays possible because labels already live in one module.

## Consequences

- A new label goes into `src/ui/labels.ts`, not inline in a view.
- Documentation quotes the Czech strings it describes and explains them in English.
