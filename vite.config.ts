import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { landingHtml } from './src/landing/html';
import { withCsp } from './src/privacy/local';

// GitHub Pages serves the project under /prismatic-boxer/; BASE overrides it (e2e uses /).
const base = process.env.BASE ?? '/prismatic-boxer/';

// Three pages: the landing at the root, the app under app/, under the hood at projekt/.
const input: Record<string, string> = { main: 'index.html' };
if (existsSync('app/index.html')) input.app = 'app/index.html';
if (existsSync('projekt/index.html')) input.projekt = 'projekt/index.html';

export default defineConfig({
  base,
  // Every built page carries the Content Security Policy (roadmap R07); the dev server does not,
  // so its module reloading keeps working.
  plugins: [landingHtml(), tailwindcss(),
    { name: 'boxer-csp', apply: 'build', transformIndexHtml: (html: string) => withCsp(html) }],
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
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['json', 'lcovonly', 'text-summary'],
      reportsDirectory: 'coverage/unit',
    },
  },
});
