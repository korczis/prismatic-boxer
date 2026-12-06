import { expect, test as base } from '@playwright/test';
import { CoverageReport, type CoverageReportOptions } from 'monocart-coverage-reports';

/**
 * End-to-end coverage: with COVERAGE=1 every test records Chromium's V8 coverage of the app's
 * own bundles and adds it to one monocart report; tests/e2e/coverage-teardown.ts turns the
 * collected data into coverage/e2e/coverage-final.json (Istanbul) through the source maps, so
 * scripts/coverage.mjs judges src/** lines the browser ran.
 */
export const coverageOptions: CoverageReportOptions = {
  name: 'e2e',
  outputDir: 'coverage/e2e',
  reports: ['raw', 'json', 'console-summary'],
  // The app's own chunks only: not the MediaPipe runtime, not vendored workers.
  entryFilter: (entry) => /\/assets\/[^/]+\.js(\?|$)/.test(entry.url),
  sourceFilter: (sourcePath) => /(^|\/)src\/.+\.ts$/.test(sourcePath),
  sourcePath: (filePath) => {
    const i = filePath.indexOf('src/');
    return i >= 0 ? filePath.slice(i) : filePath;
  },
};

const collect = process.env.COVERAGE === '1';

export const test = base.extend<{ coverage: void }>({
  coverage: [
    async ({ page, browserName }, use) => {
      const on = collect && browserName === 'chromium';
      if (on) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use();
      if (on) {
        const entries = await page.coverage.stopJSCoverage();
        await new CoverageReport(coverageOptions).add(entries);
      }
    },
    { auto: true },
  ],
});

export { expect };
