---
schema: context/v1
id: ai.repo.features
kind: context
title: Product features
description: What this repository's product does for a person, one feature per file, each made of things the other registries already own; every surface that presents a feature is derived from these files.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
---

# Product features

A **feature** is one thing this repository's product does for a person, stated once, in one
Markdown file here (`schema: feature/v1`). The front matter names what the feature is made
of — capability modules, commands, object kinds, rules, documents, decisions, claims, use
cases — each a typed reference the tool validates, and the presentation decisions nothing
can infer: the headline, the order, whether it is featured. Everything else a page or an
API says about a feature is derived from those references and never written here.

The contract is `share/schemas/majordomus/feature/feature.v1.schema.json` of the tool
distribution; a key it does not declare is an error, and a `schema:` version the tool does
not know is refused rather than guessed. The file name is the `id` is the route.

## Discovery

Nothing registers a feature. Declare the source class in `../knowledge/sources.yaml` and
every file here is discovered through the version-control index:

```yaml
  - id: feature
    kind: feature
    discovery: vcs
    pathspec: ':(glob).ai/repo/features/*.md'
    required: false
```

From then on, adding a file is the whole act: `majordomus product list` shows it,
`/api/v1/product/features` returns it, `majordomus://feature/<id>` serves it.

## Checking it

```bash
majordomus product validate     # schema, references with the nearest candidate, floors
```

An empty section is a valid one. This section starts empty on purpose.

## On the landing

The landing page (`src/landing/showcase.ts`) shows every stable or draft feature as a card,
grouped by its `domain`. The schema has no field for the address where a feature is used, so
a record names it in its body, under `## On the landing`, as one line: `- Opens: `app/#/...``
(or another page of the site, under its base). The records stay English only; the card's words
(title, line and call to action of a feature, title and line of a domain) are `{cs, en}` pairs
in `src/landing/showcase.strings.json`, keyed `feature.<id>.<field>` and `domain.<id>.<field>`.
`tests/unit/landing-showcase.test.ts` refuses a record without its pairs and a pair that names
no record.

A record may add a second line, `- Plays: `<key>=<value> ...``, for what the demo athlete plays
on its live card in the landing's carousel: `exercise`, `technique` or `plan` (one of the
registries), `camera` (a preset), `hidden` (joint groups, comma-separated) and `colorBy=speed`.
The landing's news (`src/landing/news.ts`) lists every record a feat change of CHANGELOG.md
names, by the record's id or one of its tags (the lightest `weight` first when several tag the
scope), at the newest release that names it; the carousel shows the entries with a `Plays` line.
`tests/unit/news.test.ts` refuses a `Plays` line no feat change reaches, and
`tests/unit/live-cards.test.ts` one that names nothing the registries hold.

