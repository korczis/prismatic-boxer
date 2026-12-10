# Does it really exist?

Every feature of BoxER, judged on whether it really exists: tested, documented, deployed,
explained where it is used, shown on the landing, served by the API and MCP, and verified on
production. The matrix below is derived from the repository by
[`scripts/existence.mjs`](../scripts/existence.mjs); nothing in it is typed by hand. The same
matrix, filterable and deep-linked, is on the project page:
[`/projekt/#existence`](https://korczis.github.io/prismatic-boxer/projekt/#existence).

## The columns and what counts as evidence

Each column has one rule, written once in the generator's `JUDGES`:

- **unit**: a test under `tests/unit` that the feature record names, that is named after the
  feature or one of its tags, or that imports a `src` module (or a module of a `src` directory)
  the record names.
- **e2e**: a Playwright spec under `tests/e2e` that the record names, that is named after the
  feature or a tag, or that names the place the feature opens: its app route (`#/akademie`), its
  anchor (`#f-landing`) or its card on the project page.
- **docs**: `README.md` or a page under `docs/` that names the feature by its route, its anchor,
  its record, its id or its short title; every document the record declares must exist.
- **deployed**: the page the feature opens is in the build (`dist/`) in Czech and English, with
  its route in the app's scripts or its anchor in the page.
- **explained**: the place it opens explains it. For an app route, the route's view (read from
  `src/ui/places.ts`) or a module next to it carries the page's explanation box
  (`src/ui/explain.ts`), a guide or a help; for the project page, the feature's card with its
  headline and summary.
- **landing**: the built landing links to the place the feature opens, in both languages.
- **api**: a path of the static API whose resource serves the feature: each resource of
  `ENDPOINTS` in the contract [`src/api/schema.ts`](../src/api/schema.ts) names its `features`
  (the catalogue's are `CATALOGUE_FEATURES`), read from the source so no build is needed. The
  OpenAPI document carries the same names as `x-features` on each path ([API](api.md)).
- **mcp**: a tool of the MCP server ([`src/api/tools.ts`](../src/api/tools.ts)) that serves the
  feature: a resource's tools (`boxer_<resource>`, `boxer_<resource>_get`) inherit its features,
  `boxer_catalogue` the catalogue's and `boxer_replay_score` those of `REPLAY_FEATURES`; each
  tool says them in `_meta["boxer/features"]` ([MCP](mcp.md)). A unit test holds the matrix's
  reading of the source equal to the modules' own answer.
- **prod**: the production suite (`tests/e2e/prod.spec.ts`) names the place the feature opens, or
  visits every route of `ROUTES` and the feature's route is one of them.

A cell may be **not applicable** only when the record says so and why, under its own heading:

```markdown
## Existence

- api: not applicable, <the reason, in a sentence>
```

The gate lists every such declaration in every run, and refuses one that has evidence after all.

## The gate and its baseline

[`scripts/gates/existence.mjs`](../scripts/gates/existence.mjs) runs with the offline gates
(`node scripts/gates/run.mjs`). It refuses:

- a gap that [`existence-baseline.json`](../scripts/gates/existence-baseline.json) does not list:
  a new feature without its evidence, or a feature that lost some;
- a listed gap that closed: write the shorter list with
  `node scripts/gates/existence.mjs --shrink`;
- a baseline that grew against the base commit (`EXISTENCE_BASE`, else `COVERAGE_BASE`, else the
  merge base with `origin/main`), or that names a feature or column that does not exist;
- a malformed or unexplained declaration, and a record that names no place (`- Opens:`).

Without a build the `deployed` and `landing` columns are not judged, and the run says so; in CI
the gate runs after the build. The project page and this table read those two columns from the
baseline, which the gate holds equal to the build. `--self-test` breaks a fixture repository one
way at a time and proves each refusal (a CI step).

## The matrix

A number is how many items of evidence were found and links the first; `gap` links the plan issue
that closes it.

<!-- boxer:derived:begin matrix -->
| Feature | unit | e2e | docs | deployed | explained | landing | api | mcp | prod |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [Academy](../.ai/repo/features/academy.md) | [2](../tests/unit/academy.test.ts) | [1](../tests/e2e/academy.spec.ts) | [10](../docs/app.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/akademie) | [gap](../.ai/repo/project/issues/I079.yaml) | [2](https://korczis.github.io/prismatic-boxer/app/#/akademie) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/academy.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Living background](../.ai/repo/features/ambient-background.md) | [46](../tests/unit/academy.test.ts) | [14](../tests/e2e/ambient.spec.ts) | [8](../docs/architecture.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/nastaveni) | [2](../src/ui/settings.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/nastaveni) | [n/a](../.ai/repo/features/ambient-background.md "a visual effect drawn behind the pages from the demo athlete; it holds no data a program could read") | [n/a](../.ai/repo/features/ambient-background.md "a visual effect behind the pages; there is nothing for an assistant to ask it") | [1](../tests/e2e/prod.spec.ts) |
| [Analyser laboratory](../.ai/repo/features/analyser-lab.md) | [1](../tests/unit/analyser-lab.test.ts) | [5](../tests/e2e/ambient.spec.ts) | [11](../docs/biomechanics.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/analyzator) | [2](../src/ui/analyser.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/analyzator) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/thresholds.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Analyses](../.ai/repo/features/analyses.md) | [2](../tests/unit/analyses.test.ts) | [7](../tests/e2e/analyses.spec.ts) | [10](../docs/analyses.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/analyza?demo=1) | [2](../src/ui/analyses.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/analyza?demo=1) | [n/a](../.ai/repo/features/analyses.md "every chart is computed from the person's journal, which never leaves the device (project.user-data-stays-local); the API holds nothing about a person") | [n/a](../.ai/repo/features/analyses.md "every chart is computed from the person's journal, which never leaves the device; the MCP server holds nothing about a person") | [1](../tests/e2e/prod.spec.ts) |
| [API and MCP](../.ai/repo/features/api-and-mcp.md) | [2](../tests/unit/api.test.ts) | [2](../tests/e2e/api.spec.ts) | [7](../docs/api.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/api) | [2](../src/ui/api.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/api) | [3](https://korczis.github.io/prismatic-boxer/api/v1/index.json) | [2](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [AR pads](../.ai/repo/features/ar-targets.md) | [1](../tests/unit/ar.test.ts) | [7](../tests/e2e/ambient.spec.ts) | [9](../docs/ar.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/ar?src=demo) | [2](../src/ui/ar.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/ar?src=demo) | [n/a](../.ai/repo/features/ar-targets.md "the pads are placed live from the person's own shoulders in the camera picture and the hits are saved to the journal on the device; nothing static to serve") | [n/a](../.ai/repo/features/ar-targets.md "the pads and hits exist only in the live camera session and the person's journal on the device") | [1](../tests/e2e/prod.spec.ts) |
| [3D skeleton](../.ai/repo/features/biomech-3d.md) | [11](../tests/unit/academy.test.ts) | [4](../tests/e2e/ambient.spec.ts) | [13](../docs/biomechanics.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/laborator) | [2](../src/viz3d/lab.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/laborator) | [gap](../.ai/repo/project/issues/I077.yaml) | [gap](../.ai/repo/project/issues/I078.yaml) | [1](../tests/e2e/prod.spec.ts) |
| [Biomechanics HUD](../.ai/repo/features/biomechanics-hud.md) | [8](../tests/unit/analyses.test.ts) | [27](../tests/e2e/ambient.spec.ts) | [10](../README.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=demo&demo=shadowbox&panel=charts&go=1) | [2](../src/ui/train.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=demo&demo=shadowbox&panel=charts&go=1) | [gap](../.ai/repo/project/issues/I077.yaml) | [gap](../.ai/repo/project/issues/I078.yaml) | [1](../tests/e2e/prod.spec.ts) |
| [Boxing techniques](../.ai/repo/features/boxing-techniques.md) | [13](../tests/unit/academy.test.ts) | [27](../tests/e2e/ambient.spec.ts) | [14](../docs/recognition.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=demo&demo=shadowbox) | [2](../src/ui/train.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=demo&demo=shadowbox) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/techniques.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Camera recognition](../.ai/repo/features/camera-recognition.md) | [23](../tests/unit/analyser-lab.test.ts) | [27](../tests/e2e/ambient.spec.ts) | [11](../README.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=camera) | [2](../src/ui/train.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=auto&src=camera) | [2](https://korczis.github.io/prismatic-boxer/api/v1/en/exercises.json) | [3](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Content per file](../.ai/repo/features/content-per-file.md) | [2](../tests/unit/content-parity.test.ts) | [2](../tests/e2e/prod.spec.ts) | [5](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-content-per-file) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-content-per-file) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-content-per-file) | [3](https://korczis.github.io/prismatic-boxer/api/v1/en/exercises.json) | [3](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Entity pages](../.ai/repo/features/entity-pages.md) | [47](../tests/unit/academy.test.ts) | [12](../tests/e2e/ambient.spec.ts) | [11](../docs/architecture.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/k) | [gap](../.ai/repo/project/issues/I079.yaml) | [2](https://korczis.github.io/prismatic-boxer/app/#/k) | [2](https://korczis.github.io/prismatic-boxer/api/v1/en/kinds.json) | [2](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Guides and framing](../.ai/repo/features/exercise-guides.md) | [14](../tests/unit/demo.test.ts) | [10](../tests/e2e/ambient.spec.ts) | [9](../docs/recognition.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/navody) | [2](../src/ui/guides.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/navody) | [2](https://korczis.github.io/prismatic-boxer/api/v1/en/exercises.json) | [2](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Existence matrix](../.ai/repo/features/existence-matrix.md) | [3](../tests/unit/api.test.ts) | [4](../tests/e2e/api.spec.ts) | [4](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#existence) | [1](https://korczis.github.io/prismatic-boxer/projekt/#existence) | [2](https://korczis.github.io/prismatic-boxer/projekt/#existence) | [gap](../.ai/repo/project/issues/I077.yaml) | [gap](../.ai/repo/project/issues/I078.yaml) | [1](../tests/e2e/prod.spec.ts) |
| [Glossary](../.ai/repo/features/glossary.md) | [7](../tests/unit/ambient.test.ts) | [13](../tests/e2e/ambient.spec.ts) | [16](../docs/glossary.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/slovnik) | [2](../src/ui/glossary.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/slovnik) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/glossary.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Guided routine](../.ai/repo/features/guided-routine.md) | [14](../tests/unit/analyses.test.ts) | [27](../tests/e2e/ambient.spec.ts) | [10](../README.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=routine) | [2](../src/ui/train.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=routine) | [gap](../.ai/repo/project/issues/I077.yaml) | [gap](../.ai/repo/project/issues/I078.yaml) | [1](../tests/e2e/prod.spec.ts) |
| [Czech and English](../.ai/repo/features/i18n.md) | [11](../tests/unit/exercises.test.ts) | [4](../tests/e2e/academy.spec.ts) | [6](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-i18n) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-i18n) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-i18n) | [n/a](../.ai/repo/features/i18n.md "a property of every page and every API document (each list is served in cs and en), not data of its own") | [n/a](../.ai/repo/features/i18n.md "a property of every tool (each takes lang, cs or en), not data of its own") | [1](../tests/e2e/prod.spec.ts) |
| [Installable app](../.ai/repo/features/installable-app.md) | [9](../tests/unit/ambient.test.ts) | [25](../tests/e2e/ambient.spec.ts) | [6](../docs/testing.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/) | [2](../src/ui/overview.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/) | [n/a](../.ai/repo/features/installable-app.md "the web manifest and the service worker are the installation itself, served as files to the browser; there is no data of its own to serve") | [n/a](../.ai/repo/features/installable-app.md "installing and caching the app is the browser's act; there is nothing for an assistant to ask it") | [1](../tests/e2e/prod.spec.ts) |
| [Journal and history](../.ai/repo/features/journal-history.md) | [9](../tests/unit/analyses.test.ts) | [12](../tests/e2e/ambient.spec.ts) | [5](../README.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/historie) | [gap](../.ai/repo/project/issues/I079.yaml) | [2](https://korczis.github.io/prismatic-boxer/app/#/historie) | [n/a](../.ai/repo/features/journal-history.md "the journal is the person's own record and never leaves the device (project.user-data-stays-local); the API holds nothing about a person") | [n/a](../.ai/repo/features/journal-history.md "the journal never leaves the device; the MCP server holds nothing about a person") | [1](../tests/e2e/prod.spec.ts) |
| [Landing](../.ai/repo/features/landing.md) | [21](../tests/unit/analysis.test.ts) | [8](../tests/e2e/cards.spec.ts) | [17](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-landing) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-landing) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-landing) | [n/a](../.ai/repo/features/landing.md "a page that tells the story; the data it shows live (exercises, techniques, changes) is served by those resources") | [n/a](../.ai/repo/features/landing.md "a page that tells the story; an assistant reads what it shows through the exercises, techniques and changelog tools") | [1](../tests/e2e/prod.spec.ts) |
| [Legs and core](../.ai/repo/features/legs-and-core.md) | [35](../tests/unit/academy.test.ts) | [9](../tests/e2e/ambient.spec.ts) | [9](../docs/recognition.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/navody?ex=squats) | [2](../src/ui/guides.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/navody?ex=squats) | [2](https://korczis.github.io/prismatic-boxer/api/v1/en/exercises.json) | [2](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Library](../.ai/repo/features/library.md) | [12](../tests/unit/academy.test.ts) | [9](../tests/e2e/ambient.spec.ts) | [13](../docs/app.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/knihovna) | [gap](../.ai/repo/project/issues/I079.yaml) | [2](https://korczis.github.io/prismatic-boxer/app/#/knihovna) | [2](https://korczis.github.io/prismatic-boxer/api/v1/en/kinds.json) | [2](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Po porodu](../.ai/repo/features/postpartum.md) | [5](../tests/unit/landing-showcase.test.ts) | [3](../tests/e2e/mobile-first.spec.ts) | [10](../docs/postpartum.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/po-porodu) | [2](../src/ui/postpartum.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/po-porodu) | [gap](../.ai/repo/project/issues/I077.yaml) | [gap](../.ai/repo/project/issues/I078.yaml) | [1](../tests/e2e/prod.spec.ts) |
| [README figures](../.ai/repo/features/readme-figures.md) | [1](../tests/unit/readme.test.ts) | [2](../tests/e2e/prod.spec.ts) | [4](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-readme-figures) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-readme-figures) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-readme-figures) | [n/a](../.ai/repo/features/readme-figures.md "the figures are pictures rendered into the repository's Markdown from data the API already serves through its own resources") | [n/a](../.ai/repo/features/readme-figures.md "the figures are pictures in the repository's Markdown; an assistant reads the data behind them through the resources' tools") | [1](../tests/e2e/prod.spec.ts) |
| [Release train](../.ai/repo/features/release-train.md) | [2](../tests/unit/changelog.test.ts) | [4](../tests/e2e/changelog.spec.ts) | [6](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-release-train) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-release-train) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-release-train) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/changelog.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [Set summary](../.ai/repo/features/set-summary.md) | [2](../tests/unit/summary.test.ts) | [27](../tests/e2e/ambient.spec.ts) | [9](../README.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=routine&src=demo&go=1) | [2](../src/ui/train.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/trenink?mode=routine&src=demo&go=1) | [n/a](../.ai/repo/features/set-summary.md "the card is computed from the set just done and the person's journal, which never leave the device (project.user-data-stays-local)") | [n/a](../.ai/repo/features/set-summary.md "the card is computed from the person's own sets, which never leave the device; the MCP server holds nothing about a person") | [1](../tests/e2e/prod.spec.ts) |
| [Link previews](../.ai/repo/features/share-previews.md) | [2](../tests/unit/i18n.test.ts) | [4](../tests/e2e/i18n.spec.ts) | [3](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-share-previews) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-share-previews) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-share-previews) | [n/a](../.ai/repo/features/share-previews.md "its output is already a static share page and preview image per route and entity, which crawlers read as they are; it has no data beyond the resources the API serves") | [n/a](../.ai/repo/features/share-previews.md "the previews are pages and images for link unfurlers; an assistant reads the same entities through boxer_kinds_get") | [1](../tests/e2e/prod.spec.ts) |
| [Training plans](../.ai/repo/features/training-plans.md) | [8](../tests/unit/api.test.ts) | [12](../tests/e2e/cards.spec.ts) | [11](../docs/routine.md) | [2](https://korczis.github.io/prismatic-boxer/app/#/plany) | [2](../src/ui/plans.ts) | [2](https://korczis.github.io/prismatic-boxer/app/#/plany) | [1](https://korczis.github.io/prismatic-boxer/api/v1/en/plans.json) | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| [WASM kernel](../.ai/repo/features/wasm-kernel.md) | [2](../tests/unit/kernel-wasm.test.ts) | [3](../tests/e2e/landing-story.spec.ts) | [4](../README.md) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-wasm-kernel) | [1](https://korczis.github.io/prismatic-boxer/projekt/#f-wasm-kernel) | [2](https://korczis.github.io/prismatic-boxer/projekt/#f-wasm-kernel) | [n/a](../.ai/repo/features/wasm-kernel.md "a runtime rather than data: the exercise scripts it runs are served by the exercises resource (api/v1/<lang>/exercises/<id>.json), and boxer_replay_score runs the kernel itself") | [1](../src/api/tools.ts) | [1](../tests/e2e/prod.spec.ts) |
| **gaps** | **0** | **0** | **0** | **0** | **4** | **0** | **5** | **5** | **0** |
<!-- boxer:derived:end matrix -->

## See also

- [Testing](testing.md): the suites and every gate.
- [Architecture](architecture.md): where the features live in the code.
- [The rules in force](ai.md): `project.existence-matrix` among them.
