---
schema: adr/v1
id: adr-0015
kind: adr
title: The registries as a static JSON API beside the site, and an MCP server over the same documents
status: accepted
date: 2026-12-10
tags:
  - api
  - mcp
  - openapi
related:
  - rule:project.user-data-stays-local
  - rule:project.everything-interlinked
  - rule:project.bilingual-web
  - file:src/api/schema.ts
  - file:src/api/documents.ts
  - file:src/api/openapi.ts
  - file:src/api/tools.ts
  - file:src/api/mcp.ts
  - file:scripts/api.mjs
  - file:scripts/mcp.mjs
  - test:tests/unit/api.test.ts
  - test:tests/unit/mcp-stdio.test.ts
  - test:tests/e2e/api.spec.ts
provenance:
  origin: authored
---

# 15. The registries as a static JSON API beside the site, and an MCP server over the same documents

## Context

The owner, 2026-12-10, asking of every capability: "... je to tested? je to documented? je to na
github pages? ... ma to mcp ? api ? je to v landing? pokud ne, tak pokracuj". BoxER's knowledge
(the exercises with their Rhai scripts and thresholds, the techniques, the glossary, the plans,
the academy, the changelog, the entity kinds, the routes) lived only inside the app's bundle and
the generated documents. The site is static on GitHub Pages (ADR 0006) and promises that nothing
leaves the device (ADR 0001, rule `project.user-data-stays-local`), so an API cannot be a service.

## Decision

- **Files, not a service.** The API is a tree of JSON files in the Pages artefact,
  `api/v1/index.json`, `api/v1/openapi.json` and `api/v1/<lang>/<resource>.json` (plus
  `<resource>/<id>.json` where a row has more than its list shows). `scripts/api.mjs` writes it
  after `vite build`, in `yarn build`, so every deploy carries the API of its own commit, and each
  file names that commit (`revision`, the same as `revision.txt`).
- **One contract, everything derived from it.** `src/api/schema.ts` declares every resource and
  the JSON Schema (2020-12) of its rows. The documents (`src/api/documents.ts`), the OpenAPI 3.1
  document (`src/api/openapi.ts`), the MCP tools (`src/api/tools.ts`), the app's section and the
  doc tables read it; nothing about a resource is typed twice, and each row is the registry's row.
- **Languages as the site has them.** The generator runs once per language with the page
  language set, like every page (ADR 0014): `api/v1/cs/` and `api/v1/en/`, the same shape. A
  registry not yet extracted answers in Czech in both and the index says so (`extracted`, read
  from `scripts/gates/i18n-allowlist.json`).
- **The MCP server answers from the same documents.** `node scripts/mcp.mjs` serves JSON-RPC 2.0
  over stdio, protocol `2025-06-18`, the conventions of the owner's algoglyph server: tools
  `boxer_<resource>[_get]`, structured output with an output schema, refusals as `isError` results,
  unknown tools as JSON-RPC errors. It adds `boxer_replay_score`, which replays a pose trace through
  the app's coach. It is a minimal implementation (`src/api/mcp.ts`), not the official SDK: no
  dependency, every line under the unit tests, the same shape as algoglyph's server.
- **In the app beside the build.** The API section sat at the end of the changes page
  (`#/zmeny?api`), next to the version and commit it describes: every resource with a button that
  fetches it from the same site. Since integration train 13 it is a page of its own (`#/api`),
  and the old address leads there. The fetch is a same-origin static file (`// network:` marker).

## Alternatives rejected

- **A hosted API (a function, a database).** Breaks the static-site decision and the promise that
  nothing is sent anywhere, and would answer for a commit other than the one deployed.
- **The official MCP SDK.** Correct, but a runtime dependency for five methods; algoglyph shows the
  protocol in a page of code, which the tests cover line by line.
- **One tree with `{cs, en}` pairs in every text field.** Rule `project.bilingual-web` allows two
  languages only in the catalogue and LocalizedText, and the field shapes would differ by whether a
  registry is extracted; two trees of the same shape follow the site's own scheme.
- **Its own route `#/api`.** Every route needs an entry in the background's table of kinds
  (`src/ambient/app.ts`), which another stream owns; the changes page, which already shows the
  build's version and commit, holds the section until a route is worth that change.

## Consequences

- A field added to a registry appears in the API when the contract names it; a field removed
  fails the schema tests, which is when `v2` is due.
- The API grows with the registries without a line in the workflow: `yarn build` writes it, the
  preview e2e and the production suite check it.
- The MCP server needs a clone with `node_modules` and the kernel (`node scripts/wasm.mjs
  --fetch`); it builds the documents on its first request.
