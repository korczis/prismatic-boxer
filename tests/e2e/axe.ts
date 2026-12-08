import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/** The longest (ms) a check waits for the page's transitions. */
const SETTLE = 1000;

/**
 * Waits for the transitions a new width or theme started: a colour judged half way is neither
 * theme's. It uses no timer or frame of the page, which a test may have stopped (page.clock).
 */
async function settled(page: Page): Promise<void> {
  const done = page.evaluate(async () => {
    const ends = (a: Animation) => Number.isFinite(a.effect?.getComputedTiming().endTime);
    await Promise.allSettled(document.getAnimations()
      .filter((a) => a.playState === 'running' && ends(a)).map((a) => a.finished));
  });
  let timer: NodeJS.Timeout;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, SETTLE);
  });
  // A wait given up on may still fail when its page goes away.
  done.catch(() => {});
  await Promise.race([done, late]).finally(() => clearTimeout(timer));
}

/**
 * Axe for the page once its transitions ended, with the rules and violations of a plain
 * AxeBuilder at a lower cost: the result is finished in the page itself instead of in a second,
 * blank one (legacy mode; it skips only cross-origin frames, and the site has none), the lists of
 * what passed are not built, and a page that already holds axe is not given it again.
 */
export async function axeOn(page: Page): Promise<AxeBuilder> {
  await settled(page);
  const there = await page.evaluate(() => 'axe' in window);
  return new AxeBuilder({ page, axeSource: there ? ';' : undefined })
    .options({ resultTypes: ['violations'] }).setLegacyMode();
}
