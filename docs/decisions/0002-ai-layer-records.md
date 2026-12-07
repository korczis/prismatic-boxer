# 0002: The owner's standard layers, and every architecture decision accepted

Date: 2026-12-07 (Claude Code session 36f010f2-1ec9-46c6-a781-f93f2b6f043a, 16:06 UTC)

## Owner request (verbatim)

"initialize maordomus, crerate adrs, knowldege, etc / updatni veskera readme.md / vesekre
markdowns, at to ma korcazas kvality / at to pouzvia vesekere korcak ~/dev/ knihovny / at je to
top notch / over v browser pomoci playwright njinak neni done"

## Owner answers (verbatim)

- Q: "Co přesně znamená „ať to používá všechny korczis ~/dev knihovny“ pro BoxER? V ~/dev není
  žádný sdílený balíček, který by BoxER mohl importovat; jsou tam samostatné aplikace (…)."
  A: "Standardní vrstvy (Doporučeno)": the documentation is built on the owner's standard
  layers (Flowbite Pro, one ECharts layer, figures derived by Chart.js, ECharts, p5, Cytoscape
  and Mermaid, Majordomus) and links to the owner's related projects, derived from data.
- Q: "Všechna 4 existující ADR (…) mají status „proposed“ a já k nim dopíšu další (…). Přijmout
  je jako „accepted“?" A: "Přijmout vše (Doporučeno)".

## Decision

- ADR 0001 to 0010 under [`.ai/repo/adrs/`](../../.ai/repo/adrs/) carry `status: accepted`; this
  record is the evidence of the owner's acceptance. ADR 0004 is the accepted direction for
  learned recognition and nothing of it runs yet; every other one describes what `main` serves.
- `majordomus init --extend` found the skeleton complete and refreshed the vendored fleet pack.
- The register of decisions, curated knowledge, product features and the owner's standard layers
  is derived into [`docs/ai.md`](../ai.md) and the README by `scripts/readme.mjs`, so it
  cannot drift from `.ai/`.
- Done means merged to `main`, served by GitHub Pages and checked in a real browser by
  Playwright.
