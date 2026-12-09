import { defineConfig, devices } from '@playwright/test';
import { cameraArgs } from './tests/e2e/chromium';

// Local and CI: `BASE=/ yarn build && yarn test:e2e` serves dist/ with `vite preview` and runs
// the desktop and mobile projects. Production verification: `BASE_URL=<page url>
// npx playwright test --project=production` runs tests/e2e/prod.spec.ts against the live host
// and starts no server.
const prod = process.env.BASE_URL;
const ci = !!process.env.CI;
const coverage = process.env.COVERAGE === '1';
// Parallel checkouts (worktrees) each pick their own port; reuseExistingServer would otherwise
// test whatever another checkout serves on the default one.
const port = Number(process.env.PORT ?? 4173);
const local = `http://127.0.0.1:${port}/`;

// These specs run the pose model on a video for as long as they last. In parallel they starve
// each other (and every other test) of the processor, so they have a project with one worker.
const pose = /(pose-rate|framing|framing-close|biomech-camera|real-camera|ar-camera)\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: coverage ? './tests/e2e/coverage-setup.ts' : undefined,
  globalTeardown: coverage ? './tests/e2e/coverage-teardown.ts' : undefined,
  use: {
    baseURL: prod ?? local,
    trace: 'on-first-retry',
    permissions: ['camera'],
    // A Czech browser: the bare root stays Czech (ADR 0014). tests/e2e/i18n.spec.ts says
    // `en-US` where it means an English one.
    locale: 'cs-CZ',
    launchOptions: { args: cameraArgs() },
    // The app's service worker (src/pwa) would answer the suite's requests from its cache and
    // hide them from page.route; tests/e2e/offline.spec.ts and production allow it.
    serviceWorkers: 'block',
  },
  // The local projects never run against production, and production runs nothing else.
  projects: prod
    ? [
      {
        name: 'production',
        testMatch: /prod\.spec\.ts/,
        use: {
          ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 },
          serviceWorkers: 'allow',
        },
      },
    ]
    : [
      {
        name: 'desktop',
        testIgnore: [/prod\.spec\.ts/, pose],
        use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      },
      {
        name: 'mobile',
        testIgnore: [/prod\.spec\.ts/, pose],
        use: {
          ...devices['Desktop Chrome'],
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 3,
        },
      },
      {
        name: 'pose',
        testMatch: pose,
        workers: 1,
        use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
      },
    ],
  webServer: prod
    ? undefined
    : {
      command: `npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
      url: local,
      // vite preview serves under the config's base: the same / the e2e build was made with.
      env: { BASE: process.env.BASE ?? '/' },
      reuseExistingServer: !ci,
      timeout: 60_000,
    },
});
