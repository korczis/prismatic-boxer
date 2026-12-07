---
schema: feature/v1
id: installable-app
kind: feature
title: The app installs and trains with the network cut
short_title: Installable app
headline: Nainstalovat - the app installs from the browser and serves a whole training offline, the pose model and its runtime included, one cache per deployed commit.
summary: src/pwa/plugin.ts writes dist/sw.js at build time with a precache list derived from the build (every HTML page and every chunk it loads, lazy ones too, plus public/ but the files no page asks for) and a cache named after the commit; the worker answers from the cache first, a deploy replaces the cache, and the shell says when it is offline and offers installing.
status: stable
weight: 12
domain: training
rules: [project.new-code-tested, project.e2e-covers-ui, project.user-data-stays-local, project.production-verified, project.cards-clickable, project.mobile-first]
docs: [docs/testing.md, docs/architecture.md]
related: [camera-recognition, wasm-kernel, landing]
tags: [pwa, service-worker, offline, install, shell, route-table, cards]
---

## What it does

- **Precache, derived.** `swManifest` in `src/pwa/precache.ts` walks the build's entry chunks:
  every HTML page (`pages`) and everything it imports statically or dynamically with its CSS and
  assets (`pageGraph`), so a lazy chunk a later change adds (a 3D or a generative-art library) is cached without an
  edit. From `public/` it takes every file but `PUBLIC_SKIP`: the MediaPipe runtime's ES-module
  twin, which FilesetResolver never loads, and the crawler files.
- **Versioned per build.** The cache is `boxer-<commit 12>-<digest 8>`: the commit is CI's
  `GITHUB_SHA` (the one `scripts/revision.mjs` writes to `revision.txt`), the digest covers the
  list and the bytes of the public files. Install fetches with `cache: 'reload'`, so a deploy is
  never filled from the HTTP cache of the last one; activate deletes every older `boxer-` cache.
- **Answers.** Cache first, then the network (a whole same-origin response is stored), then, for
  a navigation under `app/`, the app shell. `revision.txt` is never cached.
- **Scope.** `sw.js` sits at the site's base and is registered for it: `/prismatic-boxer/` on
  Pages, `/` in the e2e build; production's scope is read after every deploy
  (`tests/e2e/prod.spec.ts`).
- **The shell.** An offline notice with what works without the network, install buttons that
  appear when the browser offers installing (header from md, drawer always), the route table
  (`src/ui/routes.ts`) from which navigation, titles, breadcrumb and the not-found page derive,
  a not-found page that explains itself and lists every place as a card, a grouped Pro sidebar
  with an icon per place, and a phone drawer that takes focus in and gives it back.
- **Cards.** Every card is one link (contract in `docs/testing.md`, rule
  `project.cards-clickable`, gate `tests/e2e/cards.spec.ts`).

## What it does not do

It sends nothing: the worker only fetches the site's own files. It does not cache other
origins. It does not ask before taking over: a new version activates at once and serves the next
navigation; an open training keeps the code it loaded.

## Acceptance (plan issue I014)

"With the network cut, the installed app still serves a training session":
`tests/e2e/offline.spec.ts` locally and in CI, `tests/e2e/prod.spec.ts` on production.
