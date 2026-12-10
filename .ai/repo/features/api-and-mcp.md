---
schema: feature/v1
id: api-and-mcp
kind: feature
title: The registries as a static JSON API on GitHub Pages, and an MCP server over the same documents
short_title: API and MCP
headline: Exercises with their scripts and thresholds, techniques, glossary, plans, academy, changes, kinds and routes served as versioned JSON files with an OpenAPI document, in Czech and English, and the same documents as MCP tools with a replay that scores a pose trace.
summary: src/api/schema.ts is the contract; scripts/api.mjs writes dist/api/v1/ from the registries after every build, each file carrying its commit; src/api/openapi.ts derives the OpenAPI document; node scripts/mcp.mjs serves the same documents over stdio as tools and resources; the changes page fetches and shows each resource.
status: stable
weight: 30
domain: project
rules: [project.user-data-stays-local, project.everything-interlinked, project.bilingual-web, project.new-code-tested, project.e2e-covers-ui]
docs: [docs/api.md, docs/mcp.md]
adrs: [adr-0015]
related: [release-train, glossary, wasm-kernel]
tags: [api, mcp, openapi, json, docs]
---

## What it does

It makes what the app knows readable by a program as well as a person. Every resource is a list
in each language under `api/v1/<lang>/`, every exercise and every kind also a document of its
own, and `api/v1/index.json` says what there is, how many rows each holds and which commit built
it. The OpenAPI document is derived from the same table, so a client can generate its types or
validate what it receives. The MCP server answers an assistant from those documents and replays a
landmark trace through the coach the app ships.

## What it does not do

It holds nothing about a person: the journal never leaves the device, and the API is files, not a
service. A registry not yet translated answers in Czech in both languages, and the index says so.

## On the landing

- Opens: `app/#/zmeny?api`
