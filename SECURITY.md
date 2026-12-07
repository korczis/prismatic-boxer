# Security

Prismatic BoxER runs entirely in the browser. Camera frames are analysed on the device by
MediaPipe (WebAssembly, GPU where available) and never sent anywhere; the journal, the
unfinished training and the overlay preferences live in the browser's localStorage, key by key
in [docs/privacy.md](docs/privacy.md). There is no server and no account. The gate
`scripts/gates/local-only.mjs` refuses any network request in the app's code that does not say
why (loading the pose model from this same origin is the one that does).

Only the version served at <https://korczis.github.io/prismatic-boxer/> is supported.

Report a vulnerability privately through GitHub's
[security advisories](https://github.com/korczis/prismatic-boxer/security/advisories/new), not in
a public issue. Expect an answer within a week.
