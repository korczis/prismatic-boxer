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
  reports: ['raw', 'json', 'lcovonly', 'console-summary'],
  // The app's own chunks only: not the MediaPipe runtime, not vendored workers.
  entryFilter: (entry) => /\/assets\/[^/]+\.js(\?|$)/.test(entry.url),
  sourceFilter: (sourcePath) => /(^|\/)src\/.+\.ts$/.test(sourcePath),
  sourcePath: (filePath) => {
    const i = filePath.indexOf('src/');
    return i >= 0 ? filePath.slice(i) : filePath;
  },
};

const collect = process.env.COVERAGE === '1';

/**
 * V8 drops the counts of a document's scripts once the page navigates away from it, so the
 * coverage is taken (and restarted) before every goto and reload; a spec that navigates by a
 * click calls flushCoverage() first. A goto that changes only the hash keeps the document, and
 * after the restart V8 no longer tells the branches of its functions apart: a branch first taken
 * then counts as never run, so its test opens the page directly.
 */
export const test = base.extend<{ flushCoverage: () => Promise<void> }>({
  flushCoverage: [
    async ({ page, browserName }, use) => {
      const on = collect && browserName === 'chromium';
      // The exercise scripts load behind the page (ADR 0012). A spec starts once they have
      // settled, so one that drives a frozen clock counts the same push-ups on every run; a page
      // without the app's scripts has no mark to wait for. A spec about the loading itself goes
      // with `waitUntil: 'commit'`.
      const settled = () => page.locator('html[data-scripts="loading"]')
        .waitFor({ state: 'detached' });
      const goto = page.goto.bind(page);
      const reload = page.reload.bind(page);
      page.goto = async (...args: Parameters<typeof goto>) => {
        await flush();
        const response = await goto(...args);
        if (args[1]?.waitUntil !== 'commit') await settled();
        return response;
      };
      page.reload = async (...args: Parameters<typeof reload>) => {
        await flush();
        const response = await reload(...args);
        await settled();
        return response;
      };
      const report = new CoverageReport(coverageOptions);
      // Before the first page there is nothing to add; an empty list is logged as an error.
      const add = async () => {
        const list = await page.coverage.stopJSCoverage();
        if (list.length) await report.add(list);
      };
      const flush = async () => {
        if (!on) return;
        await add();
        await page.coverage.startJSCoverage({ resetOnNavigation: false });
      };
      if (on) await page.coverage.startJSCoverage({ resetOnNavigation: false });
      await use(flush);
      if (on) await add();
    },
    { auto: true },
  ],
});

export { expect };
