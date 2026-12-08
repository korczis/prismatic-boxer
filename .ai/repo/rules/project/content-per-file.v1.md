---
id: project.content-per-file
version: 1
kind: rule
title: One file per definition, and no definition outside its file
description: Thresholds and exercises live one per file under content/; an exercise's logic is a Rhai script the WebAssembly kernel runs, its numbers are threshold files, and scripts/content.mjs derives the kernel's and the app's tables and refuses anything else.
statement: Define a threshold in `content/thresholds/<NAME>.json` and a migrated exercise in `content/exercises/<id>.rhai` with its interface beside it, write no number but 0 and 1 in a script, never edit `crates/kernel/src/content.rs` or `src/content/generated.ts` by hand, and add no TypeScript twin of a script.
status: active
class: blocking
depends_on: [project.new-code-tested@1, project.wasm-kernel-tested@1]
tags: [content, rhai, wasm]
---

# Rationale

The owner, 2026-12-07: "vse musi byt data driven / idealne rhai -> rust -> wasm / per file / vse
per file", and the same day "Rhai v kernelu" (ADR 0012 has the question and the numbers).

# Required behaviour

- After a change under `content/`, run `node scripts/content.mjs --write` and commit what it wrote.
- A domain moves with golden outcomes written by the code it replaces; that code goes in the same
  change. Golden outcomes are rewritten only for an intended, reviewed change of behaviour.
- The domains still in TypeScript move by the plan in ADR 0012 (I038).

# Failure behaviour

`node scripts/content.mjs --check` fails in CI and in `yarn build`; the site is not deployed.

# Verification

`node scripts/content.mjs --check`, `tests/unit/content.test.ts` (every refusal) and
`tests/unit/content-parity.test.ts` (the golden outcomes through the built kernel).
