import tailwindcss from '@tailwindcss/vite';
import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { landingHtml } from './src/landing/html';

// GitHub Pages serves the project under /prismatic-boxer/; BASE overrides it (e2e uses /).
const base = process.env.BASE ?? '/prismatic-boxer/';

// Two pages: the landing at the root, the app under app/.
const input: Record<string, string> = { main: 'index.html' };
if (existsSync('app/index.html')) input.app = 'app/index.html';

export default defineConfig({
  base,
  plugins: [landingHtml(), tailwindcss()],
  build: {
    target: 'es2022',
    rollupOptions: { input },
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['json', 'text-summary'],
      reportsDirectory: 'coverage/unit',
    },
  },
});
