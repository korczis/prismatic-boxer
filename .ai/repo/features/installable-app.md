---
schema: feature/v1
id: installable-app
kind: feature
title: The app installs and trains with the network cut
short_title: Installable app
headline: Nainstalovat - the app installs from the browser and serves a whole training offline, with the camera too once the app is installed or the camera was used, one cache per deployed commit.
summary: src/pwa/plugin.ts writes dist/sw.js at build time with a precache list derived from the build (every HTML page and every chunk it loads, lazy ones too, plus public/ but the files no page asks for) and a cache named after the commit; the worker answers from the cache first, a new version waits until the visitor accepts it, an open page keeps the build it was loaded with, and the shell says when it is offline and offers installing.
status: stable
weight: 12
domain: install
rules: [project.new-code-tested, project.e2e-covers-ui, project.user-data-stays-local, project.production-verified, project.cards-clickable, project.mobile-first]
docs: [docs/testing.md, docs/architecture.md]
related: [camera-recognition, wasm-kernel, landing]
tags: [pwa, service-worker, offline, install, shell, route-table, cards]
---

## What it does

- **Precache, derived.** `swManifest` in `src/pwa/precache.ts` walks the build's entry chunks:
  every HTML page (`pages`) and everything it imports statically or dynamically with its CSS and
  assets (`pageGraph`), so a lazy chunk a later change adds is cached without an
  edit. From `public/` it takes every file but `PUBLIC_SKIP`: the MediaPipe runtime's ES-module
  twin, which FilesetResolver never loads, and the crawler files.
- **Versioned per build.** The cache is `boxer-<commit 12>-<digest 8>`: the commit is CI's
  `GITHUB_SHA` (the one `scripts/revision.mjs` writes to `revision.txt`), the digest covers the
  sha256 of every file, the pages' HTML included.
- **Only what changed, only what is right.** Install copies a file whose bytes an older cache
  already holds and fetches the rest as `<file>?v=<hash>` past the HTTP and CDN caches. Bytes
  that do not match their hash (an edge still on the last deploy) fail the install; the browser
  tries again later and the version in use stays whole.
- **Big files come when they are wanted.** The pose model, the MediaPipe runtime and the chunk
  with `three.js` (`LAZY_MODULES`) are
  stored on first use, or when the visitor installs the app, and carried over to the next build
  while their bytes stay the same. The offline notice says whether the
  camera's are stored, and a 3D page says why its skeletons are missing.
- **A deploy under open pages.** A new version waits; a toast offers it, and accepting reloads
  that tab only. The worker notes which cache served each page, answers the page from it and
  drops a cache when no open page can need it. A page no worker serves reloads once when a lazy
  chunk is gone (`vite:preloadError`). The app looks for a new version when it is resumed or
  back online.
- **Answers.** Cache first, then the network; offline, a navigation under `app/` is sent to the
  app. `revision.txt` is never cached.
- **Scope.** `sw.js` sits at the site's base and is registered for it: `/prismatic-boxer/` on
  Pages, `/` in the e2e build; production's scope is read after every deploy
  (`tests/e2e/prod.spec.ts`).
- **The shell.** An offline notice with what works without the network, install buttons that
  appear when the browser offers installing (header from md, drawer always), the route table
  (`src/ui/routes.ts`) from which navigation, titles, breadcrumb and the not-found page derive,
  a not-found page that explains itself and lists every place as a card, a grouped Pro sidebar
  with an icon per place, and a phone drawer that takes focus in, keeps it while open and gives it back.
- **Cards.** Every card is one link (contract in `docs/testing.md`, rule
  `project.cards-clickable`, gate `tests/e2e/cards.spec.ts`).

## What it does not do

It sends nothing: the worker only fetches the site's own files, follows no redirect for them and
refuses every request to another origin, also one from a worker file, which the pages' meta
policy does not reach (`tests/e2e/worker-origin.spec.ts`). It does not switch an open page to a new version by itself. On this machine's own host
it registers only when asked (`docs/testing.md`).

## Acceptance (plan issue I014)

"With the network cut, the installed app still serves a training session":
`tests/e2e/offline.spec.ts` locally and in CI (with `tests/e2e/update.spec.ts` for a deploy), `tests/e2e/prod.spec.ts` on production.

## On the landing

- Title: "Instalace a offline"
- Title (en): "Install and offline"
- Line: "Aplikace se nainstaluje z prohlížeče a trénink zvládne bez sítě; každá verze má vlastní mezipaměť."
- Line (en): "The app installs from the browser and runs a whole workout offline; each release has its own cache."
- Opens: `app/#/`
- Action: "Otevřít a nainstalovat"
- Action (en): "Open and install"
