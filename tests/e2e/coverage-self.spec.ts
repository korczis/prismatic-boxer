import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { CoverageReport, type V8CoverageEntry } from 'monocart-coverage-reports';
import { preciseCoverage } from './fixtures';

// The suite's browser coverage, proved through the gate itself on a page of its own: a branch
// first taken after a goto that changes only the hash counts as run. The probe keeps its document
// across that goto, as the app does between its views. Playwright's page.coverage, stopped and
// started again around the goto as the suite once did, loses the branch; the spec checks that too,
// so it would notice if the probe stopped exercising the fault.

const GATE = fileURLToPath(new URL('../../scripts/coverage.mjs', import.meta.url));
const PAGE = '__coverage-probe/index.html';
// Line 4 runs only after the hash has changed.
const PROBE = `function seen(hash) {
  let text = 'start';
  if (hash === '#after') {
    text = 'after';
  }
  document.body.dataset.seen = text;
}
seen(location.hash);
addEventListener('hashchange', () => seen(location.hash));
`;

/** A read of the page's coverage so far. */
type Read = () => Promise<V8CoverageEntry[]>;

const serve = (page: Page) => page.route('**/__coverage-probe/**', (route) => {
  const script = route.request().url().endsWith('.js');
  return route.fulfill({
    contentType: script ? 'text/javascript' : 'text/html',
    body: script ? PROBE
      : '<!doctype html><title>probe</title><body><script src="probe.js"></script>',
  });
});

/** Opens the probe, reads, takes the branch by a goto that changes only the hash, reads again. */
async function drive(page: Page, read: Read): Promise<V8CoverageEntry[][]> {
  await serve(page);
  await page.goto(PAGE);
  await expect(page.locator('body')).toHaveAttribute('data-seen', 'start');
  const first = await read();
  await page.goto(`${PAGE}#after`);
  await expect(page.locator('body')).toHaveAttribute('data-seen', 'after');
  return [first, await read()];
}

/** The gate's exit code and output on the probe, judged from these reads of its coverage. */
async function verdict(reads: V8CoverageEntry[][]): Promise<{ status: number | null;
  out: string; }> {
  const dir = mkdtempSync(join(tmpdir(), 'boxer-coverage-probe-'));
  try {
    const git = (...args: string[]) => spawnSync('git', ['-c', 'user.email=probe@example.invalid',
      '-c', 'user.name=probe', ...args], { cwd: dir });
    git('init', '-q', '-b', 'main');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/probe.ts'), PROBE);
    git('add', '-A');
    git('commit', '-qm', 'probe');
    // Every read is added on its own, as the fixture adds them.
    const report = new CoverageReport({
      name: 'probe', outputDir: join(dir, 'e2e'), reports: ['json', 'lcovonly'], logging: 'error',
      entryFilter: (entry) => entry.url.endsWith('/__coverage-probe/probe.js'),
      sourcePath: () => 'src/probe.ts',
    });
    for (const list of reads) await report.add(list);
    await report.generate();
    mkdirSync(join(dir, 'unit'));
    writeFileSync(join(dir, 'unit/coverage-final.json'), '{}');
    const r = spawnSync(process.execPath, [GATE, '--unit', join(dir, 'unit/coverage-final.json'),
      '--e2e', join(dir, 'e2e/coverage-final.json')], {
      env: { ...process.env, COVERAGE_ROOT: dir, COVERAGE_BASE: '' }, encoding: 'utf8',
    });
    return { status: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test.beforeEach(({ browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop',
    'V8 coverage is Chromium\'s, and the probe is the same at every viewport');
});

test('the suite\'s coverage counts a branch first taken after a hash-only goto', async ({
  page,
}) => {
  const v8 = await preciseCoverage(page, (url) => url.endsWith('/__coverage-probe/probe.js'));
  const reads = await drive(page, v8.take);
  await v8.stop();
  const { status, out } = await verdict(reads);
  expect(status, out).toBe(0);
});

test('stopped and started again around that goto, the branch is lost', async ({ page }) => {
  const start = () => page.coverage.startJSCoverage({ resetOnNavigation: false });
  await start();
  const reads = await drive(page, async () => {
    const list = await page.coverage.stopJSCoverage();
    await start();
    return list;
  });
  await page.coverage.stopJSCoverage();
  const { status, out } = await verdict(reads);
  expect(status, out).toBe(1);
  expect(out).toContain('src/probe.ts: lines 4');
});
