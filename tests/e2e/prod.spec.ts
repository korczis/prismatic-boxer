import type { Page } from '@playwright/test';
import { PUSHUP_DOWN, PUSHUP_SHALLOW, PUSHUP_UP } from '../../src/analysis/pushups';
import { LOCALES, prefixOf } from '../../src/i18n/scheme.mjs';
import { ECOSYSTEM } from '../../src/landing/ecosystem';
import { runReplay } from '../../src/landing/evidence';
import { LAB_CHARTS } from '../../src/landing/lab';
import { liveCards } from '../../src/landing/live-cards';
import { news } from '../../src/landing/news';
import { projectData } from '../../src/landing/project';
import { tiles } from '../../src/landing/tiles';
import { cspMeta } from '../../src/privacy/local';
import { ROUTES, routeName } from '../../src/ui/routes';
import { expect, test } from './fixtures';
import { expectVersion } from './version';

// Production verification (project 'production', BASE_URL = the Pages URL): the live host
// serves this commit, the landing's carousel plays its live cards and links them into the app,
// the demo athlete is recognised and counted, the analyses demo is computed
// in workers, an entity page draws its live chart and leads to a related page, and the real camera
// path (Chromium's fake device) loads the pose model without an error. Every route of the route
// table renders in both languages without an error (audit item #13), and every live component
// of the landing computes its state there: the vital signs, the framing check, the method
// replay, the laboratory and the 3D cards.

/** Errors the page throws or logs while `run` runs, each with the address it happened at. */
async function errorsDuring(page: Page, run: () => Promise<void>): Promise<string[]> {
  const errors: string[] = [];
  const at = () => page.url().replace(/^.*?\/\/[^/]+/, '');
  page.on('pageerror', (e) => errors.push(`${at()}: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${at()}: ${m.text()}`);
  });
  await run();
  return errors;
}

test('production serves the expected commit', async ({ request }) => {
  const sha = process.env.EXPECTED_SHA;
  test.skip(!sha, 'EXPECTED_SHA is not set');
  const res = await request.get(`revision.txt?nocache=${sha}`);
  expect(res.ok()).toBe(true);
  expect((await res.text()).trim()).toBe(sha);
});

test('every page is served with the content security policy', async ({ request }) => {
  for (const path of ['./', './app/', './projekt/']) {
    expect(await (await request.get(path)).text(), path).toContain(cspMeta());
  }
});

test('the landing page diagnoses its live athlete and leads into the app', async ({ page }) => {
  await page.goto('./?motion=pushups');
  const count = page.getByTestId('hero-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
  await page.getByTestId('landing-start-demo').first().click();
  await expect(page).toHaveURL(/\/app\//);
});

test('the landing links the owner\'s projects BoxER is built on', async ({ page }) => {
  await page.goto('./');
  const nav = page.getByTestId('footer-ecosystem');
  await nav.scrollIntoViewIfNeeded();
  await expect(nav).toBeVisible();
  for (const e of ECOSYSTEM) {
    await expect(page.getByTestId(`eco-${e.id}`)).toHaveAttribute('href', e.url);
  }
});

test('the news and the live cards are derived on production and lead on, in both languages',
  async ({ page, baseURL }) => {
    const base = new URL(baseURL!).pathname;
    for (const [prefix, lang] of [['', 'cs'], ['en/', 'en']] as const) {
      await page.goto(`./${prefix}`);
      // The news is the changelog's feat changes over the feature records (src/landing/news.ts).
      const entries = page.locator('#novinky [data-news]');
      await expect(entries).toHaveCount(news().length);
      expect(await entries.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.news)))
        .toEqual(news().map((e) => e.id));
      const carousel = page.getByTestId('carousel');
      await carousel.scrollIntoViewIfNeeded();
      await expect(page.locator('#ukazky')).toHaveAttribute('lang', lang);
      const cards = liveCards(base);
      await expect(page.locator('#ukazky [aria-roledescription="slide"]')).toHaveCount(
        cards.length);
      for (const [i, c] of cards.entries()) {
        const href = c.href.replace(`${base}app/`, `${base}${prefix}app/`);
        await expect(page.getByTestId(`slide-link-${i}`)).toHaveAttribute('href', href);
      }
      await expect(page.getByTestId('slide-0')).toHaveAttribute('data-state', 'live', {
        timeout: 30_000 });
      await expect(page.locator('#ukazky boxer-skeleton canvas')).toHaveCount(1);
    }
    await page.getByTestId('slide-link-0').click();
    await expect(page).toHaveURL(/\/en\/app\/#\//);
    await expect(page.locator('html')).toHaveAttribute('data-route', /^\/\w/);
  });

test('the demo athlete is recognised and counted', async ({ page }) => {
  await page.goto('./app/');
  await expect(page.getByTestId('start-demo')).toBeVisible();
  await page.getByTestId('start-demo').click();
  await expect(page.getByTestId('presence')).toHaveAttribute('data-present', 'true', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('detected-exercise')).toHaveAttribute('data-exercise', /\w+/, {
    timeout: 20_000,
  });
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
});

test('AR pads go up at the demo athlete and its punches hit them', async ({ page }) => {
  await page.goto('./app/#/ar?src=demo&rounds=2');
  const score = page.getByTestId('ar-score');
  await expect(score).toHaveAttribute('data-live', /[1-9]/, { timeout: 15_000 });
  await expect.poll(async () => Number(await score.getAttribute('data-hits')), {
    timeout: 20_000,
  }).toBeGreaterThan(0);
  await expect(page.getByTestId('ar-stage')).toHaveAttribute('data-state', 'done', {
    timeout: 20_000,
  });
  await expect(page.getByTestId('ar-saved')).toBeVisible();
});

test('the analyses demo is computed in workers and drawn (issue #117)', async ({ page }) => {
  const started = page.waitForEvent('worker');
  await page.goto('./app/#/analyza?demo=1');
  expect((await started).url()).toMatch(/demo\.worker/);
  await expect(page.locator('#app')).toHaveAttribute('data-charts', '6', { timeout: 20_000 });
  await expect(page.getByTestId('demo-banner')).toBeVisible();
});

test('every kind has pages, and a page draws its live chart and leads on', async ({
  page, request,
}) => {
  // The kinds whose rows have share pages, as the build derived them from the registry
  // (scripts/share.mjs writes the sitemap): each has its card on the hub.
  const sitemap = await (await request.get('sitemap.xml')).text();
  const shared = [...new Set([...sitemap.matchAll(/\/s\/k\/([A-Za-z]+)\//g)].map((m) => m[1]))];
  expect(shared.length).toBeGreaterThan(0);
  await page.goto('./app/#/k');
  const cards = page.getByTestId('kind-card');
  await expect(cards.first()).toBeVisible();
  for (const kind of shared) {
    await expect(page.locator(`[data-testid="kind-card"][data-kind="${kind}"]`), kind)
      .toHaveCount(1);
  }
  await page.goto('./app/#/k/exercise/shadowbox');
  await expect(page.getByTestId('entity-title')).toBeVisible();
  const chart = page.getByTestId('chart-demo').first();
  await chart.scrollIntoViewIfNeeded();
  // The window is drawn full at once; a growing count is the stream running.
  const drawn = Number(await chart.getAttribute('data-points'));
  await expect.poll(async () => Number(await chart.getAttribute('data-points')), {
    timeout: 20_000,
  }).toBeGreaterThan(drawn);
  const related = page.getByTestId('entity-related').locator('[data-card]').first();
  await related.click();
  await expect(page).toHaveURL(/#\/k\/\w+\/./);
  await expect(page.getByTestId('entity-page')).toBeVisible();
});

test('the camera starts and the pose model loads', async ({ page }) => {
  await page.goto('./app/');
  await page.getByTestId('start-camera').click();
  await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready', {
    timeout: 60_000,
  });
  await expect(page.getByTestId('camera-error')).toHaveCount(0);
});

test('the social card, the figures and the project page are served', async ({ page, request }) => {
  await page.goto('./');
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect((await request.get(card!)).headers()['content-type']).toBe('image/png');
  const figure = await page.locator('[data-figure] img').first().getAttribute('src');
  expect((await request.get(figure!)).ok()).toBe(true);
  await page.goto('./projekt/');
  await expect(page.getByTestId('knowledge-recognition-tuned-on-a-model')).toBeVisible();
});

test('a share page carries its own preview and opens the app at its route',
  async ({ page, request }) => {
    const html = await (await request.get('./s/k/technique/jab/')).text();
    const image = /<meta property="og:image" content="([^"]+)"/.exec(html)![1];
    expect(image).toMatch(/\/s\/k\/technique\/jab\/og\.png$/);
    const png = Buffer.from(await (await request.get(image)).body());
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    await page.goto('./s/k/technique/jab/');
    await expect(page).toHaveURL(/app\/#\/k\/technique\/jab$/);
    await expect(page.getByTestId('entity-title')).toBeVisible();
  });

test('the living background runs on production, and what it costs', async ({ page }, info) => {
  test.setTimeout(90_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const busy = async () => {
    const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics
      .map((x) => [x.name, x.value]));
    const a = await m();
    const t0 = Date.now();
    await page.waitForTimeout(4000);
    const z = await m();
    return (z.TaskDuration - a.TaskDuration) / ((Date.now() - t0) / 1000);
  };
  const host = page.getByTestId('ambient');
  for (const url of ['./', './app/', './app/#/slovnik?group=fault']) {
    await page.goto(url);
    await expect(host).toHaveAttribute('data-mode', 'live');
    await expect.poll(async () => Number(await host.getAttribute('data-frames')), {
      timeout: 20_000,
    }).toBeGreaterThanOrEqual(30);
    const on = await busy();
    info.annotations.push({ type: 'ambient', description: `${url}: kind `
      + `${await host.getAttribute('data-kind')}, frame ${await host.getAttribute('data-frame-ms')}`
      + ` ms, ${await host.getAttribute('data-fps')} fps, opacity `
      + `${await host.evaluate((h) => h.style.opacity)}, main thread ${(on * 100).toFixed(1)} %` });
  }
  await page.evaluate(() => localStorage.setItem('boxer.ambient', 'off'));
  await page.goto('./app/');
  await expect(host).toBeHidden();
  info.annotations.push({ type: 'ambient', description: `./app/ off: main thread `
    + `${((await busy()) * 100).toFixed(1)} %` });
});

test('the installed app serves a training offline, scoped to the site, cached per build', async ({
  page, context, baseURL,
}) => {
  test.setTimeout(240_000);
  await page.goto('./app/');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  // Scope is the Pages subpath (/prismatic-boxer/), read from production, not assumed.
  expect(scope).toBe(new URL('./', baseURL).href);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const names = await page.evaluate(async () => (await caches.keys())
    .filter((k) => k.startsWith('boxer-')));
  expect(names).toHaveLength(1);
  const sha = process.env.EXPECTED_SHA;
  if (sha) expect(names[0].startsWith(`boxer-${sha.slice(0, 12)}-`)).toBe(true);
  // A missing page stays a 404 while the worker controls the site.
  const dead = await page.goto('./no-such-page/');
  expect(dead?.status()).toBe(404);
  await page.goto('./app/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  const res = await page.goto('./app/?offline=1#/trenink?mode=auto&src=demo&demo=demo&speed=3');
  expect(res?.fromServiceWorker()).toBe(true);
  await expect(page.getByTestId('offline')).toBeVisible();
  // Offline the app still says which build it is.
  if (sha) await expect(page.getByTestId('build-version')).toHaveAttribute('data-sha', sha);
  const count = page.getByTestId('rep-count');
  await expect.poll(async () => Number(await count.getAttribute('data-count')), {
    timeout: 45_000,
  }).toBeGreaterThan(0);
  await context.setOffline(false);
});

test('production shows the version its commit derives and the commit it serves',
  async ({ page }) => {
    const sha = process.env.EXPECTED_SHA;
    await page.goto('./');
    await page.locator('footer').scrollIntoViewIfNeeded();
    await expectVersion(page, page.locator('footer'), sha);
    await page.goto('./app/');
    await expectVersion(page, page.locator('#sidebar'), sha);
  });

for (const locale of LOCALES) {
  test(`every route of the app renders its page in ${locale}, without an error`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const errors = await errorsDuring(page, async () => {
      for (const r of ROUTES) {
        await page.goto('about:blank');
        await page.goto(`./${prefixOf(locale)}app/#${r.path}`);
        await expect(page.locator('main h1').first(), r.path).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('html'), r.path).toHaveAttribute('lang', locale);
        if (r.path !== '/k') {
          await expect(page, r.path).toHaveTitle(new RegExp(`^${routeName(r, locale)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · `));
        }
      }
    });
    expect(errors).toEqual([]);
  });
}

for (const locale of LOCALES) {
  test(`the landing and the project page are served in ${locale}`, async ({ page }) => {
    for (const doc of ['', 'projekt/']) {
      await page.goto(`./${prefixOf(locale)}${doc}`);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.locator(`link[rel="alternate"][hreflang="${locale}"]`)).toHaveCount(1);
    }
  });
}

// Each feature record opens a place; those on the project page are verified here, and the
// existence matrix (#existence) shows one row per record, in both languages.
for (const locale of LOCALES) {
  test(`every feature card and the existence matrix are on production in ${locale}`, async ({
    page,
  }) => {
    const features = projectData().features.map((f) => String(f.meta.id));
    await page.goto(`./${prefixOf(locale)}projekt/#existence`);
    for (const id of features) await expect(page.getByTestId(`feature-${id}`)).toHaveCount(1);
    await expect(page.getByTestId('existence-row')).toHaveCount(features.length);
    await expect(page.getByTestId('project-existence')).toHaveAttribute('lang', locale);
  });
}

test('the vital signs draw the analyser thresholds on production', async ({ page }) => {
  await page.goto('./');
  await page.locator('#vitalni-funkce').scrollIntoViewIfNeeded();
  const elbow = page.getByTestId('chart-elbow');
  await expect(elbow).toHaveAttribute('data-rendered', /^(dark|light)$/, { timeout: 20_000 });
  await expect(elbow).toHaveAttribute('data-marks', `${PUSHUP_UP},${PUSHUP_SHALLOW},${PUSHUP_DOWN}`);
  await expect(elbow.locator('canvas')).toHaveCount(1);
  await expect(page.getByTestId('chart-circles')).toHaveAttribute('data-rendered',
    /^(dark|light)$/);
});

test('the framing check judges its virtual camera on production', async ({ page }) => {
  await page.goto('./');
  const vf = page.getByTestId('viewfinder');
  await vf.scrollIntoViewIfNeeded();
  await expect(vf.getByTestId('framing-advice')).toHaveAttribute('data-advice', 'ok', {
    timeout: 20_000,
  });
  await expect(vf.locator('[data-vf-bones] line').first()).toBeAttached();
});

test('the method replay counts what the page says on production', async ({ page }) => {
  await page.goto('./');
  const replay = page.getByTestId('landing-replay');
  await replay.scrollIntoViewIfNeeded();
  await expect(replay).toHaveAttribute('data-state', 'done', { timeout: 30_000 });
  await expect(replay).toHaveAttribute('data-counted',
    String(runReplay(0).rows.reduce((n, r) => n + r.counted, 0)));
});

test('the laboratory draws its charts and counts on production', async ({ page }) => {
  await page.goto('./?lab=pushups&speed=1&noise=0');
  await page.locator('#laborator').scrollIntoViewIfNeeded();
  for (const id of LAB_CHARTS) {
    await expect(page.getByTestId(id)).toHaveAttribute('data-rendered', /^(dark|light)$/, {
      timeout: 20_000,
    });
  }
  const actions = page.getByTestId('lab-actions');
  await expect(actions).toHaveAttribute('data-params', 'pushups,1,0');
  expect(Number(await actions.getAttribute('data-count'))).toBeGreaterThan(2);
});

test('a 3D card of the landing plays its motion on production', async ({ page }) => {
  await page.goto('./');
  const card = page.getByTestId(`tile-${tiles()[0].id}`);
  await card.locator('[data-stage]').scrollIntoViewIfNeeded();
  await expect(card).toHaveAttribute('data-state', 'live', { timeout: 30_000 });
  const skeleton = card.getByTestId('skeleton');
  const t0 = await skeleton.getAttribute('data-t');
  await expect.poll(() => skeleton.getAttribute('data-t'), { timeout: 15_000 }).not.toBe(t0);
});

test('the static API answers on production from the commit it serves, held to its schemas',
  async ({ request, page }) => {
    // ADR 0015, docs/api.md. Imported here so this block stays one hunk of its own.
    const { ENDPOINTS, listPath, listSchema, SCHEMAS } = await import('../../src/api/schema');
    const { validate } = await import('../../src/api/validate');
    const revision = (await (await request.get(`revision.txt?nocache=${Date.now()}`)).text())
      .trim();
    const json = async (path: string) => {
      const res = await request.get(`${path}?nocache=${revision}`);
      expect(res.ok(), path).toBe(true);
      return res.json();
    };
    const index = await json('api/v1/index.json');
    expect(index.revision).toBe(revision);
    expect(validate(index, SCHEMAS.Index, SCHEMAS)).toEqual([]);
    const openapi = await json('api/v1/openapi.json');
    expect(openapi.info.version).toBe(index.version);
    for (const e of ENDPOINTS) {
      for (const lang of index.languages as string[]) {
        const doc = await json(listPath(e.id, lang));
        expect(validate(doc, listSchema(e.schema), openapi.components.schemas), `${lang} ${e.id}`)
          .toEqual([]);
        expect(doc.revision).toBe(revision);
      }
    }
    // The app's section fetches it from the same site and shows it.
    await page.goto('app/#/zmeny?try=exercises&lang=en');
    await expect(page.getByTestId('api-result')).toContainText(`"revision": "${revision}"`);
  });
