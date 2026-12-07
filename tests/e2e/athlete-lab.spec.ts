import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

// Scenario F: the laboratory's Synthetic Athlete panel in a real Chromium, on the production
// build. Its controls change the scenario (its hash, its JSON, the address), the player plays,
// pauses, seeks and resets, the true and the observed skeleton are drawn, the coach's verdict
// follows, and a scenario goes out as a file and comes back in as JSON (an invalid one refused).

const studio = (page: import('@playwright/test').Page) => page.getByTestId('studio');
const hash = async (page: import('@playwright/test').Page) =>
  studio(page).getAttribute('data-hash');
/** How many pixels of a canvas something was drawn on. */
const inked = (page: import('@playwright/test').Page, id: string) =>
  page.getByTestId(id).evaluate((c) => {
    const canvas = c as HTMLCanvasElement;
    const d = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return n;
  });

test('the scenario panel follows its controls and keeps them in the address', async ({ page }) => {
  await page.goto('./?preset=1-2-3&stance=orthodox&reps=3&tempo=1&seed=7&jitter=0&occlude=none'
    + '&dropout=0');
  await studio(page).scrollIntoViewIfNeeded();
  await expect(studio(page)).toHaveAttribute('data-hash', /^[0-9a-f]{8}$/);
  const first = await hash(page);
  await expect.poll(() => inked(page, 'studio-canvas-truth')).toBeGreaterThan(100);
  await expect.poll(() => inked(page, 'studio-canvas-observed')).toBeGreaterThan(100);

  await page.getByTestId('studio-stance-southpaw').click();
  await expect(page.getByTestId('studio-stance-southpaw')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/stance=southpaw/);
  expect(await hash(page)).not.toBe(first);
  await expect(page.getByTestId('studio-json')).toHaveValue(/"stance": "southpaw"/);

  await page.getByTestId('studio-preset').selectOption('pushups');
  await expect(page).toHaveURL(/preset=pushups/);
  await page.getByTestId('studio-reps').fill('5');
  await expect(page).toHaveURL(/reps=5/);
  await page.getByTestId('studio-speed').fill('5');
  await expect(page).toHaveURL(/tempo=2/);
  await page.getByTestId('studio-noise').fill('1.5');
  await expect(page).toHaveURL(/jitter=1\.5/);
  await page.getByTestId('studio-occlude').selectOption('rearWrist');
  await expect(page).toHaveURL(/occlude=rearWrist/);
  await page.getByTestId('studio-dropout').fill('20');
  await expect(page).toHaveURL(/dropout=20/);
  const seed = page.getByTestId('studio-seed');
  await seed.fill('42');
  await seed.press('Enter');
  await seed.blur();
  await expect(page).toHaveURL(/seed=42/);
  await seed.fill('-3');
  await seed.blur();
  await expect(seed).toHaveValue('42');
  await expect(page.getByTestId('studio-json')).toHaveValue(/"dropout": 0\.2/);

  // The same address opens the same experiment.
  const url = page.url();
  const now = await hash(page);
  await page.goto(url);
  await studio(page).scrollIntoViewIfNeeded();
  await expect(studio(page)).toHaveAttribute('data-hash', now!);
  await expect(page.getByTestId('studio-preset')).toHaveValue('pushups');
});

test('the player plays, pauses, seeks, shows truth beside the coach, and resets', async ({
  page,
}) => {
  await page.goto('./?preset=1-2&stance=southpaw&reps=4&tempo=1&seed=1&jitter=0&occlude=none'
    + '&dropout=0');
  await studio(page).scrollIntoViewIfNeeded();
  const play = page.getByTestId('studio-play');
  // On screen and without reduced motion it starts by itself; time moves.
  await expect.poll(async () => Number(await studio(page).getAttribute('data-t')))
    .toBeGreaterThan(200);
  await play.click();
  await expect(play).toHaveAttribute('aria-label', 'Přehrát');
  const paused = await studio(page).getAttribute('data-t');
  await page.waitForTimeout(300);
  expect(await studio(page).getAttribute('data-t')).toBe(paused);

  // A jab of a southpaw is the right hand's; the coach has recognised punches by the end.
  await page.getByTestId('studio-time').fill('1150');
  await expect(studio(page)).toHaveAttribute('data-t', '1150');
  await expect(page.getByTestId('studio-truth')).toHaveText('direkt (přední, pravá)');
  await expect(page.getByTestId('studio-observed')).toHaveText('všechny klouby vidět');
  await page.getByTestId('studio-time').fill('5900');
  await expect(page.getByTestId('studio-truth')).toHaveText('klid');
  await expect(page.getByTestId('studio-recognised')).toContainText('direkt');
  await expect(page.getByTestId('studio-score')).toContainText(/shoda [1-9]\d*\/8/);

  await play.click();
  await expect(play).toHaveAttribute('aria-label', 'Pozastavit');
  await page.getByTestId('studio-reset').click();
  await expect(page).toHaveURL(/preset=1-2-3&stance=orthodox&reps=3/);
  await expect(studio(page)).toHaveAttribute('data-t', '0');
  await expect(play).toHaveAttribute('aria-label', 'Přehrát');
});

test('the body exercises and the moves of the feet are named in Czech', async ({ page }) => {
  for (const [preset, t, truth, coach] of [['lunges', '3500', 'výpad pravou', 'výpad'],
    ['jacks', '1500', 'opakování', 'opakování'], ['plank', '1500', 'sekunda výdrže',
      'sekunda výdrže']]) {
    await page.goto(`./?preset=${preset}&stance=orthodox&reps=3&tempo=1&seed=1&jitter=0`
      + '&occlude=none&dropout=0');
    await studio(page).scrollIntoViewIfNeeded();
    await expect(page.getByTestId('studio-preset')).toHaveValue(preset);
    await page.getByTestId('studio-play').click();
    await page.getByTestId('studio-time').fill(t);
    await expect(page.getByTestId('studio-truth')).toHaveText(truth);
    const end = await page.getByTestId('studio-time').getAttribute('max');
    await page.getByTestId('studio-time').fill(String(Math.floor(Number(end))));
    await expect(page.getByTestId('studio-recognised')).toContainText(coach);
  }
  await page.getByTestId('studio-json').fill(JSON.stringify({ schema: 'boxer.scenario/v1',
    motion: { op: 'motion', id: 'footwork/pivot' } }));
  await page.getByTestId('studio-apply').click();
  await page.getByTestId('studio-time').fill('100');
  await expect(page.getByTestId('studio-truth')).toHaveText('otočka na přední noze (přední)');
});

test('a hidden wrist and lost frames are the camera\'s, not the athlete\'s', async ({ page }) => {
  await page.goto('./?preset=1-2&stance=orthodox&reps=2&tempo=1&seed=3&jitter=0'
    + '&occlude=leadWrist&dropout=50');
  await studio(page).scrollIntoViewIfNeeded();
  await page.getByTestId('studio-play').click();
  await page.getByTestId('studio-time').fill('1150');
  await expect(page.getByTestId('studio-truth')).toHaveText('direkt (přední, levá)');
  await expect(page.getByTestId('studio-observed')).toHaveText(/skryté klouby: 1|snímek ztracen/);
  // Somewhere in the run the camera loses a frame while the athlete goes on.
  let lost = false;
  for (let t = 0; t < 3000 && !lost; t += 100) {
    await page.getByTestId('studio-time').fill(String(t));
    lost = (await page.getByTestId('studio-observed').textContent()) === 'snímek ztracen';
  }
  expect(lost).toBe(true);
});

test('a scenario goes out as a file and comes back as JSON; a broken one is refused', async ({
  page,
}) => {
  await page.goto('./?preset=body&stance=orthodox&reps=2&tempo=1&seed=9&jitter=0&occlude=none'
    + '&dropout=0');
  await studio(page).scrollIntoViewIfNeeded();
  const json = page.getByTestId('studio-json');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('studio-download').click(),
  ]);
  expect(download.suggestedFilename()).toBe('lab-body.scenario.json');
  const saved = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(saved.schema).toBe('boxer.scenario/v1');
  expect(saved.seed).toBe(9);

  // Edit it: a southpaw, five repetitions of a mirrored cross.
  const custom = { ...saved, id: 'mine', athlete: { stance: 'southpaw' }, motion: { op: 'repeat',
    count: 5, child: { op: 'sequence', children: [{ op: 'motion', id: 'boxing/cross' },
      { op: 'delay', ms: 600 }] } } };
  await json.fill(JSON.stringify(custom));
  await page.getByTestId('studio-apply').click();
  await expect(page.getByTestId('studio-custom')).toBeVisible();
  await expect(page).toHaveURL(/preset=body.*scenario=/);
  await expect(json).toHaveValue(/"id": "mine"/);
  await page.getByTestId('studio-time').fill('100');
  await expect(page.getByTestId('studio-truth')).toHaveText('zadní direkt (zadní, levá)');

  // The imported scenario survives a reload from its address.
  const h = await hash(page);
  await page.reload();
  await studio(page).scrollIntoViewIfNeeded();
  await expect(studio(page)).toHaveAttribute('data-hash', h!);

  await json.fill('{"schema":"boxer.scenario/v1","motion":{"op":"repeat","count":-1,'
    + '"child":{"op":"dance"}}}');
  await page.getByTestId('studio-apply').click();
  const errors = page.getByTestId('studio-errors');
  await expect(errors).toBeVisible();
  await expect(errors).toContainText('/motion/count');
  await expect(errors).toContainText('unknown operator "dance"');
  await expect(studio(page)).toHaveAttribute('data-hash', h!);
  await json.fill('{ not json');
  await page.getByTestId('studio-apply').click();
  await expect(errors).toContainText(/JSON/);

  // Any control leaves the imported scenario for the presets again.
  await page.getByTestId('studio-stance-orthodox').click();
  await expect(page.getByTestId('studio-custom')).toBeHidden();
  await expect(page).toHaveURL(/preset=body/);
  await expect(page).not.toHaveURL(/scenario=/);
});
