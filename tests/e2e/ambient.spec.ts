import type { Page } from '@playwright/test';
import { FRAME_BUDGET_MS, IDLE_MS, TIERS } from '../../src/ambient/policy';
import { LOOKS } from '../../src/ambient/kinds';
import { AA } from '../../src/ambient/palette';
import { LOCAL_FLAG } from '../../src/pwa/register';
import { ROUTES } from '../../src/ui/routes';
import { onItsDevice, withoutLayer } from './a11y';
import { axeOn } from './axe';
import { expect, test } from './fixtures';
import { THEMES } from './mobile-first';

// The living background (src/ambient) in a real Chromium: it renders behind every page, follows
// the page's kind, is off where a pose is recognised, pauses when hidden, honours reduced
// motion, save-data and a weak device, keeps the person's choice, never costs a text its
// contrast, and measures itself.

const host = (page: Page) => page.getByTestId('ambient');
const data = (page: Page, key: string) => host(page).evaluate((h, k) => h.dataset[k] ?? '', key);
const frames = (page: Page) => data(page, 'frames').then(Number);

/** How many of the background canvas' pixels differ from the page's surface, and a hash of all. */
const ink = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('[data-testid="ambient-canvas"]');
  if (!c) return { n: 0, hash: 0, w: 0 };
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    .getContext('2d')!;
  probe.fillStyle = getComputedStyle(document.body).backgroundColor;
  probe.fillRect(0, 0, 1, 1);
  const bare = probe.getImageData(0, 0, 1, 1).data;
  let n = 0;
  let hash = 0;
  for (let i = 0; i < d.length; i += 4) {
    if ([0, 1, 2].some((k) => Math.abs(d[i + k] - bare[k]) > 2)) n++;
    hash = (hash * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) % 1_000_000_007;
  }
  return { n, hash, w: c.width };
});

/** The layer has drawn something, moving or still. */
const inked = (page: Page) => expect.poll(async () => (await ink(page)).n, { timeout: 15_000 })
  .toBeGreaterThan(50);

/** From now on every reading of the clock seems `ms` later: each frame looks that slow. */
const slowDown = (page: Page) => page.evaluate((ms) => {
  const real = performance.now.bind(performance);
  let skew = 0;
  performance.now = () => real() + (skew += ms);
}, FRAME_BUDGET_MS + 2);

const flip = (page: Page, hidden: boolean) => page.evaluate((h) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

/** How many p5 loops run: p5 asks for every frame with its own bound _draw. */
const loops = (page: Page) => page.evaluate(async () => {
  const real = window.requestAnimationFrame.bind(window);
  let asked = 0;
  window.requestAnimationFrame = (f) => {
    if (f.name === 'bound _draw') asked += 1;
    return real(f);
  };
  for (let k = 0; k < 30; k++) await new Promise((done) => { real(done); });
  window.requestAnimationFrame = real;
  return asked / 30;
});

const running = async (page: Page) => {
  await expect(host(page)).toHaveAttribute('data-state', 'running');
  await expect.poll(() => frames(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(15);
};

/** Brings the page's first 3D skeleton on screen: the layer is one still, without the blur. */
const beside3d = async (page: Page) => {
  // A panel's skeleton is fetched only near the screen; until then its slot holds a 2D figure.
  await page.locator('[data-bind="figure"], [data-testid="skeleton"]').first()
    .scrollIntoViewIfNeeded();
  await expect(page.getByTestId('skeleton').first()).toBeInViewport({ timeout: 20_000 });
  await expect(host(page)).toHaveAttribute('data-mode', 'still');
  await expect(host(page)).toHaveAttribute('data-reason', 'busy');
  await expect(host(page)).toHaveAttribute('data-state', 'paused');
  await inked(page);
  expect(await filter(page)).toBe('none');
};

const filter = (page: Page) => page.getByTestId('ambient-canvas')
  .evaluate((c) => getComputedStyle(c).filter);

/** No skeleton is on screen: it runs, with its tier's blur (a slow runner may have left full). */
const movesAgain = async (page: Page) => {
  await expect(host(page)).toHaveAttribute('data-mode', 'live');
  await running(page);
  expect(await filter(page)).toContain(await data(page, 'tier') === 'full' ? 'blur' : 'none');
};

/**
 * The worst contrast of any text that sits over the background, against what the layer shows
 * under it now: every pixel of the canvas at the layer's opacity over the page's surface, then
 * every background between the body and the text, each at its own alpha times the opacity of
 * the elements around it. A text's alpha counts the same way. A background picture is looked
 * through, not trusted to cover the layer. Disabled controls are exempt, as in WCAG.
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
  const over = (t: number[], b: number[], a: number) =>
    [0, 1, 2].map((i) => b[i] + (t[i] - b[i]) * a);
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
    if (!el.checkVisibility() || el.closest('#ambient, svg, [aria-hidden="true"], :disabled, '
      + '[aria-disabled="true"]')) continue;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const chain: HTMLElement[] = [];
    for (let e = el; e !== document.body; e = e.parentElement!) chain.unshift(e);
    const layers: number[][] = [];
    let shown = 1;
    let hidden = false;
    for (const e of chain) {
      const s = getComputedStyle(e);
      shown *= Number(s.opacity);
      const bg = rgba(s.backgroundColor);
      // An opaque background between the text and the body hides the layer.
      if (bg[3] * shown === 1) hidden = true;
      else if (bg[3] > 0) layers.push([bg[0], bg[1], bg[2], bg[3] * shown]);
    }
    const c4 = rgba(getComputedStyle(el).color);
    const fg = [c4[0], c4[1], c4[2], c4[3] * shown];
    if (hidden || fg[3] === 0) continue;
    texts += 1;
    combos.set(JSON.stringify([fg, layers]), { fg, layers,
      where: `${el.tagName.toLowerCase()} "${el.textContent!.trim().slice(0, 30)}"` });
  }
  let worst = 21;
  let where = '';
  for (const { fg, layers, where: w } of combos.values()) {
    for (const u of under.values()) {
      const bg = layers.reduce((b, l) => over(l, b, l[3]), u);
      const [x, y] = [lum(over(fg, bg, fg[3])), lum(bg)];
      const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
      if (ratio < worst) {
        worst = ratio;
        where = w;
      }
    }
  }
  const lums = [...under.values()].map(lum);
  return { worst, where, texts, colours: under.size, surface,
    darkest: Math.min(...lums), lightest: Math.max(...lums) };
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

  // A pose is recognised there, from the camera (framing.spec.ts) or the demo.
  for (const hash of ['#/trenink?mode=auto&src=demo&demo=shadowbox&go=1',
    '#/ar?src=demo&rounds=2&go=1']) {
    test(`is wholly off at ${hash}: no canvas, no loop, no blur`, async ({ page }) => {
      const asked: string[] = [];
      page.on('request', (r) => {
        if (/\/sketch-[^/]*\.js/.test(r.url())) asked.push(r.url());
      });
      const gone = async () => {
        await expect(host(page)).toHaveAttribute('data-reason', 'pose');
        await expect(host(page)).toBeHidden();
        await expect(host(page).locator('canvas')).toHaveCount(0);
        expect(await loops(page)).toBe(0);
        expect(await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => {
          const s = getComputedStyle(e);
          return `${s.filter} ${s.backdropFilter}`.includes('blur');
        }).map((e) => e.outerHTML.slice(0, 120)))).toEqual([]);
      };
      // Opened directly, it never asks for the sketch.
      await page.goto(`./app/${hash}`);
      await gone();
      // Past LOAD_WITHIN_MS (src/ambient/index.ts).
      await page.waitForTimeout(2500);
      expect(asked).toEqual([]);
      await page.evaluate(() => { location.hash = '#/'; });
      await running(page);
      // From a moving page the canvas and its loop are taken away; elsewhere they come back.
      await page.evaluate((h) => { location.hash = h; }, hash);
      await gone();
      await page.evaluate(() => { location.hash = '#/nastaveni'; });
      await running(page);
      await expect(page.getByTestId('ambient-canvas')).toHaveCount(1);
    });
  }

  test('a sketch taken away while it starts does not come back by itself', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    // Each round builds a sketch and leaves for the training at another moment of its start.
    for (const ms of [0, 5, 20, 60]) {
      await page.evaluate(async (wait) => {
        location.hash = '#/';
        await new Promise((done) => { requestIdleCallback(() => setTimeout(done, wait)); });
        location.hash = '#/trenink';
      }, ms);
      await expect(host(page)).toHaveAttribute('data-reason', 'pose');
      await page.waitForTimeout(300);
      await expect(host(page).locator('canvas')).toHaveCount(0);
      expect(await loops(page)).toBe(0);
    }
  });

  // A 3D skeleton is drawn there, as the page or as a card on it. No list in the product names
  // these pages: the skeletons' own loop says when one is on screen (src/viz3d/running.ts).
  for (const [hash, kind] of [['#/galerie', 'technique'], ['#/laborator', 'technique'],
    ['#/navody?t=jab', 'exercise'], ['#/navody?ex=squats', 'exercise'],
    ['#/slovnik?term=jab', 'technique'], ['#/k/technique/jab', 'technique']]) {
    test(`stands still beside the skeleton of ${hash}, without the blur`, async ({ page }) => {
      await page.goto(`./app/${hash}`);
      await expect(host(page)).toHaveAttribute('data-kind', kind);
      await beside3d(page);
      const still = await ink(page);
      await page.waitForTimeout(500);
      expect(await ink(page)).toEqual(still);
      await page.evaluate(() => { location.hash = '#/navody'; });
      await movesAgain(page);
      // Coming back from a moving page, pulses and all, draws the same still and not a failure.
      await page.evaluate((h) => { location.hash = h; }, hash);
      await expect(host(page)).toHaveAttribute('data-kind', kind);
      await beside3d(page);
      await expect(host(page)).toHaveAttribute('data-frames', '1');
      await expect.poll(() => ink(page)).toEqual(still);
    });
  }

  test('on the landing page it stands while a live card is on screen, and only then', async ({
    page,
  }) => {
    await page.goto('./');
    await running(page);
    for (let k = 0; k < 2; k++) {
      await page.locator('#cviky [data-stage]').first().scrollIntoViewIfNeeded();
      await beside3d(page);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await expect(page.locator('#cviky boxer-skeleton')).toHaveCount(0);
      await movesAgain(page);
    }
  });

  test('asks for the sketch only after the page\'s own first render', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => {
      if (/\/sketch-[^/]*\.js/.test(r.url())) asked.push(r.url());
    });
    // The browser is never idle until the test says so.
    await page.addInitScript(() => {
      const idle = window.requestIdleCallback.bind(window);
      const held: IdleRequestCallback[] = [];
      window.requestIdleCallback = (cb) => held.push(cb);
      Object.assign(window, { goIdle: () => held.splice(0).forEach((cb) => idle(cb)) });
    });
    for (const [url, content] of [['./app/', '#app h1'], ['./', 'main h1']]) {
      asked.length = 0;
      await page.goto(url);
      await expect(page.locator(content).first()).toBeVisible();
      await expect(host(page)).toHaveAttribute('data-mode', 'live');
      await page.waitForTimeout(500);
      expect(asked, url).toEqual([]);
      await expect(page.getByTestId('ambient-canvas')).toHaveCount(0);
      await page.evaluate(() => (window as unknown as { goIdle(): void }).goIdle());
      await running(page);
      expect(asked.length, url).toBeGreaterThan(0);
    }
  });

  test('pauses while the tab is hidden and resumes when it is back', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    await flip(page, true);
    await expect(host(page)).toHaveAttribute('data-state', 'paused');
    // A frame already under way may still land; after it nothing does.
    await page.waitForTimeout(200);
    const before = await ink(page);
    await page.waitForTimeout(700);
    expect((await ink(page)).hash).toBe(before.hash);
    await flip(page, false);
    await expect(host(page)).toHaveAttribute('data-state', 'running');
    await expect.poll(async () => (await ink(page)).hash).not.toBe(before.hash);
  });

  test('ten tab switches leave one animation loop, not eleven', async ({ page }) => {
    await page.goto('./app/#/nastaveni');
    await running(page);
    for (let k = 0; k < 10; k++) {
      await flip(page, true);
      await flip(page, false);
    }
    const perFrame = await loops(page);
    expect(perFrame).toBeGreaterThan(0.5);
    expect(perFrame).toBeLessThan(1.5);
  });

  test('leaves a finger free to scroll over the page\'s own canvas', async ({ page }) => {
    await page.goto('./app/#/analyzator');
    await inked(page);
    const touch = (sel: string) => page.locator(sel).first()
      .evaluate((c) => getComputedStyle(c).touchAction);
    // p5 has put its touch-action on the document's canvases: only its own keeps it.
    expect(await touch('#ambient canvas')).toBe('none');
    expect(await touch('[data-testid="analyser-canvas"]')).toBe('auto');
  });

  test('rests when nothing happens, and wakes at the next touch', async ({ page }) => {
    await page.clock.install();
    await page.goto('./app/');
    await page.clock.runFor(2000);
    await expect(host(page)).toHaveAttribute('data-state', 'running');
    await expect(page.getByTestId('ambient-canvas')).toBeAttached();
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
    await expect(host(page)).toHaveAttribute('data-frames', '1');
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
    // And a browser without requestIdleCallback (Safari): a timer loads the sketch.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, get: () => 2 });
      Reflect.deleteProperty(window, 'requestIdleCallback');
    });
    await page.goto('./app/');
    await expect(host(page)).toHaveAttribute('data-tier', 'lite');
    await expect(host(page)).toHaveAttribute('data-reason', 'low-end');
    await expect.poll(async () => (await ink(page)).w).toBe(Math.max(16,
      Math.round(await page.evaluate(() => innerWidth) * TIERS.lite.scale)));
    // Every frame now seems to cost more than the budget: lite steps down to the still.
    await slowDown(page);
    await expect(host(page)).toHaveAttribute('data-mode', 'still', { timeout: 20_000 });
    await expect(host(page)).toHaveAttribute('data-reason', 'slow');
    await expect(host(page)).toHaveAttribute('data-frames', '1');
  });

  test('steps down when its frames are too slow, says so, and remembers it', async ({ page }) => {
    await page.goto('./app/#/nastaveni');
    await running(page);
    await slowDown(page);
    // Full to lite to the still; the open settings follow without being touched.
    await expect(page.getByTestId('ambient-status')).toContainText('příliš drahé', {
      timeout: 20_000 });
    await expect(host(page)).toHaveAttribute('data-mode', 'still', { timeout: 20_000 });
    // Neither another page nor a 3D view's own replanning brings the cost back.
    for (const path of ['#/galerie', '#/nastaveni']) {
      await page.evaluate((p) => { location.hash = p; }, path);
      await expect(page.locator('html')).toHaveAttribute('data-route', path.slice(1));
      await expect(host(page)).toHaveAttribute('data-mode', 'still');
      await expect(host(page)).toHaveAttribute('data-reason', path === '#/galerie' ? 'busy'
        : 'slow', { timeout: 20_000 });
    }
    // The person's switch does.
    await page.getByTestId('f-ambient').uncheck();
    await page.getByTestId('f-ambient').check();
    await expect(host(page)).toHaveAttribute('data-mode', 'live');
    await expect(host(page)).toHaveAttribute('data-reason', 'ok');
  });

  test('a failing sketch takes itself away and the app carries on', async ({ page }) => {
    await page.goto('./app/');
    await running(page);
    await page.evaluate(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const real = proto.lineTo;
      proto.lineTo = () => {
        proto.lineTo = real;
        throw new Error('broken canvas');
      };
    });
    await expect(host(page)).toHaveAttribute('data-mode', 'off');
    await expect(host(page)).toHaveAttribute('data-reason', 'error');
    await expect(host(page)).toBeHidden();
    await page.evaluate(() => { location.hash = '#/nastaveni'; });
    await expect(page.getByTestId('ambient-status')).toContainText('Kreslení selhalo');
    // Moving to another page does not retry it; the person's switch builds a new one.
    await expect(host(page)).toHaveAttribute('data-mode', 'off');
    await page.getByTestId('f-ambient').uncheck();
    await page.getByTestId('f-ambient').check();
    await running(page);
    await expect(page.getByTestId('ambient-canvas')).toHaveCount(1);
  });

  test('a sketch that cannot set itself up is reported as failed', async ({ page }) => {
    await page.addInitScript(() => {
      CanvasRenderingContext2D.prototype.drawImage = () => {
        throw new Error('broken canvas');
      };
    });
    await page.goto('./app/#/nastaveni');
    await expect(page.getByTestId('ambient-status')).toContainText('Kreslení selhalo');
    await expect(host(page)).toBeHidden();
  });

  test('a sketch that never arrives leaves the gradient, and never reloads the page', async ({
    page,
  }) => {
    // Every request for it fails until the route is lifted.
    const sketch = /\/sketch-[^/]*\.js/;
    await page.route(sketch, (r) => r.abort());
    await page.goto('./app/#/nastaveni');
    await page.evaluate(() => Object.assign(window, { sameDocument: true }));
    await expect(host(page)).toHaveAttribute('data-reason', 'missing');
    await expect(host(page)).toHaveAttribute('data-mode', 'css');
    expect(await host(page).evaluate((h) => h.style.backgroundImage)).toContain('radial-gradient');
    await expect(page.getByTestId('ambient-status')).toContainText('nestáhla');
    await expect(page.getByTestId('ambient-canvas')).toHaveCount(0);
    // The app's own rule for a lost chunk (a reload) did not run for decoration.
    expect(await page.evaluate(() => [sessionStorage.getItem('boxer.reloaded'),
      'sameDocument' in window])).toEqual([null, true]);
  });

  test('a view lost while the sketch still loads reloads the app once, as without decoration',
    async ({ page }) => {
      // The order of a slow runner (update.spec, run 48413617004): the sketch is asked for and
      // held in flight, and only then does the history view's code turn out to be gone.
      let release!: () => void;
      const released = new Promise<void>((r) => { release = r; });
      let asked!: () => void;
      const sketchAsked = new Promise<void>((r) => { asked = r; });
      await page.route(/\/sketch-[^/]*\.js/, async (r) => {
        asked();
        await released;
        await r.continue().catch(() => {});
      });
      await page.route(/\/assets\/history[^/]*\.js/, async (r) => {
        await sketchAsked;
        await r.fulfill({ status: 404, body: 'gone' });
      });
      let loads = 0;
      page.on('load', () => loads++);
      await page.goto('./app/#/historie');
      await expect.poll(() => loads).toBe(2);
      await expect(page.getByTestId('view-lost')).toBeVisible();
      expect(await page.evaluate(() => sessionStorage.getItem('boxer.reloaded'))).not.toBeNull();
      release();
    });

  test.describe('installed', () => {
    test.use({ serviceWorkers: 'allow' });

    test('the first install leaves the sketch out; offline without it shows the gradient', async ({
      page, context,
    }) => {
      test.setTimeout(120_000);
      await context.addInitScript((k) => localStorage.setItem(k, 'on'), LOCAL_FLAG);
      // Switched off, the first visit asks for no sketch: what is stored is the install's.
      await page.goto('./projekt/');
      await page.evaluate(() => localStorage.setItem('boxer.ambient', 'off'));
      await page.goto('./app/');
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
        timeout: 60_000 });
      const stored = () => page.evaluate(async () => {
        const name = (await caches.keys()).find((k) => /^boxer-/.test(k))!;
        return (await (await caches.open(name)).keys()).map((r) => r.url)
          .filter((u) => u.endsWith('.js'));
      });
      const files = await stored();
      expect(files.length).toBeGreaterThan(0);
      expect(files.filter((u) => u.includes('/sketch-'))).toEqual([]);
      await context.setOffline(true);
      await page.evaluate(() => localStorage.removeItem('boxer.ambient'));
      await page.goto('./app/?offline=1');
      await expect(host(page)).toHaveAttribute('data-reason', 'missing');
      await expect(host(page)).toHaveAttribute('data-mode', 'css');
      // Back online it is fetched without a reload, and stored for the next time.
      await context.setOffline(false);
      await running(page);
      await expect.poll(async () => (await stored()).some((u) => u.includes('/sketch-')))
        .toBe(true);
    });
  });

  test('follows a resized window, keeping the picture', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto('./app/');
    await inked(page);
    const before = await ink(page);
    expect(before.w).toBe(Math.round(800 * TIERS.full.scale));
    // A phone's address bar hides: nothing is drawn again.
    await page.setViewportSize({ width: 800, height: 700 });
    await page.waitForTimeout(300);
    expect(await ink(page)).toEqual(before);
    // Turned: the still is drawn at the new size, and back again it is the same picture.
    await page.setViewportSize({ width: 600, height: 800 });
    await expect.poll(async () => (await ink(page)).w).toBe(Math.round(600 * TIERS.full.scale));
    await inked(page);
    await page.setViewportSize({ width: 800, height: 800 });
    await expect.poll(() => ink(page)).toEqual(before);
    // The moving one, paused, is not left blank either.
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await running(page);
    await flip(page, true);
    await page.setViewportSize({ width: 600, height: 800 });
    await expect.poll(async () => (await ink(page)).w).toBe(Math.round(600 * TIERS.full.scale));
    await inked(page);
  });

  test('is not printed', async ({ page }) => {
    await page.goto('./');
    await expect(host(page)).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(host(page)).toBeHidden();
  });

  test('the public pages stop and start it from their navbar, at every width', async ({
    page,
  }) => {
    for (const [url, width] of [['./', 1280], ['./projekt/', 375], ['./', 320]] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(url);
      await running(page);
      // The narrowest phones have it in the menu.
      if (width < 375) await page.getByTestId('nav-menu-toggle').click();
      const nav = page.getByRole('navigation', { name: 'Hlavní navigace' });
      expect((await nav.boundingBox())!.height).toBeLessThan(width < 375 ? 800 : 70);
      await nav.getByRole('button', { name: 'Vypnout živé pozadí' }).click();
      await expect(host(page)).toBeHidden();
      await expect(host(page)).toHaveAttribute('data-state', 'paused');
      await page.reload();
      await expect(host(page)).toHaveAttribute('data-reason', 'user-off');
      if (width < 375) await page.getByTestId('nav-menu-toggle').click();
      await nav.getByRole('button', { name: 'Zapnout živé pozadí' }).click();
      await running(page);
    }
  });

  test('its switch takes no more of the navbar than the links gave up', async ({
    page, isMobile,
  }) => {
    onItsDevice(isMobile, 1160);
    // Widths, not rows: whether a row is full depends on the machine's fonts, this does not.
    for (const width of [1160, 1279]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('./');
      const [now, before] = await page.evaluate(() => {
        const list = document.querySelector('#nav-menu ul')!;
        const tools = document.querySelector('[data-testid="theme-toggle"]')!.parentElement!;
        const need = () => list.getBoundingClientRect().width + tools.getBoundingClientRect().width;
        const withSwitch = need();
        tools.querySelector('[data-ambient-toggle]')!.parentElement!.style.display = 'none';
        list.querySelectorAll('a').forEach((a) => { a.style.paddingInline = '0.75rem'; });
        return [withSwitch, need()];
      });
      expect(now, `${width} px`).toBeLessThanOrEqual(before);
    }
  });

  test('works with the storage blocked: the choice holds for the page', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get: () => { throw new DOMException('blocked', 'SecurityError'); },
    }));
    await page.goto('./projekt/');
    await running(page);
    await page.getByTestId('ambient-toggle').click();
    await expect(host(page)).toBeHidden();
  });

  test('a choice made in another tab applies in this one', async ({ page, context }) => {
    await page.goto('./app/#/nastaveni');
    await running(page);
    const other = await context.newPage();
    await other.goto('./projekt/');
    // Another key is not its business.
    await other.evaluate(() => localStorage.setItem('color-theme', 'dark'));
    await other.getByTestId('ambient-toggle').click();
    await expect(page.getByTestId('f-ambient')).not.toBeChecked();
    await expect(page.getByTestId('ambient-status')).toContainText('Vypnuto');
    await expect(host(page)).toHaveAttribute('data-mode', 'off');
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

  for (const theme of THEMES) {
    test(`every text over the layer keeps AA contrast, and axe agrees, ${theme}`, async ({
      page,
    }, info) => {
      test.setTimeout(240_000);
      await page.addInitScript((t) => localStorage.setItem('color-theme', t), theme);
      // Where a pose is recognised there is no layer.
      for (const url of ['', 'projekt/', 'app/#/slovnik?group=fault', ...ROUTES.map((r) => r.path)
        .filter((p) => p !== '/trenink' && p !== '/ar').map((p) => `app/#${p}`)]) {
        await page.goto('about:blank');
        await page.goto(`./${url}`);
        await inked(page);
        for (let k = 0; k < 2; k++) {
          const r = await worstContrast(page);
          info.annotations.push({ type: 'contrast', description: `${theme} /${url}: worst `
            + `${r.worst.toFixed(2)} (${r.where}) over ${r.colours} colours, ${r.texts} texts` });
          expect(r.worst, `${theme} /${url} ${r.where}`).toBeGreaterThanOrEqual(AA);
          await page.waitForTimeout(400);
        }
        const axe = await withoutLayer(page, async () =>
          (await axeOn(page)).withRules(['color-contrast']).analyze());
        expect(axe.violations.flatMap((v) => v.nodes.map((n) => n.target.join(' '))),
          `${theme} /${url}`).toEqual([]);
      }
    });
  }

  test('the screen shows no colour the contrast check did not count', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./app/');
    await inked(page);
    // Past the layer's and the charts' own transitions.
    await page.waitForTimeout(1500);
    const model = await worstContrast(page);
    // A phone's cards cover nearly all of it: without the content the whole layer is on screen.
    await page.locator('#app').evaluate((e) => { e.style.visibility = 'hidden'; });
    const on = (await page.screenshot()).toString('base64');
    const off = await withoutLayer(page, async () => (await page.screenshot()).toString('base64'));
    const real = await page.evaluate(async ({ shots, surface }) => {
      const [a, b] = await Promise.all(shots.map(async (s) => {
        const img = new Image();
        img.src = `data:image/png;base64,${s}`;
        await img.decode();
        const ctx = Object.assign(document.createElement('canvas'), { width: img.width,
          height: img.height }).getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, img.width, img.height).data;
      }));
      const lin = (v: number) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      let changed = 0;
      let darkest = 1;
      let lightest = 0;
      for (let i = 0; i < a.length; i += 4) {
        // Only the bare surface: the pixels that show the body's own colour without the layer.
        if ([0, 1, 2].some((c) => Math.abs(b[i + c] - surface[c]) > 1)) continue;
        if ([0, 1, 2].some((c) => Math.abs(a[i + c] - b[i + c]) > 1)) changed += 1;
        const l = 0.2126 * lin(a[i]) + 0.7152 * lin(a[i + 1]) + 0.0722 * lin(a[i + 2]);
        darkest = Math.min(darkest, l);
        lightest = Math.max(lightest, l);
      }
      return { changed, darkest, lightest };
    }, { shots: [on, off], surface: model.surface });
    expect(real.changed).toBeGreaterThan(50);
    expect(real.darkest).toBeGreaterThan(model.darkest - 0.005);
    expect(real.lightest).toBeLessThan(model.lightest + 0.005);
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
