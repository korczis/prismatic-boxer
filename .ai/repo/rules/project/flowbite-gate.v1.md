---
id: project.flowbite-gate
version: 1
kind: rule
title: The Flowbite Pro rule is checked in CI from the tree alone
description: The CI-side half of fleet.ui-uses-flowbite-pro - scripts/gates/flowbite.mjs judges the signals a runner without the owner's machine can read (dependency, plugin and source, no CDN, Flowbite JS where its data attributes are used); the full check with the Pro shell and the licence fingerprints runs on the owner's machine.
statement: Keep `node scripts/gates/flowbite.mjs` green (S1 flowbite 4+ beside Tailwind 4, S2 every Tailwind stylesheet loads `@plugin "flowbite/plugin"` and an `@source` for flowbite, no Play CDN or CDN-hosted Flowbite, S3 Flowbite JS imported wherever its data attributes are used), and run `node ~/.claude/skills/flowbite-pro/verify.mjs .` before claiming a UI change complies.
status: active
class: blocking
depends_on: [fleet.ui-uses-flowbite-pro@1]
tags: [ui, flowbite, design-system, ci]
x-majordomus:
  tests: [scripts/gates/flowbite.mjs, tests/unit/gates.test.ts]
---

# Rationale

`fleet.ui-uses-flowbite-pro` has no validator, and the owner-level verifier reads
`~/.claude/skills/flowbite-pro/`, which no CI runner has. The signals that need only the tree are
checked on every push, so a regression cannot wait for the next local run.

# Required behaviour

- `scripts/gates/flowbite.mjs` runs in `node scripts/gates/run.mjs`, the offline gate manifest.
- The policy declares `ui.kit: flowbite-pro`, `visibility: public`: `majordomus doctor` refuses a
  licensed Pro file in the public tree (never-publish), judged against the owner's fingerprints.
- Pro source files are never committed; adapted markup only.

# Failure behaviour

The gate exits 1 and names each finding as `path:line: Sn: …`; CI fails.

# Verification

`tests/unit/gates.test.ts` proves a refusal for every signal and a pass on a compliant tree.
