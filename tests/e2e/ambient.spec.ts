import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { FRAME_BUDGET_MS, IDLE_MS, TIERS } from '../../src/ambient/policy';
import { LOOKS } from '../../src/ambient/kinds';
import { AA } from '../../src/ambient/palette';
import { expect, test } from './fixtures';

// The living background (src/ambient) in a real Chromium: it renders behind every page, follows
// the page's kind and the live pose, pauses when hidden, honours reduced motion, save-data and a
// weak device, keeps the person's choice, never costs a text its contrast, and measures itself.

const host = (page: Page) => page.getByTestId('ambient');
const data = (page: Page, key: string) => host(page).evaluate((h, k) => h.dataset[k] ?? '', key);
const frames = (page: Page) => data(page, 'frames').then(Number);

/** How many of the background canvas' pixels are not fully transparent, and a hash of them. */
const ink = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('[data-testid="ambient-canvas"]');
  if (!c) return { n: 0, hash: 0, w: 0 };
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  let hash = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 0) n++;
    hash = (hash * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) % 1_000_000_007;
  }
  return { n, hash, w: c.width };
});

const running = async (page: Page) => {
  await expect(host(page)).toHaveAttribute('data-state', 'running');
  await expect.poll(() => frames(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(15);
};

/**
 * The worst contrast of any text that sits over the background, against what the layer shows
 * under it now: every pixel of the canvas at the layer's opacity over the page's surface, then
 * every translucent background between the body and the text.
 */
const worstContrast = (page: Page) => page.evaluate(() => {
  // A computed colour may be rgb(), oklab() or color(srgb ...): the browser itself paints it.
  const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    .getContext('2d', { willReadFrequently: true })!;
  probe.globalCompositeOperation = 'copy';
  const seen = new Map<string, number[]>();
  const rgba = (c: string) => {
    if (!seen.has(c)) {
      probe.fillStyle = c;
      probe.fillRect(0, 0, 1, 1);
      const d = probe.getImageData(0, 0, 1, 1).data;
      seen.set(c, [d[0], d[1], d[2], d[3] / 255]);
    }
    return seen.get(c)!;
  };
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (t: number[], b: number[], a: number) => [0, 1, 2].map((i) => b[i] + (t[i] - b[i]) * a);
  const h = document.getElementById('ambient')!;
  const c = h.querySelector('canvas');
  // The opacity the layer settles at, not a moment of its transition.
  const opacity = Number(h.style.opacity);
  const surface = rgba(getComputedStyle(document.body).backgroundColor);
  // Distinct colours the layer shows (quantised): the surface itself is one of them.
  const under = new Map<string, number[]>([['s', surface]]);
  if (c && getComputedStyle(c).display !== 'none') {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    for (let i = 0; i < d.length; i += 4) {
      const px = over([d[i], d[i + 1], d[i + 2]], surface, (d[i + 3] / 255) * opacity);
      under.set(px.map((v) => Math.round(v)).join(), px);
    }
  }
  // Texts grouped by their colour and the translucent backgrounds between them and the body.
  const combos = new Map<string, { fg: number[]; layers: number[][]; where: string }>();
  let texts = 0;
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (!el.checkVisibility() || el.closest('#ambient, svg, [aria-hidden="true"]')) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const fg = rgba(getComputedStyle(el).color);
    // An opaque background, or a picture, between the text and the body hides the layer.
    const layers: number[][] = [];
    let hidden = false;
    for (let e: HTMLElement | null = el; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      const bg = rgba(s.backgroundColor);
      if (s.backgroundImage !== 'none' || bg[3] === 1) {
        hidden = true;
        break;
      }
      if (bg[3] > 0) layers.unshift(bg);
    }
    if (hidden || fg[3] < 1) continue;
    texts += 1;
    combos.set(JSON.stringify([fg, layers]), { fg, layers,
      where: `${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 30)}"` });
  }
  let worst = 21;
  let where = '';
  for (const { fg, layers, where: w } of combos.values()) {
    for (const u of under.values()) {
      const bg = layers.reduce((b, l) => over(l, b, l[3]), u);
      const [x, y] = [lum(fg), lum(bg)];
      const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      if (ratio < worst) {
        worst = ratio;
        where = w;
      }
    }
  }
  return { worst, where, texts, colours: under.size };
});

test.describe('the living background', () => {
  test('renders behind the content of the landing, the app and the project page', async ({
    page,
  }) => {
    for (const url of ['./', './app/', './projekt/']) {
      await page.goto(url);
      await running(page);
      const box = await host(page).evaluate((h) => {
        const s = getComputedStyle(h);
        return { first: document.body.firstElementChild === h, pos: s.position, z: s.zIndex,
          events: s.pointerEvents, hidden: h.getAttribute('aria-hidden'),
          on: document.documentElement.dataset.ambient };
      });
      expect(box).toEqual({ first: true, pos: 'fixed', z: '-1', events: 'none', hidden: 'true',
        on: 'live' });
      const { n, w } = await ink(page);
      expect(n, `${url}: inked pixels`).toBeGreaterThan(50);
      // Drawn at a quarter of the width, at most 30 frames a second.
      const vw = await page.evaluate(() => innerWidth);
      expect(w).toBe(Math.max(16, Math.round(vw * TIERS.full.scale)));
      expect(Number(await data(page, 'fps'))).toBeLessThanOrEqual(TIERS.full.fps + 3);
      // The content is above it: the middle of the screen is never the canvas.
      const top = await page.evaluate(() => document.elementFromPoint(innerWidth / 2,
        innerHeight / 2)?.closest('#ambient'));
      expect(top).toBeNull();
    }
  });

  test('takes the hue and motion of the page\'s kind, and the theme\'s colours', async ({
    page,
  }) => {
    await page.goto('./app/#/slovnik?group=fault');
    await expect(host(page)).toHaveAttribute('data-kind', 'fault');
    await page.goto('./app/#/knihovna?kind=metric');
    await expect(host(page)).toHaveAttribute('data-kind', 'metric');
    await page.evaluate(() => { location.hash = '#/slovnik?term=jab'; });
    await expect(host(page)).toHaveAttribute('data-kind', 'technique');
    await page.evaluate(() => { location.hash = '#/historie'; });
    await expect(host(page)).toHaveAttribute('data-kind', 'session');
    const dark = await host(page).evaluate((h) => h.style.opacity);
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect.poll(() => host(page).evaluate((h) => h.style.opacity)).not.toBe(dark);
    await running(page);
  });

  test('follows the live pose while training and the demo athlete elsewhere', async ({ page }) => {
    await page.goto('./app/#/trenink?mode=auto&src=demo&demo=shadowbox&go=1');
    await expect(host(page)).toHaveAttribute('data-source', 'live');
    // The training view is heavy itself: the layer leaves it the main thread.
    await expect(host(page)).toHaveAttribute('data-tier', 'lite');
    await expect(host(page)).toHaveAttribute('data-reason', 'busy');
    await expect.poll(() => data(page, 'drawn'), { timeout: 15_000 }).toBe('live');
    await page.evaluate(() => { location.hash = '#/'; });
    await expect(host(page)).toHaveAttribute('data-source', 'demo');
    await expect(host(page)).not.toHaveAttribute('data-reason', 'busy');
    await expect.poll(() => data(page, 'drawn'), { timeout: 15_000 }).toBe('demo');
  });

  test('pauses while the tab is hidden and resumes when it is back', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    const flip = (hidden: boolean) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await flip(true);
    await expect(host(page)).toHaveAttribute('data-state', 'paused');
    // A frame already under way may still land; after it nothing does.
    await page.waitForTimeout(200);
    const before = await ink(page);
    await page.waitForTimeout(700);
    expect((await ink(page)).hash).toBe(before.hash);
    await flip(false);
    await expect(host(page)).toHaveAttribute('data-state', 'running');
    await expect.poll(async () => (await ink(page)).hash).not.toBe(before.hash);
  });

  test('rests when nothing happens, and wakes at the next touch', async ({ page }) => {
    await page.clock.install();
    await page.goto('./app/');
    await page.clock.runFor(2000);
    await expect(host(page)).toHaveAttribute('data-state', 'running');
    await page.clock.runFor(IDLE_MS + 2000);
    await expect(host(page)).toHaveAttribute('data-idle', 'true');
    await expect(host(page)).toHaveAttribute('data-state', 'paused');
    await page.mouse.move(10, 10);
    await page.mouse.move(40, 60);
    await expect(host(page)).toHaveAttribute('data-idle', 'false');
    await expect(host(page)).toHaveAttribute('data-state', 'running');
  });

  test('shows one still under reduced motion, from the start or when asked later', async ({
    page,
  }) => {
    await page.goto('./app/');
    await running(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(host(page)).toHaveAttribute('data-mode', 'still');
    await page.goto('about:blank');
    await page.goto('./app/#/slovnik');
    await expect(host(page)).toHaveAttribute('data-mode', 'still');
    await expect(host(page)).toHaveAttribute('data-reason', 'reduced-motion');
    await expect.poll(async () => (await ink(page)).n).toBeGreaterThan(50);
    const still = await ink(page);
    await page.waitForTimeout(700);
    expect((await ink(page)).hash).toBe(still.hash);
    expect(await data(page, 'state')).toBe('paused');
    // A theme change draws the still again, in the other colours.
    await page.getByTestId('theme-toggle').click();
    await expect.poll(async () => (await ink(page)).hash).not.toBe(still.hash);
  });

  test('saves data: a CSS still, and the animation is never downloaded', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => scripts.push(r.url()));
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', {
      configurable: true, get: () => ({ saveData: true }),
    }));
    await page.goto('./app/');
    await expect(host(page)).toHaveAttribute('data-mode', 'css');
    await expect(host(page)).toHaveAttribute('data-reason', 'save-data');
    expect(await host(page).evaluate((h) => h.style.backgroundImage)).toContain('radial-gradient');
    await page.waitForTimeout(1000);
    expect(scripts.filter((u) => /\/sketch-[^/]*\.js/.test(u))).toEqual([]);
    expect(await page.locator('[data-testid="ambient-canvas"]').count()).toBe(0);
  });

  test('a weak device gets the lite tier, and a slow one steps down by measurement', async ({
    page,
  }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', {
      configurable: true, get: () => 2,
    }));
    await page.goto('./app/');
    await expect(host(page)).toHaveAttribute('data-tier', 'lite');
    await expect(host(page)).toHaveAttribute('data-reason', 'low-end');
    await expect.poll(async () => (await ink(page)).w).toBe(Math.max(16,
      Math.round(await page.evaluate(() => innerWidth) * TIERS.lite.scale)));
    // Every frame now seems to cost more than the budget: lite steps down to the still.
    await page.evaluate((ms) => {
      const real = performance.now.bind(performance);
      let skew = 0;
      performance.now = () => real() + (skew += ms);
    }, FRAME_BUDGET_MS + 2);
    await expect(host(page)).toHaveAttribute('data-mode', 'still', { timeout: 20_000 });
    await expect(host(page)).toHaveAttribute('data-reason', 'slow');
  });

  test('the full tier steps down to lite when its frames are too slow', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    await page.evaluate((ms) => {
      const real = performance.now.bind(performance);
      let skew = 0;
      performance.now = () => real() + (skew += ms);
    }, FRAME_BUDGET_MS + 2);
    await expect(host(page)).toHaveAttribute('data-tier', 'lite', { timeout: 20_000 });
    await expect(host(page)).toHaveAttribute('data-reason', 'slow');
  });

  test('a failing sketch takes itself away and the app carries on', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    await page.evaluate(() => {
      CanvasRenderingContext2D.prototype.lineTo = () => {
        throw new Error('broken canvas');
      };
    });
    await expect(host(page)).toHaveAttribute('data-mode', 'off');
    await expect(host(page)).toHaveAttribute('data-reason', 'error');
    await expect(host(page)).toBeHidden();
    await page.evaluate(() => { location.hash = '#/nastaveni'; });
    await expect(page.getByTestId('ambient-status')).toContainText('Kreslení selhalo');
  });

  test('follows a resized window', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    await page.setViewportSize({ width: 800, height: 600 });
    await expect.poll(async () => (await ink(page)).w).toBe(Math.round(800 * TIERS.full.scale));
  });

  test('the settings switch and intensity apply at once and persist', async ({ page }) => {
    await page.goto('./app/#/nastaveni');
    await running(page);
    const box = page.getByTestId('f-ambient');
    await expect(box).toBeChecked();
    await expect(page.getByTestId('ambient-status')).toHaveAttribute('data-mode', 'live');
    await expect(page.getByTestId('ambient-kind')).toHaveCount(Object.keys(LOOKS).length);
    await box.uncheck();
    await expect(page.locator('html')).toHaveAttribute('data-ambient', 'off');
    await expect(host(page)).toBeHidden();
    await expect(page.getByTestId('ambient-status')).toContainText('Vypnuto');
    await page.getByTestId('f-ambientIntensity').fill('50');
    await expect(page.getByTestId('ambient-intensity-value')).toHaveText('50 %');
    await page.reload();
    await expect(page.getByTestId('f-ambient')).not.toBeChecked();
    await expect(host(page)).toBeHidden();
    await expect(page.locator('[data-testid="ambient-canvas"]')).toHaveCount(0);
    await page.getByTestId('f-ambient').check();
    await expect(host(page)).toHaveAttribute('data-intensity', '0.5');
    await running(page);
    await page.reload();
    await expect(page.getByTestId('f-ambientIntensity')).toHaveValue('50');
    await expect(page.getByTestId('f-ambient')).toBeChecked();
    // The landing keeps the same choice: it is one site.
    await page.getByTestId('f-ambient').uncheck();
    await page.goto('./');
    await expect(host(page)).toHaveAttribute('data-mode', 'off');
  });

  test('every text over the layer keeps AA contrast, and axe agrees, in both themes', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    for (const theme of ['dark', 'light']) {
      for (const url of ['./', './app/', './app/#/slovnik?group=fault', './app/#/nastaveni',
        './projekt/']) {
        await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
        await page.goto(url);
        await running(page);
        for (let k = 0; k < 3; k++) {
          const r = await worstContrast(page);
          info.annotations.push({ type: 'contrast', description: `${theme} ${url}: worst `
            + `${r.worst.toFixed(2)} (${r.where}) over ${r.colours} colours, ${r.texts} texts` });
          expect(r.worst, `${theme} ${url} ${r.where}`).toBeGreaterThanOrEqual(AA);
          await page.waitForTimeout(400);
        }
        const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
        expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))),
          `${theme} ${url}`).toEqual([]);
      }
    }
  });

  test('the contrast check refuses a layer that is too strong', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./app/');
    await expect.poll(async () => (await ink(page)).n).toBeGreaterThan(50);
    expect((await worstContrast(page)).worst).toBeGreaterThanOrEqual(AA);
    await page.evaluate(() => {
      const h = document.getElementById('ambient')!;
      const c = h.querySelector('canvas')!;
      const ctx = c.getContext('2d')!;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#d9f63f';
      ctx.fillRect(0, 0, c.width, c.height);
      h.style.opacity = '1';
    });
    expect((await worstContrast(page)).worst).toBeLessThan(AA);
  });

  test('measures its own cost: frame time and main-thread share, on and off', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const share = async () => {
      const m = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics
        .map((x) => [x.name, x.value]));
      const a = await m();
      const t0 = Date.now();
      await page.waitForTimeout(3000);
      const z = await m();
      return (z.TaskDuration - a.TaskDuration) / ((Date.now() - t0) / 1000);
    };
    await page.goto('./app/');
    await running(page);
    const on = await share();
    const ms = Number(await data(page, 'frameMs'));
    await page.evaluate(() => localStorage.setItem('boxer.ambient', 'off'));
    await page.reload();
    await expect(host(page)).toBeHidden();
    const off = await share();
    info.annotations.push({ type: 'cost', description: `frame ${ms.toFixed(2)} ms, main thread `
      + `${(on * 100).toFixed(1)} % on, ${(off * 100).toFixed(1)} % off` });
    expect(ms).toBeGreaterThan(0);
    // Generous for an unminified coverage build on a shared runner; production is measured too.
    expect(on - off).toBeLessThan(0.5);
  });
});
