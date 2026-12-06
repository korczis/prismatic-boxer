// Renders the social card (public/og/og.png, 1200x630) from the landing page's live hero, so
// the picture shared on social media is the simulator itself, not a drawing of it.
//
//   BASE=/ yarn build && npx vite preview --port 4173 &
//   node scripts/shots.mjs [url]          default http://127.0.0.1:4173/?motion=shadowbox
//
// Exit 0 with the file written, 1 when the page never drew the athlete.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/?motion=shadowbox';
const out = join(root, 'public/og/og.png');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
  await page.goto(url);
  // Wait until the athlete is drawn and recognised: the card shows a diagnosis, not a blank.
  await page.getByTestId('sim-detected').filter({ hasNotText: 'Čekám' })
    .waitFor({ timeout: 20_000 });
  await page.waitForTimeout(600);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(`wrote ${out}`);
} catch (e) {
  console.error(`shots: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
