---
schema: feature/v1
id: share-previews
kind: feature
title: Every page of the site has its own link preview
short_title: Link previews
headline: Sdílení - each route, index and entity page has a share page with its own tags and its own preview card of the synthetic athlete, in Czech and English.
summary: scripts/share.mjs writes s/<route>/ and en/s/<route>/ after vite build from the route table and the entity registry (src/ui/share.ts, scripts/share/); each carries title, description, canonical address, Open Graph and Twitter tags, og:locale and hreflang alternates, JSON-LD and a PNG card rasterised by Chromium and stamped with its SVG's hash; the sitemap lists every page and scripts/gates/head.mjs refuses a missing, untagged, unlisted or stale one.
status: stable
weight: 45
domain: project
rules: [project.readme-derived, project.everything-interlinked, project.e2e-covers-ui, project.new-code-tested, project.production-verified]
docs: [README.md]
related: [landing, readme-figures, library]
tags: [seo, open-graph, sitemap, i18n, share]
---

## What it does

A link crawler ignores the address after `#`, so an app link (`app/#/k/exercise/squats`) used to
show the site's one card. A share page at a real path tells the crawler what the page is and
shows its own figure, name, group and one fact; a browser is sent on to the app at the route.
The app's own head (`app/`) carries Open Graph and Twitter tags too.

## What it does not do

It writes no English the registry does not have: until the catalogue carries English names and
summaries, the English pages say them in Czech, and the README counts every such fallback. The
English share pages open the Czech app until the site's English app is built. The app has no
share button yet; the share pages are found through the sitemap and by their addresses.

## On the landing

- Opens: `projekt/#f-share-previews`

## Existence

- api: not applicable, its output is already a static share page and preview image per route and entity, which crawlers read as they are; it has no data beyond the resources the API serves
- mcp: not applicable, the previews are pages and images for link unfurlers; an assistant reads the same entities through boxer_kinds_get
