---
schema: knowledge/v1
id: advisors-on-this-machine
kind: knowledge
class: lesson
title: "Independent review: Codex works when its stdin is closed; the Gemini CLI is no longer supported"
description: "When a step should be discussed with another model before it lands (the owner asks for it), or when an advisor command hangs or fails."
status: verified
epistemics: observed
date: 2026-12-06
tags:
  - advisors
  - review
  - reasoning
provenance:
  origin: authored
---

# Asking another model on this machine

## What was observed (2026-12-06)

| Advisor | Command | Result |
| --- | --- | --- |
| Codex | `codex exec --sandbox read-only "<prompt>" < /dev/null` | Works; read `src/analysis/*.ts`, found the `bodyLine()` far-side bug, proposed the tagline "Pohotovost pro tvou techniku". |
| Codex | the same without `< /dev/null` | Hangs on "Reading additional input from stdin..." until the timeout (exit 124). |
| Gemini | `gemini -p "<prompt>"` | Exit 1: "This client is no longer supported for Gemini Code Assist for individuals". |
| Ollama | `ollama list` | No local model installed. |
| Mesh | `majordomus_mesh_review_request` | Request recorded; no runtime answered in the session. |

## How to apply

- Give the advisor a read-only sandbox, a bounded word count and numbered questions; ask about
  the code in the working directory rather than pasting it.
- Record what was adopted with `majordomus decision add … --evidence …`, quoting the advisor.
- `majordomus reasoning advisors` lists what is available now; trust it over this table once it
  disagrees.
