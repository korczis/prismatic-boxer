// Screenshots of the running site for the README: the landing, its laboratory and a training of
// the demo athlete on a phone. The social card is not one of them: it is drawn from public/og/og.svg
// by `yarn readme`.
//
//   BASE=/ yarn build && BASE=/ npx vite preview --port 4173 &
//   node scripts/shots.mjs [site]         default http://127.0.0.1:4173/
//
// Exit 0 with the files written, 1 when a page never showed what it should.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = process.argv[2] ?? 'http://127.0.0.1:4173/';

/** Each waits for a measured state, so a picture shows a diagnosis and never a blank page. */
const SHOTS = [
  { name: 'landing', path: '?motion=shadowbox', width: 1280, height: 800,
    ready: '[data-testid="hero-count"]:not([data-count="0"])' },
  { name: 'laboratory', path: '?lab=circles&speed=1&noise=1&max=lab', width: 1280, height: 1000,
    ready: '[data-testid="lab-state"][data-rendered]' },
  { name: 'training', path: 'app/#/trenink?mode=auto&src=demo&demo=pushups&go=1', width: 390,
    height: 844, ready: '[data-testid="rep-count"]:not([data-count=""], [data-count="0"])' },
];

const browser = await chromium.launch();
try {
  for (const s of SHOTS) {
    const page = await browser.newPage({ viewport: { width: s.width, height: s.height } });
    await page.goto(site + s.path);
    await page.locator(s.ready).waitFor({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    const path = join(root, `docs/img/shot-${s.name}.png`);
    await page.screenshot({ path });
    await page.close();
    console.log(`shots: wrote ${path}`);
  }
} catch (e) {
  console.error(`shots: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
