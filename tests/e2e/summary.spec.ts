import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { findings, THEMES, WIDTHS } from './mobile-first';

// The summary after a set (I013) in a real Chromium: the demo athlete trains through the same
// code a camera feeds, on a fake clock, and the card over the picture says what to fix, how the
// faults changed and what to aim for next.

const APP = 'app/';
const S = 1000;

interface Seed { day: string; source: string; reps: number; sets?: number;
  detail?: Record<string, number>; faults?: Record<string, number> }

/** Puts push-up records into an empty journal before the app starts. */
async function seed(page: Page, records: Seed[]) {
  await page.addInitScript((list) => {
    if (localStorage.getItem('boxer.journal.v1')) return;
    localStorage.setItem('boxer.journal.v1', JSON.stringify({ version: 1, routines: [],
      goal: { daysPerWeek: 3 }, sessions: list.map(({ day, source, reps, sets = 1, ...notes }) => ({
        id: `seed-${day}-${source}`, startedAt: `${day}T07:00:00.000Z`, day, source, hash: 'seed',
        blocks: [{ exercise: 'pushups', sets, workMs: null, restMs: 0, reps, ...notes }],
        totals: { workMs: 0, restMs: 0, reps, sets, workIncomplete: true },
      })) }));
  }, records);
}

async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

const card = (page: Page) => page.getByTestId('set-summary');
const reps = async (page: Page) =>
  Number(await page.getByTestId('rep-count').getAttribute('data-count'));
const sources = (page: Page) => page.evaluate(() => (JSON.parse(localStorage
  .getItem('boxer.journal.v1')!).sessions as Array<{ source: string;
    blocks: Array<{ reps: number; detail?: Record<string, number> }> }>)
  .map((s) => [s.source, s.blocks[0].reps, s.blocks[0].detail?.reps]));

test('a set ends and within a second the summary names the fix, the trend and the target', async ({
  page,
}) => {
  // The last demo session: 8 reps, 2 faults. The person's own record is not the athlete's.
  await seed(page, [
    { day: '2026-12-02', source: 'demo', reps: 6, detail: { reps: 6 } },
    { day: '2026-12-03', source: 'demo', reps: 8, detail: { reps: 8 }, faults: { hipsSag: 2 } },
    { day: '2026-12-05', source: 'camera', reps: 40, detail: { reps: 40 } },
  ]);
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=faults`);
  await page.clock.runFor(5 * S + 4500);
  await expect(card(page)).toBeHidden();
  const done = await reps(page);
  expect(done).toBeGreaterThan(0);
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('summary-title')).toContainText('Po sérii: Kliky');
  await expect(page.getByTestId('summary-title')).toContainText('Ukázka');
  await expect(page.getByTestId('summary-fix')).toHaveCount(1);
  // The sagging athlete faults on every rep: 10 faults per 10 reps against 2 of 8, 2.5.
  await expect(page.getByTestId('summary-fix'))
    .toHaveText(`Propadlá záda — zpevni střed (${done}×)`);
  await expect(page.getByTestId('summary-trend'))
    .toHaveText('Chyby na 10 kliků: 10, minule 2,5 (o 7,5 více)');
  await expect(page.getByTestId('summary-target'))
    .toHaveText('7 kliků (poslední čistá série 6, 2. 12.)');
  await expect(page.getByTestId('summary-last')).toHaveText('Minule 3. 12. · 8 kliků · 1 série');
  // The next set is under way: the picture is free again.
  await page.clock.runFor(46 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Kliky');
  await expect(card(page)).toBeHidden();

  // What the athlete did is saved as a demo, with the reps the camera counted.
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  const last = (await sources(page)).at(-1)!;
  expect(last[0]).toBe('demo');
  expect(last[1]).toBe(last[2]);
});

test('the camera closes a clean set at its target, in real time within a second', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('boxer.journal.v1', JSON.stringify({
    version: 1, goal: { daysPerWeek: 3 }, routines: [], sessions: [],
    settings: { pushups: { sets: [2, 2], restS: 45 } } })));
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=pushups`);
  // Both moments are read in the page, so a busy machine cannot blur the second.
  const ms = await page.evaluate(() => new Promise<number>((resolve) => {
    let ended = 0;
    const look = () => {
      const kind = document.querySelector<HTMLElement>('[data-bind="controls"]')!.dataset.kind;
      if (!ended && kind === 'rest') ended = performance.now();
      const el = document.querySelector<HTMLElement>('[data-testid="set-summary"]')!;
      if (ended && el.checkVisibility()) resolve(performance.now() - ended);
      else requestAnimationFrame(look);
    };
    look();
  }));
  expect(ms).toBeLessThan(1000);
  await expect(page.getByTestId('summary-fix')).toHaveText('Bez chyby, drž techniku');
  await expect(page.getByTestId('summary-trend'))
    .toHaveText('První trénink tohoto cviku, není s čím srovnat');
  await expect(page.getByTestId('summary-target'))
    .toHaveText('3 kliky (poslední čistá série 2, dnes)');
  await expect(page.getByTestId('summary-last')).toHaveCount(0);
});

test('a poor signal shows no trend and makes no set clean', async ({ page }) => {
  await seed(page, [{ day: '2026-12-03', source: 'demo', reps: 8, sets: 2, detail: { reps: 8 } }]);
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=pushups&lag=300`);
  await page.clock.runFor(5 * S + 6500);
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  await expect(page.getByTestId('summary-trend')).toHaveAttribute('data-kind', 'low');
  await expect(page.getByTestId('summary-trend')).toHaveText(
    'Bez srovnání: na to kamera musí sérii dobře vidět');
  await expect(page.getByTestId('summary-fix'))
    .toHaveText('Kamera sérii neviděla celou: zkontroluj záběr');
  await expect(page.getByTestId('summary-target'))
    .toHaveText('Cíl dostaneš po první čisté sérii před kamerou');
});

test('a set tapped without a camera is not judged, and no demo becomes its target', async ({
  page,
}) => {
  await seed(page, [{ day: '2026-12-03', source: 'demo', reps: 30, detail: { reps: 30 } }]);
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups`);
  await page.clock.runFor(5 * S + 600);
  // Confirmed with nothing in it: nothing to sum up.
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  await expect(card(page)).toBeHidden();
  await page.clock.runFor(45 * S);
  await page.getByTestId('add-rep').click();
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  // The last set: the summary stays beside the closing screen.
  await expect(page.getByTestId('final')).toBeVisible();
  await expect(page.getByTestId('summary-title')).toHaveText('Po sérii: Kliky · 1 klik');
  await expect(page.getByTestId('summary-fix')).toHaveText('Bez kamery techniku neposoudím');
  await expect(page.getByTestId('summary-trend')).toHaveAttribute('data-kind', 'first');
  await expect(page.getByTestId('summary-target')).toHaveAttribute('data-count', '');
  await page.getByTestId('summary-title').click();
  await expect(card(page)).toBeVisible();
  const close = await page.getByTestId('summary-close').boundingBox();
  expect(Math.min(close!.width, close!.height)).toBeGreaterThanOrEqual(48);
  await page.getByTestId('summary-close').click();
  await page.clock.runFor(1 * S);
  await expect(card(page)).toBeHidden();
});

test('a reload in the middle of a set leaves it unjudged, and an earlier set unrepeated', async ({
  page,
}) => {
  await seed(page, [{ day: '2026-12-03', source: 'demo', reps: 8 }]);
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups&src=demo&demo=pushups`);
  await page.clock.runFor(5 * S + 4500);
  await page.reload();
  await page.clock.runFor(4500);
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  await expect(page.getByTestId('summary-trend')).toHaveAttribute('data-kind', 'low');
  await page.reload();
  await page.clock.runFor(1 * S);
  await expect(page.getByTestId('stage')).toContainText('Pauza');
  await expect(card(page)).toBeHidden();
  // The second set is watched whole; the last session was tapped by hand.
  await page.clock.runFor(45 * S + 6500);
  await page.getByTestId('confirm').click();
  await page.clock.runFor(1 * S);
  await expect(page.getByTestId('summary-trend'))
    .toHaveText('Bez srovnání: minule techniku neviděla kamera');
});

test('without a break the summary stays a few seconds into the next set', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('boxer.journal.v1', JSON.stringify({
    version: 1, goal: { daysPerWeek: 3 }, routines: [], sessions: [],
    settings: { shadowbox: { rounds: 2, roundS: 30, restS: 0 } } })));
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox&src=demo&demo=shadowbox`);
  await page.clock.runFor(5 * S + 30 * S + 1 * S);
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId('summary-target')).toContainText(/^\d+ úder/);
  await page.clock.runFor(9 * S);
  await expect(card(page)).toBeHidden();
});

test('the automatic mode sums up each saved set and compares rates per minute', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=faults`);
  // The sagging push-ups end at 9 s; six idle seconds later the set is saved.
  await page.clock.runFor(16 * S);
  await expect(page.getByTestId('auto-saved-item')).toHaveCount(1);
  await expect(page.getByTestId('summary-fix')).toHaveAttribute('data-fault', 'hipsSag');
  // Taken back, it is no set any more.
  await page.getByTestId('toast-action').click();
  await expect(card(page)).toBeHidden();
  await page.clock.runFor(16 * S);
  await expect(page.getByTestId('summary-fix')).toHaveAttribute('data-fault', 'guardDown');
  await expect(page.getByTestId('summary-title')).toContainText('Shadowboxing');
  // The same programme again in a new training: now there is a last session.
  await page.goto(`${APP}#/`);
  await page.goto(`${APP}#/trenink?mode=auto&src=demo&demo=faults`);
  await page.clock.runFor(32 * S);
  await expect(page.getByTestId('summary-trend')).toContainText('Chyby za minutu:');
  await expect(page.getByTestId('summary-trend')).toHaveAttribute('data-kind', 'change');
});

for (const [name, src] of [['the demo', '&src=demo&demo=faults'], ['no camera', '']]) {
  test(`the summary holds at every width, in both themes: ${name}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'this test sets its own widths');
    test.setTimeout(120_000);
    await page.clock.install();
    await page.goto(`${APP}#/trenink?mode=single&ex=pushups${src}`);
    await page.clock.runFor(5 * S + 4500);
    await page.getByTestId('add-rep').click();
    await page.getByTestId('confirm').click();
    await page.clock.runFor(500);
    await page.getByTestId('pause').click();
    const report: Record<string, string[]> = {};
    for (const theme of THEMES) {
      await page.evaluate((t) => {
        document.documentElement.classList.toggle('dark', t === 'dark');
        document.documentElement.dataset.theme = t;
      }, theme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await expect(card(page)).toBeVisible();
        const bad = await findings(page);
        // On the smallest phone the card may scroll inside the picture; elsewhere it fits.
        const fits = await card(page).evaluate((el) => el.scrollHeight <= el.clientHeight + 1);
        if (!fits && width > WIDTHS[0]) bad.push('the card scrolls');
        // On a phone it covers the picture whole, so it cuts no framing advice in half.
        const whole = await card(page).evaluate((el: HTMLElement) =>
          el.offsetHeight >= (el.offsetParent as HTMLElement).clientHeight - 1);
        if (!whole && width < 640) bad.push('the card leaves a strip of the picture');
        if (bad.length) report[`${width} ${theme}`] = bad;
      }
    }
    expect(report).toEqual({});
  });
}
