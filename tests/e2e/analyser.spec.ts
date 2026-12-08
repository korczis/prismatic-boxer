import type { Page } from '@playwright/test';
import { TUNING } from '../../src/analysis/coach';
import { EXERCISES } from '../../src/vision/types';
import { expectUsable, onItsDevice, WIDTHS } from './a11y';
import { expect, test } from './fixtures';

// The analyser laboratory (I041): each exercise replayed through its real analyser and overlay,
// every threshold a slider that recounts the run, the tuning and the moment kept in the address.

const APP = 'app/';
const root = (page: Page) => page.locator('#app');

async function open(page: Page, q: string) {
  await page.goto(`${APP}#/analyzator${q}`);
  await expect(page.getByTestId('analyser-canvas')).toBeVisible();
  await expect(root(page)).toHaveAttribute('data-chart', 'ready');
}

const count = async (page: Page) => Number(await root(page).getAttribute('data-count'));

for (const ex of EXERCISES) {
  test(`${ex}: the laboratory replays the exercise, counts it and draws its overlay`, async ({
    page,
  }) => {
    await open(page, `?ex=${ex}`);
    await expect(page.getByTestId(`analyser-tab-${ex}`)).toHaveAttribute('aria-current', 'page');
    expect(await count(page)).toBeGreaterThan(0);
    expect(await count(page)).toBe(Number(await root(page).getAttribute('data-base')));
    // The knobs are the analyser's own constants (src/analysis/coach.ts TUNING), at rest.
    const names = await page.locator('[data-knob]').evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).dataset.knob as keyof typeof TUNING));
    expect(names.length).toBeGreaterThan(1);
    for (const name of names) {
      await expect(page.getByTestId(`analyser-knob-${name}`)).toHaveValue(String(TUNING[name]));
      await expect(page.getByTestId(`analyser-source-${name}`))
        .toHaveAttribute('href', /github\.com\/.+#L\d+$/);
    }
    // Something was drawn: the canvas is not one flat colour.
    const inked = await page.getByTestId('analyser-canvas').evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    expect(inked).toBeGreaterThan(1000);
    await expect(page.getByTestId('analyser-guide')).toHaveAttribute('href', `#/navody?ex=${ex}`);
  });
}

test('a threshold recounts the run, lives in the address, and the reset brings it back', async ({
  page,
}) => {
  await open(page, '?ex=squats');
  const base = await count(page);
  await page.getByTestId('analyser-knob-SQUAT_DOWN').fill('70');
  await expect(page.getByTestId('analyser-knob-value-SQUAT_DOWN')).toHaveText('70°');
  await expect(page.getByTestId('analyser-count')).toHaveText('0');
  await expect(page.getByTestId('analyser-base-count')).toHaveText(String(base));
  await expect(page.getByTestId('analyser-fault-shallowSquat')).toContainText('7');
  expect(page.url()).toContain('SQUAT_DOWN=70');
  // An order the analyser needs, broken: the page says so.
  await expect(page.getByTestId('analyser-order')).toBeHidden();
  await page.getByTestId('analyser-knob-SQUAT_DOWN').fill('140');
  await expect(page.getByTestId('analyser-order')).toBeVisible();
  await expect(page.getByTestId('analyser-order')).toContainText('SQUAT_DOWN < SQUAT_SHALLOW');
  await page.getByTestId('analyser-reset').click();
  await expect(page.getByTestId('analyser-count')).toHaveText(String(base));
  await expect(page.getByTestId('analyser-knob-SQUAT_DOWN')).toHaveValue(String(TUNING.SQUAT_DOWN));
  await expect(page.getByTestId('analyser-order')).toBeHidden();
  expect(page.url()).not.toContain('SQUAT_DOWN');
});

test('a drag recounts at every step and writes the address once, even when Safari refuses', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { writes: number; refuse: boolean };
    w.writes = 0;
    const replace = history.replaceState.bind(history);
    history.replaceState = (...args) => {
      w.writes++;
      if (w.refuse) throw new DOMException('too many calls', 'SecurityError');
      replace(...args);
    };
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, '?ex=squats');
  const drag = (refuse: boolean, to: number) => page.getByTestId('analyser-knob-SQUAT_DOWN')
    .evaluate((el: HTMLInputElement, [no, end]) => {
      const w = window as unknown as { writes: number; refuse: boolean };
      w.writes = 0;
      w.refuse = Boolean(no);
      for (let i = 0; i <= 20; i++) {
        el.value = String(i < 20 ? 60 + 5 * (i % 17) : end);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return w.writes;
    }, [Number(refuse), to]);
  expect(await drag(false, 95)).toBe(1);
  expect(page.url()).toContain('SQUAT_DOWN=95');
  expect(await drag(true, 70)).toBe(1);
  await expect(page.getByTestId('analyser-knob-value-SQUAT_DOWN')).toHaveText('70°');
  await expect(page.getByTestId('analyser-count')).toHaveText('0');
  expect(errors).toEqual([]);
});

test('the chart follows a theme switch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '?ex=squats');
  const picture = () => page.getByTestId('analyser-chart').locator('canvas').first()
    .evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const toggle = page.getByTestId('theme-toggle');
  const dark = await picture();
  await toggle.click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect.poll(picture).not.toBe(dark);
  const light = await picture();
  // The same picture a page opened in this theme draws.
  await page.reload();
  await expect(root(page)).toHaveAttribute('data-chart', 'ready');
  await expect.poll(picture).toBe(light);
});

test('a tuned run is a link: the address opens it as it was shared', async ({ page }) => {
  await open(page, '?ex=pushups&PUSHUP_DOWN=120&t=5000');
  await expect(page.getByTestId('analyser-knob-PUSHUP_DOWN')).toHaveValue('120');
  await expect(page.getByTestId('analyser-count')).toHaveText('10');
  await expect(page.getByTestId('analyser-base')).toContainText('(+3)');
  await expect(root(page)).toHaveAttribute('data-t', '5000');
  await expect(page.getByTestId('analyser-clock')).toHaveText('5,0 s');
  // Setting a knob back to its default takes it out of the address.
  await page.getByTestId('analyser-knob-PUSHUP_DOWN').fill(String(TUNING.PUSHUP_DOWN));
  await expect(page.getByTestId('analyser-count')).toHaveText('7');
  expect(page.url()).not.toContain('PUSHUP_DOWN');
});

test('a tuning that never sees the arms locked out counts nothing, and says so', async ({
  page,
}) => {
  await open(page, '?ex=pushups&PUSHUP_UP=175');
  await expect(page.getByTestId('analyser-count')).toHaveText('0');
  await expect(page.getByTestId('analyser-events')).toHaveText('Nic nenapočítáno.');
});

test('leaving an exercise leaves nothing of it behind', async ({ page }) => {
  await open(page, '?ex=squats');
  await page.getByTestId('analyser-tab-pushups').click();
  await expect(page.getByTestId('analyser-knob-PUSHUP_DOWN')).toBeVisible();
  await expect(root(page)).toHaveAttribute('data-chart', 'ready');
  // Count how often one slider step rewrites the result: a listener left by the squats would too.
  await page.getByTestId('analyser-result').evaluate((el) => {
    const w = window as unknown as { writes: number };
    w.writes = 0;
    new MutationObserver((ms) => { w.writes += ms.length; }).observe(el, { childList: true });
  });
  await page.getByTestId('analyser-knob-PUSHUP_DOWN').fill('120');
  await expect(page.getByTestId('analyser-count')).toHaveText('10');
  expect(await page.evaluate(() => (window as unknown as { writes: number }).writes)).toBe(1);
  await page.goto(`${APP}#/slovnik`);
  await expect(page.getByTestId('glossary-search')).toBeVisible();
  await expect(root(page)).not.toHaveAttribute('data-count');
});

test('the events, the time slider and the chart move the moment shown', async ({ page }) => {
  await open(page, '?ex=squats');
  const first = page.getByTestId('analyser-event').first();
  const at = Number(await first.getAttribute('data-seek'));
  await first.click();
  await expect(root(page)).toHaveAttribute('data-t', String(Math.round(at)));
  expect(page.url()).toContain(`t=${Math.round(at)}`);
  await expect(page.getByTestId('analyser-status')).toContainText('1');
  await page.getByTestId('analyser-time').fill('12000');
  await expect(root(page)).toHaveAttribute('data-t', '12000');
  const chart = page.getByTestId('analyser-chart');
  const box = (await chart.boundingBox())!;
  await chart.click({ position: { x: box.width * 0.2, y: box.height / 2 } });
  await expect.poll(async () => Number(await root(page).getAttribute('data-t')))
    .toBeLessThan(12000);
});

test('the chart maximises to the viewport, by a link too, and Escape restores it', async ({
  page,
}) => {
  await open(page, '?ex=squats');
  const frame = page.locator('[data-frame="analyser-signal"]');
  const button = page.getByTestId('max-analyser-signal');
  const before = (await page.getByTestId('analyser-chart').boundingBox())!.height;
  await button.click();
  await expect(frame).toHaveClass(/viz-max/);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect((await page.getByTestId('analyser-chart').boundingBox())!.height).toBeGreaterThan(before);
  expect(page.url()).toContain('max=1');
  await page.keyboard.press('Escape');
  await expect(frame).not.toHaveClass(/viz-max/);
  await expect(button).toBeFocused();
  expect(page.url()).not.toContain('max=');
  // Escape with nothing maximised changes nothing; the link opens it maximised.
  await page.keyboard.press('Escape');
  await page.goto('about:blank');
  await open(page, '?ex=squats&max=1');
  await expect(frame).toHaveClass(/viz-max/);
});

test('the run plays, at the speed chosen, and pausing keeps the moment', async ({ page }) => {
  await page.clock.install();
  await open(page, '?ex=armCircles');
  await page.getByTestId('analyser-rate').selectOption('2');
  await page.getByTestId('analyser-play').click();
  await expect(page.getByTestId('analyser-play')).toHaveAttribute('aria-pressed', 'true');
  await page.clock.runFor(1500);
  await expect.poll(async () => Number(await root(page).getAttribute('data-t')))
    .toBeGreaterThan(1000);
  await page.getByTestId('analyser-play').click();
  await expect(page.getByTestId('analyser-play')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('analyser-play-label')).toHaveText('Přehrát');
  expect(page.url()).toMatch(/t=\d+/);
});

test('the tabs and the drawer lead to every exercise; an unknown one opens the first', async ({
  page, isMobile,
}) => {
  await open(page, '?ex=nothing');
  await expect(page.getByTestId(`analyser-tab-${EXERCISES[0]}`))
    .toHaveAttribute('aria-current', 'page');
  await page.getByTestId('analyser-tab-shadowbox').click();
  await expect(page.getByTestId('analyser-knob-EXTENDED')).toBeVisible();
  await expect(page.getByTestId('analyser-term-guardDown')).toHaveAttribute('href',
    '#/slovnik?term=guardDown');
  await page.goto(`${APP}#/`);
  if (isMobile) await page.getByTestId('menu').click();
  await page.getByTestId('side-analyzator').click();
  await expect(page).toHaveURL(/#\/analyzator$/);
});

for (const w of WIDTHS) {
  test(`the laboratory is usable at ${w.name}`, async ({ page, isMobile }) => {
    onItsDevice(isMobile, w.width);
    await page.setViewportSize({ width: w.width, height: w.height });
    await open(page, '?ex=pushups&PUSHUP_DOWN=140');
    await expect(page.getByTestId('analyser-order')).toBeVisible();
    await expectUsable(page);
  });
}
