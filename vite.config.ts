import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { buildInfo } from './scripts/release/build-info.mjs';
import { merged } from './scripts/release/lib.mjs';
import { pending } from './scripts/release/changelog.mjs';
import { i18nHtml, writeMirrors } from './src/i18n/html';
import { landingHtml } from './src/landing/html';
import { SITE_URL, STORY } from './src/landing/story';
import { withCsp } from './src/privacy/local';
import { serviceWorker } from './src/pwa/plugin';
import { themeHtml } from './src/theme/plugin';
import { appHead } from './src/ui/share';

// GitHub Pages serves the project under /prismatic-boxer/; BASE overrides it (e2e uses /).
const base = process.env.BASE ?? '/prismatic-boxer/';

// The pages: the landing at the root, the app under app/, under the hood at projekt/, and the
// 3D skeleton to put in an <iframe> at embed/.
const input: Record<string, string> = { main: 'index.html' };
if (existsSync('app/index.html')) input.app = 'app/index.html';
if (existsSync('projekt/index.html')) input.projekt = 'projekt/index.html';
if (existsSync('embed/index.html')) input.embed = 'embed/index.html';
// Every page again in English, at en/ (ADR 0014): copies of the sources above, written here and
// ignored by git; i18nHtml() makes each copy the language its address names. Unit tests read
// this config too and need no pages.
if (!process.env.VITEST) Object.assign(input, writeMirrors(process.cwd()));

// The version, commit and commit date of this build (ADR 0013), for src/ui/version.ts: injected into
// the browser's code, and set on globalThis for the landing, which renders here in Node.
const BUILD = buildInfo();
(globalThis as { __BUILD__?: unknown }).__BUILD__ = BUILD;
// The changelog the changes page (#/zmeny) lists: CHANGELOG.md with the release this build is
// going to be on top, derived from the commits since the last tag (scripts/release/changelog.mjs).
const CHANGELOG = pending();
(globalThis as { __CHANGELOG__?: unknown }).__CHANGELOG__ = CHANGELOG;
// The versions tagged already (CHANGELOG.md may trail them until the release sync); the rest of
// the list is the release this build is going to be.
const TAGGED = merged().map((tag: string) => tag.replace(/^v/, ''));
(globalThis as { __TAGGED__?: unknown }).__TAGGED__ = TAGGED;

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(BUILD), __CHANGELOG__: JSON.stringify(CHANGELOG),
    __TAGGED__: JSON.stringify(TAGGED) },
  // Every built page carries the Content Security Policy (roadmap R07); the dev server does not,
  // so its module reloading keeps working. serviceWorker() writes dist/sw.js, the installable,
  // offline app (src/pwa), from the pages as they are written.
  // The app's head gets its link-preview tags (src/ui/share.ts) before i18nHtml() moves them to
  // each language's address; every route and entity page has its own share page, written after
  // the build by scripts/share.mjs.
  plugins: [landingHtml(),
    { name: 'boxer-share-head', transformIndexHtml: { order: 'pre' as const,
      handler: (html: string) => appHead(html, SITE_URL, STORY.meta) } },
    i18nHtml(), themeHtml(), tailwindcss(),
    { name: 'boxer-csp', apply: 'build', transformIndexHtml: (html: string) => withCsp(html) },
    serviceWorker()],
  build: {
    target: 'es2022',
    rollupOptions: { input },
    // The coverage build stays unminified: V8 ranges then map back to source lines one to one.
    minify: process.env.COVERAGE !== '1',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The exercise scripts run only in the kernel: fetched from CI where none was built.
    globalSetup: 'tests/unit/global-setup.ts',
    // Many tests replay whole trainings; a shared runner with coverage on takes several times
    // longer over one than a laptop.
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['json', 'lcovonly', 'text-summary'],
      reportsDirectory: 'coverage/unit',
    },
  },
});
