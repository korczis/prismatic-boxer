---
id: project.verify-commands
version: 1
kind: rule
title: A task finishes on the same chain CI runs
description: Every task closes with majordomus finish --verify-command "yarn verify", the chain .github/workflows/ci.yml runs - types, unit tests with coverage, the e2e build and suite with coverage, the new-code gate, the README check, the offline gates.
statement: Close every task with `majordomus finish --outcome completed --verify-command "yarn verify"` after the Pages run deployed and verified the head (`node scripts/gates/published.mjs` exits 0); a task that changes only .ai/ or docs may verify with `node scripts/gates/run.mjs && node scripts/readme.mjs --check`.
status: active
class: advisory
depends_on: [project.production-verified@1]
tags: [verification, node]
---

# Rationale

A task closed on a weaker command proves less than the merge gate will ask for.

# Required behaviour

| Change touches                               | Verify command                                        |
|----------------------------------------------|-------------------------------------------------------|
| `src/`, HTML entries, `public/`, `scripts/`  | `yarn verify`                                         |
| `.ai/`, `docs/`, README prose only           | `node scripts/gates/run.mjs && node scripts/readme.mjs --check` |

See `.ai/repo/workflows/every-change.md` for the whole path from branch to production.
