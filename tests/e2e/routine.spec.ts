import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const APP = 'app/';
const S = 1000;

const sessions = (page: Page) => page.evaluate(() =>
  (JSON.parse(localStorage.getItem('boxer.journal.v1') ?? '{}').sessions ?? []) as Array<{
    id: string; totals: Record<string, number | boolean>;
  }>);

/** A fake clock that moves only when the test says so: every second below is exact. */
async function freeze(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T07:00:00') });
  await page.clock.pauseAt(new Date('2026-12-07T07:00:01'));
}

async function tapReps(page: Page, n: number) {
  await expect(page.getByTestId('add-rep')).toBeVisible();
  // A tap right after the buttons change is ignored on purpose; real taps are not that fast.
  await page.clock.runFor(450);
  for (let i = 0; i < n; i++) {
    await page.getByTestId('add-rep').click();
    await page.clock.runFor(450);
  }
}

// The owner's control training, every number set in advance (not computed by the code under
// test): arm circles 3 x (90 s forward + 90 s backward), 60 s between sets; push-ups 12 and 8
// with 45 s between; shadowboxing 3 x 120 s, 60 s between. Work 900 s, rest 285 s, 20 reps,
// 8 sets, one record.
test('the whole routine is one guided run and one journal record', async ({ page }) => {
  test.setTimeout(120_000);
  await freeze(page);
  await page.goto(APP);
  await page.getByTestId('start-routine').click();
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama');
  await page.clock.runFor(5 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama dopředu');
  await expect(page.getByTestId('next')).toContainText('dozadu');
  await page.clock.runFor(90 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama dozadu');
  await page.clock.runFor(90 * S + 60 * S + 180 * S + 60 * S + 180 * S);

  // Waiting for the person is not work: half a minute here changes nothing.
  await expect(page.getByTestId('current-exercise')).toHaveText('Připrav se: Kliky');
  await page.clock.runFor(30 * S);
  // A double tap on "ready" confirms the wait once and does not count a push-up.
  await page.getByTestId('confirm').dblclick();
  await expect(page.getByTestId('current-exercise')).toHaveText('Kliky');
  await expect(page.getByTestId('rep-count')).toHaveAttribute('data-count', '0');
  await page.clock.runFor(450);
  await tapReps(page, 12);
  await expect(page.getByTestId('rep-count')).toHaveAttribute('data-count', '12');
  await page.getByTestId('confirm').click();
  await page.clock.runFor(45 * S);
  await page.clock.runFor(450);
  await tapReps(page, 4);

  // A reload in the middle of a set comes back to the same set with the same count.
  await page.reload();
  await expect(page.getByTestId('current-exercise')).toHaveText('Kliky');
  await expect(page.getByTestId('rep-count')).toHaveAttribute('data-count', '4');
  await page.clock.runFor(450);
  await tapReps(page, 4);
  await page.getByTestId('confirm').click();
  await expect(page.getByTestId('current-exercise')).toHaveText('Nasaď rukavice');
  await page.clock.runFor(20 * S);
  await page.clock.runFor(450);
  await page.getByTestId('confirm').click();
  await expect(page.getByTestId('current-exercise')).toHaveText('Shadowboxing');
  await page.clock.runFor(120 * S + 60 * S + 120 * S + 60 * S + 120 * S + S);

  await expect(page.getByTestId('final')).toBeVisible();
  await expect(page.getByTestId('total-work')).toHaveAttribute('data-ms', '900000');
  await expect(page.getByTestId('total-rest')).toHaveAttribute('data-ms', '285000');
  await expect(page.getByTestId('total-reps')).toHaveText('20');
  await expect(page.getByTestId('total-sets')).toHaveText('8');
  await expect(page.getByTestId('total-work')).toHaveText('15:00*');
  await expect(page.getByTestId('total-rest')).toHaveText('4:45');

  // The answer of the first save is lost: the draft is still there and the save repeats.
  const draft = await page.evaluate(() => [
    localStorage.getItem('boxer.draft.v1'),
    localStorage.getItem('boxer.draft.ui.v1'),
  ]);
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  expect(await sessions(page)).toHaveLength(1);
  await page.evaluate(([a, b]) => {
    localStorage.setItem('boxer.draft.v1', a!);
    localStorage.setItem('boxer.draft.ui.v1', b!);
  }, draft);
  await page.reload();
  await expect(page.getByTestId('final')).toBeVisible();
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
  const saved = await sessions(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].totals).toEqual({
    workMs: 900000, restMs: 285000, reps: 20, sets: 8, workIncomplete: true,
  });

  await page.getByTestId('open-entry').click();
  await expect(page.getByTestId('session-block')).toHaveCount(3);
  await page.goto(APP);
  await expect(page.getByTestId('goal-done')).toHaveText('1');
  await expect(page.getByTestId('draft-card')).toHaveCount(0);
});

test('ending shadowboxing early keeps exactly the work done', async ({ page }) => {
  await freeze(page);
  await page.goto(APP);
  await page.getByTestId('quick-shadowbox').click();
  await page.clock.runFor(5 * S + 120 * S + 60 * S + 10 * S);
  // Ten seconds paused in round two are not work.
  await page.getByTestId('pause').click();
  await page.clock.runFor(10 * S);
  await expect(page.getByTestId('current-exercise')).toHaveText('Shadowboxing');
  await page.getByTestId('resume-run').click();
  await page.clock.runFor(7 * S);
  await page.getByTestId('end').click();
  await expect(page.getByTestId('end')).toHaveAttribute('data-armed', 'true');
  await page.getByTestId('end').click();
  await expect(page.getByTestId('total-work')).toHaveAttribute('data-ms', '137000');
  await expect(page.getByTestId('total-rest')).toHaveAttribute('data-ms', '60000');
  // Round two only began: one round completed.
  await expect(page.getByTestId('total-sets')).toHaveText('1');
  await page.getByTestId('save').click();
  await expect(page.getByTestId('saved-ok')).toBeVisible();
});

test('one tap on end does nothing; it disarms by itself', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=armCircles`);
  await page.getByTestId('end').click();
  await expect(page.getByTestId('end')).toHaveAttribute('data-armed', 'true');
  await page.clock.runFor(3500);
  await expect(page.getByTestId('end')).toHaveAttribute('data-armed', 'false');
  await expect(page.getByTestId('final')).toHaveCount(0);
});

test('a run ended before any work writes nothing', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups`);
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final')).toContainText('Nic k zápisu');
  await page.getByTestId('leave-empty').click();
  await expect(page.getByTestId('hero')).toBeVisible();
  expect(await sessions(page)).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('boxer.draft.v1'))).toBeNull();
});

test('a hidden tab lands in the right phase with one cue, not a burst', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=armCircles`);
  await page.clock.runFor(5 * S + 10 * S);
  const before = Number(await page.locator('html').getAttribute('data-cues'));
  // fastForward jumps like a throttled background tab: timers fire once, not every 250 ms.
  await page.clock.fastForward(190 * S);
  await page.clock.runFor(300);
  await expect(page.getByTestId('current-exercise')).toHaveText('Točení rukama');
  await expect(page.getByTestId('stage')).toContainText('Pauza');
  const after = Number(await page.locator('html').getAttribute('data-cues'));
  expect(after - before).toBeLessThanOrEqual(2);
  await expect(page.locator('html')).toHaveAttribute('data-last-cue', /rest|countdown/);
});

test('a draft is offered back, or discarded on purpose', async ({ page }) => {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=pushups`);
  await page.clock.runFor(5600);
  await tapReps(page, 3);
  await page.getByTestId('pause').click();
  await page.goto(APP);
  await expect(page.getByTestId('draft-card')).toContainText('pozastaveno');
  await page.getByTestId('quick-shadowbox').click();
  await expect(page.getByTestId('draft-choice')).toBeVisible();
  await page.getByTestId('draft-resume').click();
  await expect(page.getByTestId('rep-count')).toHaveAttribute('data-count', '3');
  await expect(page.getByTestId('resume-run')).toBeVisible();
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox`);
  await page.getByTestId('draft-discard').click();
  await expect(page.getByTestId('current-exercise')).toHaveText('Shadowboxing');
  await page.goto(APP);
  await expect(page.getByTestId('draft-card')).toContainText('Shadowboxing');
});

/** Runs one shadowboxing round and ends: a run with work in it, on the final screen. */
async function oneRound(page: Page) {
  await freeze(page);
  await page.goto(`${APP}#/trenink?mode=single&ex=shadowbox`);
  await page.clock.runFor(5 * S + 30 * S);
  await page.getByTestId('end').click();
  await page.getByTestId('end').click();
  await expect(page.getByTestId('final')).toBeVisible();
}

test('discarding a finished run needs a second tap and writes nothing', async ({ page }) => {
  await oneRound(page);
  await page.getByTestId('discard').click();
  await expect(page.getByTestId('discard')).toHaveText('Opravdu zahodit? Klepni znovu');
  await page.getByTestId('discard').click();
  await expect(page.getByTestId('hero')).toBeVisible();
  await expect(page.getByTestId('toast')).toContainText('Do deníku se nic nezapsalo');
  expect(await sessions(page)).toHaveLength(0);
});

test('a failed write keeps the run and says what to do', async ({ page }) => {
  await oneRound(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    };
  });
  await page.getByTestId('save').click();
  await expect(page.getByTestId('save-error')).toContainText('zkus to znovu');
  await expect(page.getByTestId('saved-ok')).toHaveCount(0);
});

for (const choice of ['replace-existing', 'keep-existing'] as const) {
  test(`a record changed elsewhere is a conflict the person settles: ${choice}`, async ({
    page,
  }) => {
    await oneRound(page);
    const draft = await page.evaluate(() => [
      localStorage.getItem('boxer.draft.v1'),
      localStorage.getItem('boxer.draft.ui.v1'),
    ]);
    await page.getByTestId('save').click();
    await expect(page.getByTestId('saved-ok')).toBeVisible();
    // Another window changed the same training: 30 s became 31 s.
    await page.evaluate(([a, b]) => {
      const j = JSON.parse(localStorage.getItem('boxer.journal.v1')!);
      j.sessions[0].blocks[0].workMs += 1000;
      j.sessions[0].totals.workMs += 1000;
      j.sessions[0].hash = 'written-by-another-window';
      localStorage.setItem('boxer.journal.v1', JSON.stringify(j));
      localStorage.setItem('boxer.draft.v1', a!);
      localStorage.setItem('boxer.draft.ui.v1', b!);
    }, draft);
    await page.reload();
    await page.getByTestId('save').click();
    await expect(page.getByTestId('conflict')).toBeVisible();
    await page.getByTestId(choice).click();
    await expect(page.getByTestId('saved-ok')).toBeVisible();
    const saved = await sessions(page);
    expect(saved).toHaveLength(1);
    expect(saved[0].totals.workMs).toBe(choice === 'replace-existing' ? 30000 : 31000);
  });
}
