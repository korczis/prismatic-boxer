import { expect, test as base, type Page } from '@playwright/test';
import {
  CoverageReport, type CoverageReportOptions, type V8CoverageEntry,
} from 'monocart-coverage-reports';

/**
 * End-to-end coverage: with COVERAGE=1 every test records Chromium's V8 coverage of the app's
 * own bundles and adds it to one monocart report; tests/e2e/coverage-teardown.ts turns the
 * collected data into coverage/e2e/coverage-final.json (Istanbul) through the source maps, so
 * scripts/coverage.mjs judges src/** lines the browser ran.
 */
const APP_CHUNK = /\/assets\/[^/]+\.js(\?|$)/;

export const coverageOptions: CoverageReportOptions = {
  name: 'e2e',
  outputDir: 'coverage/e2e',
  reports: ['raw', 'json', 'lcovonly', 'console-summary'],
  // The app's own chunks only: not the MediaPipe runtime, not vendored workers.
  entryFilter: (entry) => APP_CHUNK.test(entry.url),
  sourceFilter: (sourcePath) => /(^|\/)src\/.+\.ts$/.test(sourcePath),
  sourcePath: (filePath) => {
    const i = filePath.indexOf('src/');
    return i >= 0 ? filePath.slice(i) : filePath;
  },
};

const collect = process.env.COVERAGE === '1';

/** Whether a goto from `from` to `to` keeps the document: only a new fragment differs. */
export function keepsDocument(from: string, to: string, baseURL?: string): boolean {
  if (!/^https?:/.test(from)) return false;
  const now = new URL(from);
  const next = new URL(to, baseURL ?? from);
  if (!next.hash || next.hash === now.hash) return false;
  now.hash = '';
  next.hash = '';
  return now.href === next.href;
}

/**
 * Playwright's JS coverage of one page, read (stopped and started again) before every goto that
 * leaves the document. A restart loses V8's block counts of every function compiled before it:
 * such a function then reports its calls alone, monocart keeps the block counts of the earlier
 * read, and a branch first taken after the restart counts as never run. So a goto that changes
 * only the hash, which keeps the document and its functions, reads nothing; the document's
 * counts are read before it is left (tests/e2e/coverage-self.spec.ts proves both ways).
 * A separate CDP session that reads without stopping would avoid restarts altogether, but it
 * keeps Chromium from applying context.setOffline() to the page.
 */
export async function pageCoverage(page: Page, baseURL?: string) {
  const start = () => page.coverage.startJSCoverage({ resetOnNavigation: false });
  await start();
  /** Everything so far, for a navigation that leaves the document. */
  const read = async (): Promise<V8CoverageEntry[]> => {
    const list = await page.coverage.stopJSCoverage();
    await start();
    return list;
  };
  return {
    read,
    /** What a goto to `url` would lose: nothing when it keeps the document. */
    beforeGoto: async (url: string) => keepsDocument(page.url(), url, baseURL) ? [] : read(),
    stop: (): Promise<V8CoverageEntry[]> => page.coverage.stopJSCoverage(),
  };
}

/**
 * V8 drops the counts of a document's scripts once the page navigates away from it, so the
 * coverage is read before every goto that leaves the document and every reload; a spec that
 * leaves the document by a click calls flushCoverage() first.
 */
export const test = base.extend<{ flushCoverage: () => Promise<void> }>({
  flushCoverage: [
    async ({ page, browserName, baseURL }, use) => {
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
        await add(await cov?.beforeGoto(args[0]) ?? []);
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
      const cov = on ? await pageCoverage(page, baseURL) : null;
      // Before the first page there is nothing to add; an empty list is logged as an error.
      const add = async (list: V8CoverageEntry[]) => {
        if (list.length) await report.add(list);
      };
      const flush = async () => add(await cov?.read() ?? []);
      await use(flush);
      if (cov) await add(await cov.stop());
    },
    { auto: true },
  ],
});

export { expect };
