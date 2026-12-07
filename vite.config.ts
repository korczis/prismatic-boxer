import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { buildInfo } from './scripts/release/build-info.mjs';
import { landingHtml } from './src/landing/html';

// GitHub Pages serves the project under /prismatic-boxer/; BASE overrides it (e2e uses /).
const base = process.env.BASE ?? '/prismatic-boxer/';

// Three pages: the landing at the root, the app under app/, under the hood at projekt/.
const input: Record<string, string> = { main: 'index.html' };
if (existsSync('app/index.html')) input.app = 'app/index.html';
if (existsSync('projekt/index.html')) input.projekt = 'projekt/index.html';

// The version, commit and time of this build (ADR 0013), for src/ui/version.ts: injected into
// the browser's code, and set on globalThis for the landing, which renders here in Node.
const BUILD = buildInfo();
(globalThis as { __BUILD__?: unknown }).__BUILD__ = BUILD;

export default defineConfig({
  base,
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [landingHtml(), tailwindcss()],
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
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['json', 'lcovonly', 'text-summary'],
      reportsDirectory: 'coverage/unit',
    },
  },
});
