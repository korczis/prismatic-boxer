---
id: project.nda-never-named
version: 1
kind: rule
title: No client or person under NDA is named in this public repository
description: The repository and the site are public; scripts/gates/nda.mjs scans tracked files, the built site, commit messages and the added lines of every commit about to be published (origin/main..HEAD) against a denylist kept outside the repository (korczis.github.io ADR 0006) and names only file and line, or commit and count, never the match.
statement: Never write a client's or a person's name, a private repository or path, or text copied from a private source into any file, page, commit message or branch here; keep `node scripts/gates/nda.mjs` green locally (list at ~/.config/korczis-hub/nda-denylist.txt) and in CI (secret NDA_DENYLIST).
status: active
class: blocking
depends_on: []
tags: [legal, privacy, content]
x-majordomus:
  tests: [scripts/gates/nda.mjs, tests/unit/gates.test.ts]
---

# Rationale

A name in one commit message stays in every clone. The list cannot live in the repository it
protects, so the gate reads it from the owner's machine or a CI secret, the same mechanism as
korczis.github.io (ADR 0006 there).

# Required behaviour

- Locally the gate reads `~/.config/korczis-hub/nda-denylist.txt`; CI reads the secret
  `NDA_DENYLIST`, which only the owner sets (an agent never writes a secret).
- The patches of `origin/main..HEAD` (or `--range`) are judged by their added lines: a name one
  commit adds and a later one removes is refused, since history keeps it. Without `origin/main`
  the run says the patches were not judged. CI checks out with full history, so a pull request's
  commits are judged there.
- Until the secret exists, CI runs the gate with `--optional`: the run says "not judged" and the
  local pre-push run (`node scripts/gates/run.mjs`) is the judge.

# Failure behaviour

Exit 1 on a match (file:line, or commit and count of added lines, never the name); 12 when no list is available, unless
`--optional`.

# Verification

`node scripts/gates/nda.mjs`; the unit tests prove a refusal in a file, the build, a commit
message and the patch of a commit whose name a later commit removed, and that no finding prints
the name.
