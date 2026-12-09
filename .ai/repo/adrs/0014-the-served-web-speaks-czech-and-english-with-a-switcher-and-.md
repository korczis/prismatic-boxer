---
schema: adr/v1
id: adr-0014
kind: adr
title: The served web speaks Czech and English, with a switcher and language detection; code, documents and records stay English
status: accepted
date: 2026-12-08
tags:
  - ui
  - language
  - i18n
supersedes:
  - adr-0008
related:
  - rule:project.bilingual-web
  - file:src/i18n/scheme.mjs
  - file:src/i18n/t.ts
  - file:src/i18n/html.ts
  - file:content/i18n/terms.json
  - file:scripts/gates/i18n.mjs
  - test:tests/unit/i18n.test.ts
  - test:tests/e2e/i18n.spec.ts
provenance:
  origin: authored
  derived_from:
    - file:.ai/repo/project/consultations/2026-12-08-bilingual-web.md
---

# 14. The served web speaks Czech and English, with a switcher and language detection

## Context

ADR 0008 made BoxER Czech only: one language served, so a message catalogue would have been
machinery with one entry per key. On 2026-12-08 the owner ordered, verbatim:

> "cely web od ted navzdy ( .ai / majordomus ) musi byt dvoujazycne ( cz + eng ) + prepinac +
> automaticka detekce jazyka"

Four follow-up questions were asked and answered the same day; the questions and answers are
recorded verbatim in
[the consultation record](../project/consultations/2026-12-08-bilingual-web.md). In short:
a browser that is neither Czech nor Slovak gets English; the rule binds BoxER now and is proposed
for the fleet once proven here; only the served web is bilingual, while the README, `docs/` and
`.ai/` stay English; the postpartum programme goes ahead. Three independent analysts reviewed the
design below and agreed on it.

Thousands of lines of Czech already live in `src/`. Translating them in one change would be a
change nobody can review, so the decision separates the foundation from the extraction.

## Decision

- **Every page in both languages.** Czech keeps the addresses it has always had (`/`, `/app/`,
  `/projekt/`, `/embed/`), so no existing link breaks. English mirrors them under `/en/`
  (`/en/app/`, `/en/projekt/`, `/en/embed/`), built at build time from the same sources: the
  build copies each page to its mirror (`writeMirrors`, src/i18n/html.ts) and one Vite plugin
  makes each copy the language its address names. Hash routes (`#/trenink`), queries and section
  anchors are the same in both languages. The scheme (languages, prefixes, pages, the helpers that
  name a page in another language) is one module, `src/i18n/scheme.mjs`, read by the app, the
  plugins, the generators and the gates alike.
- **The catalogue is data.** Words live in `content/i18n/<namespace>.json`, each message
  `{ "cs": "…", "en": "…" }` side by side, in a small ICU-like syntax (placeholders `{name}`,
  plurals `{n, plural, one {…} few {…} other {…}}` through `Intl.PluralRules`). A definition file
  that carries words uses `LocalizedText`, declared once in
  `content/schema/localized-text.schema.json`. `scripts/content.mjs` derives
  `src/i18n/generated.ts` from the catalogue (every key as a type, so an unknown key fails the
  type check, and each message's parameters) and `public/sitemap.xml` from the scheme.
- **One place decides the language.** A page knows its language from its own `<html lang>`;
  `src/i18n/locale.ts` gives it to `t()`, to every `Intl` formatter and to the speech voice.
- **Detection.** The URL's prefix decides first, then the stored choice (`localStorage`
  `boxer.lang`), then `navigator.languages` (Czech or Slovak gives Czech, anything else English).
  The one automatic redirect happens client-side, on the bare root entry only, at most once per
  session when the browser decided it, and never for a crawler (src/i18n/entry.ts). Every deeper
  address is the language it names.
- **The switcher** is a Flowbite link in the landing's navbar (from `lg` the globe and the
  two-letter code, in the row of links at every width) and in the app's shell (top bar from `sm`,
  the sidebar and drawer always). It shows the language it leads to in that language, its
  accessible name says it in both, and it keeps the route, query and hash and stores the choice.
- **The head** of every page carries `<html lang>`, `<link rel="alternate" hreflang>` for each
  language and `x-default`, `og:locale` with `og:locale:alternate`; the sitemap lists every page
  with its alternates. `x-default`, the page for a browser no language matches, is the English
  address (`X_DEFAULT_LOCALE` in the scheme), because the owner decided such a browser gets
  English; Czech stays the default only in that it keeps the addresses without a prefix.
- **Enforced.** Rule `project.bilingual-web` and its gate `scripts/gates/i18n.mjs` refuse a
  message missing or empty in a language, placeholder sets that differ, a plural without a
  category its language needs, Czech equal to English unless marked `same: true`, a built page
  without `lang`, `hreflang`, `og:locale` or its sibling, and a Czech literal in `src/**` or a
  page's source outside the catalogue. The files not yet extracted are listed with their counts
  in `scripts/gates/i18n-allowlist.json`, which may only shrink: every new string is bilingual from
  the day this lands, and each extraction slice empties part of the list.
- **Honest while incomplete.** An English page whose part is not yet extracted marks that part
  `lang="cs"` (the body of a mirror not yet extracted, the root of an app view not yet extracted),
  so a screen reader reads Czech as Czech.
- **English usage.** English is plain and idiomatic; boxing terms follow common English usage
  (jab, cross, hook, uppercut, guard, stance, pivot). The table in `content/i18n/terms.json` is
  the one every slice follows.
- **Code, documents and records stay English**, as ADR 0008 said: source, comments, tests,
  commits, the README, `docs/` and `.ai/`. Product strings appear there quoted, as names.

## Alternatives rejected

- **A language in the query or the hash** (`?lang=en`, `#/en/...`): the hash already carries the
  app's route, and a crawler indexes neither as a page of its own.
- **English at the root and Czech under `/cs/`**: every link shared so far would change language.
- **Translating at run time from one page**: the head, the title and the social card would stay
  Czech for every crawler and link preview, and the first paint would flash Czech.
- **Machine translation at build time**: the owner reads the English; a wrong boxing term or a
  wrong medical word is worse than a Czech one.
- **A dependency (i18next, FormatJS)**: the subset needed (placeholders, plurals, numbers) is a
  hundred lines that the gate, the generator and the app share; a library would be read by only
  one of them.
- **Extracting everything in this change**: thousands of lines nobody could review. The
  shrinking allowlist makes the rest due without letting new Czech in.

## Consequences

- A new word on the web is a message in `content/i18n/` with both languages, read with `t()`;
  the gate refuses a Czech literal in a file that has none on the list and a count that grows.
- The first slice (the app's shell, its route names, the 404 page and `src/ui/labels.ts`) is
  extracted here; the rest follows in plan issues I060 to I066 (milestone M012): the landing,
  the app's views, the guides, the entities and glossary, the content definitions with the
  techniques and plans, the speech cues, and the social cards per language.
- The Playwright suite runs in Czech by default (`locale: 'cs-CZ'`), so a bare entry stays
  Czech; `tests/e2e/i18n.spec.ts` runs the landing and every route in both languages.
- Once proven here, the rule and the gate are proposed for the Majordomus fleet pack (the
  owner's answer 2).
