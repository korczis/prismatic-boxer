---
id: project.bilingual-web
version: 1
kind: rule
title: The served web speaks Czech and English, every page and every message in both
description: Every page of the site exists in Czech at its own address and in English under en/, with <html lang>, hreflang alternates, og:locale and a switcher; every word a person reads comes from the catalogue in content/i18n with both languages; scripts/gates/i18n.mjs refuses a missing language, mismatched placeholders, untranslated text, a page without its sibling or its language marks, and any new Czech literal outside the catalogue (ADR 0014).
statement: Put every word the web shows or speaks into content/i18n/<namespace>.json as `{ "cs": "…", "en": "…" }` (both non-empty, the same placeholders, every plural category the language needs, `same: true` only where both are rightly the same text) and read it with `t()` or a `{{t:<key>}}` placeholder; give a definition file's words as LocalizedText (content/schema/localized-text.schema.json); build every page in both languages through src/i18n/scheme.mjs (Czech without a prefix, English under en/) with `<html lang>`, an hreflang alternate for each language and x-default, `og:locale` and the switcher; keep `node scripts/gates/i18n.mjs` green, and lower scripts/gates/i18n-allowlist.json with `--shrink` whenever a file sheds Czech, never raising or adding an entry; carry two languages nowhere else (no `{cs, en}` object in src/ outside the catalogue and LocalizedText). README, docs and .ai stay English.
status: active
class: blocking
depends_on: [project.new-code-tested@1, project.e2e-covers-ui@1]
tags: [i18n, language, ui, seo, accessibility, ci]
x-majordomus:
  tests: [scripts/gates/i18n.mjs, tests/unit/i18n-gate.test.ts, tests/unit/i18n.test.ts, tests/e2e/i18n.spec.ts]
---

# Rationale

The owner, 2026-12-08: "cely web od ted navzdy ( .ai / majordomus ) musi byt dvoujazycne
( cz + eng ) + prepinac + automaticka detekce jazyka". The answers that bound it (English for
every browser that is neither Czech nor Slovak; BoxER now, the fleet later; only the served web,
documentation English) are in `.ai/repo/project/consultations/2026-12-08-bilingual-web.md`, the
design in ADR 0014. A language added by hand drifts: a key missing in one language, a placeholder
renamed in one of them, or a page shipped only in Czech is found by a visitor, not by review.
The gate finds them first.

# Required behaviour

- **Catalogue.** Every message of `content/i18n/` has non-empty Czech and English, the same
  placeholder names in both, and in each plural every category whole numbers reach in its
  language (Czech one, few, other; English one, other). Czech equal to English is marked
  `same: true`, and only then. `scripts/content.mjs --check` derives `src/i18n/generated.ts` and
  `public/sitemap.xml` from it and refuses a stale copy.
- **Code.** A word is read with `t('<namespace>.<key>', params)` (typed: an unknown key fails
  `tsc`) or, in a page's source, a `{{t:<key>}}` placeholder. Numbers, dates and the speech voice
  take their language from `src/i18n/locale.ts`, never a hard-coded `'cs-CZ'`.
- **Pages.** Each page of `src/i18n/scheme.mjs` is built at its Czech address and under `en/`,
  each with `<html lang>` of its address, `<link rel="alternate" hreflang>` for every language
  and `x-default` (the English address: a browser no language matches gets English),
  `og:locale` (and `og:locale:alternate`), and the switcher, which keeps the
  route, query and hash and stores the choice. The one automatic redirect is the bare root entry
  (src/i18n/entry.ts): the stored choice, else the browser's languages once per session, never a
  crawler. Hash routes and anchors are the same in both languages.
- **Honesty while incomplete.** On an English page, a part whose words are not yet in the
  catalogue is marked `lang="cs"` (src/i18n/html.ts `EXTRACTED_PAGES`, src/i18n/views.ts
  `EXTRACTED_VIEWS`); a slice that extracts it adds it there.
- **Ratchet.** `scripts/gates/i18n-allowlist.json` lists the files not yet extracted with their
  count of Czech lines. A file not on it may hold no Czech literal; a count may not grow; a count
  that fell is written down with `--shrink` in the same change. The same list ratchets the
  `{ cs, en }` objects in `src/**.ts` and `src/**.json` (keys ending ` {cs,en}`): the catalogue
  and LocalizedText are the only ways to carry two languages, and no second one may grow.
- **English.** Plain, idiomatic English, written by a person and reviewed; boxing and training
  terms as in `content/i18n/terms.json`. README, `docs/` and `.ai/` are English only.

# Failure behaviour

`node scripts/gates/i18n.mjs` (run by `scripts/gates/run.mjs`, gate `gates`) exits 1 and names
each finding as `path[:line]: message`; CI fails. `tsc` refuses an unknown key; the build refuses
a `{{t:<key>}}` the catalogue lacks; `scripts/content.mjs --check` refuses a stale derived file.

# Verification

`node scripts/gates/i18n.mjs --self-test` (gate `i18n-self-test`, also run by
`tests/unit/i18n-gate.test.ts`) proves a refusal for each case on fixture trees and a pass on a
clean one. `tests/unit/i18n.test.ts` covers `t()`, plurals, the locale, detection and the pages;
`tests/e2e/i18n.spec.ts` opens the landing and every route in both languages from a browser that
says `en-US` and one that says `cs-CZ`, round-trips the switcher, reloads to see the choice kept,
and runs axe in both languages at 360 and 1280 px.
