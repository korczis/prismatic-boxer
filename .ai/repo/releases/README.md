---
schema: context/v1
id: ai.repo.releases
kind: context
title: Release records
description: One record per published release, written by scripts/release/release.mjs from what was actually published.
status: active
scope: subtree
providers: ["*"]
audience: [human, agent]
composition: extend
order: 100
children:
  require_contract: false
---

# Release records

`v<version>.yaml` is evidence, not a plan: `scripts/release/release.mjs prepare` writes the record of
the previous release when it prepares the next one, from the tag, the commit production was
verified to serve, and the digest and size of the published site archive (ADR 0013). Never edit a
record by hand; a wrong record is corrected by the script.
