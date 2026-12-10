---
schema: feature/v1
id: journal-history
kind: feature
title: A journal of what was measured, and the history drawn from it
short_title: Journal and history
headline: Every training is one record on this device; the weekly goal and the history are derived from those records alone.
summary: The journal keeps sessions in localStorage, validated and idempotent by id; the history is an ECharts calendar and weekly bars with a drill-down from the day to the session; export and import are JSON files the person moves.
status: stable
weight: 30
domain: analysis
rules: [project.user-data-stays-local, project.viz-ergonomics]
docs: [docs/routine.md, docs/privacy.md]
adrs: [adr-0001, adr-0002]
related: [guided-routine]
tags: [journal, history, echarts, local-first]
---

## What it does

`Journal` (`src/store/journal.ts`) validates every session, derives the weekly progress and the
days, and exports and imports the whole journal.

## What it does not do

It does not sync between devices: the data never leaves the one it was recorded on.

## On the landing

- Opens: `app/#/historie`

## Existence

- api: not applicable, the journal is the person's own record and never leaves the device (project.user-data-stays-local); the API holds nothing about a person
- mcp: not applicable, the journal never leaves the device; the MCP server holds nothing about a person
