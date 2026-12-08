import { readFileSync } from 'node:fs';
import { expectUsable, onItsDevice } from './a11y';
import { expect, test } from './fixtures';

const APP = 'app/';
/** Where each constant is defined, as the generator derived it. */
const sources = JSON.parse(readFileSync(new URL('../../src/guides/sources.json',
  import.meta.url), 'utf8')) as Record<string, { path: string; line: number }>;
/** Every row of TECHNIQUES, read from the source rather than imported (no app code in e2e). */
const ids = [...readFileSync(new URL('../../src/analysis/techniques.ts', import.meta.url), 'utf8')
  .matchAll(/^ {4}id: '([^']+)'/gm)].map((m) => m[1]);

for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    test('the guides list a card for every technique, each a link to its guide', async ({
      page, isMobile,
    }) => {
      onItsDevice(isMobile, viewport.width);
      await page.goto(`${APP}#/navody`);
      const cards = page.getByTestId('technique-card');
      await expect(cards).toHaveCount(ids.length);
      expect(await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-id'))))
        .toEqual(expect.arrayContaining(ids));
      for (const group of ['punch', 'combo', 'defence', 'footwork', 'pivot', 'stance']) {
        await expect(page.locator(`[data-testid="technique-group"][data-group="${group}"]`))
          .toBeVisible();
      }
      await expectUsable(page);
      await page.locator('[data-testid="technique-card"][data-id="jab"]').click();
      await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', 'jab');
    });

    test('a punch guide: number, both stances, steps, faults, ladder, camera and a demo', async ({
      page, isMobile,
    }) => {
      onItsDevice(isMobile, viewport.width);
      await page.goto(`${APP}#/navody?t=hook`);
      const guide = page.getByTestId('technique-guide');
      await expect(guide).toHaveAttribute('data-group', 'punch');
      await expect(page.getByTestId('tg-number')).toHaveText('číslo 3 / 4');
      await expect(page.getByTestId('tg-sides').locator('li')).toHaveCount(2);
      await expect(page.getByTestId('tg-sides')).toContainText('přední levou rukou (3)');
      await expect(page.getByTestId('tg-step')).toHaveCount(7);
      await expect(page.getByTestId('tg-fault').first()).toBeVisible();
      // The folded sections open on a tap: progressive disclosure on a phone.
      await expect(page.getByTestId('tg-level').first()).toBeHidden();
      await page.getByTestId('tg-progression').locator('summary').click();
      await expect(page.getByTestId('tg-level')).toHaveCount(3);
      await expect(page.getByTestId('tg-level').nth(2)).toContainText('známka 1');
      await page.getByTestId('tg-camera').locator('summary').click();
      await expect(page.getByTestId('tg-reliability')).toHaveText('spolehlivé');
      // Every number is the analyser's own constant, linked to the line that defines it.
      await expect(page.getByTestId('tg-camera').locator('[data-name="SWING"]')).toHaveAttribute(
        'href', new RegExp(`${sources.SWING.path}#L${sources.SWING.line}$`));
      // The variants lead to their own guides.
      await page.getByTestId('tg-variants').locator('summary').click();
      await page.locator('[data-testid="tg-variant-link"][href$="t=checkHook"]').click();
      await expect(guide).toHaveAttribute('data-id', 'checkHook');
      await expect(page.getByTestId('tg-reliability')).toBeHidden();
      // The 3D hook: the figure carries the drill a skeleton plays.
      await expect(page.getByTestId('tg-skeleton')).toHaveAttribute('data-skeleton', 'checkHooks');
      await expect(page.getByTestId('tg-skeleton')).toHaveAttribute('data-foot', 'right');
      await page.getByTestId('figure-at').fill('20');
      await expect(page).toHaveURL(/at=0\.20/);
      await expectUsable(page);
    });

    test('a combo guide spells out its punches and runs its drill', async ({ page, isMobile }) => {
      onItsDevice(isMobile, viewport.width);
      await page.goto(`${APP}#/navody?t=1-2-3`);
      await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-group', 'combo');
      await expect(page.getByTestId('tg-step')).toHaveCount(3);
      await expect(page.getByTestId('tg-step-link')).toHaveText([/direkt přední/,
        /direkt zadní/, /přední hák/]);
      await page.getByTestId('tg-related').locator('summary').click();
      await expect(page.getByTestId('tg-open')).toHaveCount(3);
      await expectUsable(page);
      await page.getByTestId('tg-step-link').nth(1).click();
      await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', 'cross');
      await page.goBack();
      await page.getByTestId('tg-drills').locator('summary').click();
      await page.getByTestId('tg-demo').click();
      await expect(page).toHaveURL(/demo=combos/);
      await expect(page.getByTestId('model-status')).toHaveAttribute('data-state', 'ready');
    });
  });
}

test('a footwork guide is honest about the camera, and the glossary leads to it', async ({
  page,
}) => {
  await page.goto(`${APP}#/slovnik?term=leadPivot`);
  await page.getByTestId('term-guide').click();
  await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', 'leadPivot');
  await page.getByTestId('tg-camera').locator('summary').click();
  await expect(page.getByTestId('tg-reliability')).toHaveText('experimentální');
  await expect(page.getByTestId('tg-limits')).toBeVisible();
  await expect(page.getByTestId('tg-camera').locator('[data-name="PIVOT_TURN"]').first())
    .toHaveAttribute('href', new RegExp(`#L${sources.PIVOT_TURN.line}$`));
  await page.getByTestId('tg-links').locator('summary').click();
  await page.getByTestId('tg-glossary').click();
  await expect(page.getByTestId('term-detail')).toHaveAttribute('data-term', 'leadPivot');
  // So does the technique's own page, whose figure follows the foot that moves.
  await page.goto(`${APP}#/k/technique/leadPivot`);
  await expect(page.getByTestId('skeleton-slot').first()).toHaveAttribute('data-joints', '28');
  await page.locator('[data-testid="entity-app-page"][href="#/navody?t=leadPivot"]').click();
  await expect(page.getByTestId('technique-guide')).toHaveAttribute('data-id', 'leadPivot');
  // An unknown technique shows the list of guides.
  await page.goto(`${APP}#/navody?t=nothing`);
  await expect(page.getByTestId('technique-guides')).toBeVisible();
});
