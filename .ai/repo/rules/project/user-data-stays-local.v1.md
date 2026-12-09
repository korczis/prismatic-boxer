---
id: project.user-data-stays-local
version: 1
kind: rule
title: Camera frames, landmarks and the journal never leave the device
description: Pose recognition runs in the browser (MediaPipe in WebAssembly on the GPU or CPU) and the journal lives in localStorage; the app's own code makes no network request and the built site loads nothing from another origin, checked by scripts/gates/local-only.mjs.
statement: Make no network request from the app's code under src/ (fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon) and use nothing the page policy cannot stop (RTCPeerConnection, new Worker, a service worker's registration, importScripts, window.open) unless the line states why with `// network: <reason>` (a same-origin asset), never name a worker's script by another origin's URL, load no script or stylesheet from another origin in the built site, and keep `node scripts/gates/local-only.mjs` green.
status: active
class: blocking
depends_on: []
tags: [privacy, camera, local-first]
x-majordomus:
  tests: [scripts/gates/local-only.mjs, tests/unit/gates.test.ts]
---

# Rationale

The product films a person training at home. The landing page promises "Lékařské tajemství":
no frame leaves the device (ADR 0001). A promise the code can break silently is not a promise,
so the gate reads the code and the build.

# Required behaviour

- The pose model and the WebAssembly runtime are served from this site (`public/models`,
  `public/mediapipe/wasm`, fetched at build time by `scripts/assets.mjs` with a pinned sha256).
- The journal, the draft of a running routine and the settings are kept in `localStorage`;
  export and import are files the person moves.
- No analytics, no telemetry, no third-party font or CDN.

# Failure behaviour

The gate exits 1 naming `path:line`; CI fails.

# Verification

`node scripts/gates/local-only.mjs`; the unit tests prove a refusal for an unexplained request,
a marker without a reason, an unexplained service-worker registration or `importScripts`, a
worker script from another origin (even with a reason) and a foreign script in the build.
