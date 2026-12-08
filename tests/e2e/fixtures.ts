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

/**
 * Chromium's precise V8 coverage of one page: started once, then read as often as needed without
 * stopping it. Each read returns the counts since the one before, and monocart adds them up.
 *
 * Playwright's page.coverage can only stop and start again, and a restart loses V8's block counts
 * of every function compiled before it: such a function then reports its calls alone, monocart
 * keeps the block counts of the earlier read, and a branch first taken after the restart counts as
 * never run. A goto that changes only the hash keeps the document and its functions, so that is
 * where it struck (tests/e2e/coverage-self.spec.ts proves both ways).
 */
export async function preciseCoverage(page: Page, keep: (url: string) => boolean) {
  const cdp = await page.context().newCDPSession(page);
  const sources = new Map<string, Promise<string | null>>();
  cdp.on('Debugger.scriptParsed', (e) => {
    if (!keep(e.url)) return;
    sources.set(e.scriptId, cdp.send('Debugger.getScriptSource', { scriptId: e.scriptId })
      .then((r) => r.scriptSource, () => null));
  });
  // The debugger is on only to hand over the sources; it never stops the page.
  cdp.on('Debugger.paused', () => void cdp.send('Debugger.resume').catch(() => {}));
  await Promise.all([
    cdp.send('Profiler.enable'),
    cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true }),
    cdp.send('Debugger.enable'),
    cdp.send('Debugger.setSkipAllPauses', { skip: true }),
  ]);
  /** The counts since the last read, of the scripts `keep` chose. */
  const take = async (): Promise<V8CoverageEntry[]> => {
    const { result } = await cdp.send('Profiler.takePreciseCoverage');
    const entries: V8CoverageEntry[] = [];
    for (const entry of result) {
      const source = await sources.get(entry.scriptId);
      if (source) entries.push({ ...entry, source } as V8CoverageEntry);
    }
    return entries;
  };
  return { take, stop: () => cdp.detach() };
}

/**
 * V8 drops the counts of a document's scripts once the page navigates away from it, so the
 * coverage is read before every goto and reload; a spec that navigates by a click calls
 * flushCoverage() first.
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
      const v8 = on ? await preciseCoverage(page, (url) => APP_CHUNK.test(url)) : null;
      // Before the first page there is nothing to add; an empty list is logged as an error.
      const flush = async () => {
        const list = await v8?.take() ?? [];
        if (list.length) await report.add(list);
      };
      await use(flush);
      if (v8) {
        await flush();
        await v8.stop();
      }
    },
    { auto: true },
  ],
});

export { expect };
