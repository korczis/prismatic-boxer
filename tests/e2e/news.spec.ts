import { translate } from '../../src/i18n/t';
import { changesHref, news } from '../../src/landing/news';
import { expect, test } from './fixtures';

// The landing's news (#novinky) in a real browser: the releases of this build's changelog with
// the features their feat changes name (src/landing/news.ts), the expectation derived by the same
// module from the same changelog and records, in Czech and in English; every entry leads to its
// feature's place, to the changes that made it news and to its document.

const entries = news();
const versions = [...new Set(entries.map((e) => e.version))];

for (const lang of ['cs', 'en'] as const) {
  const home = lang === 'cs' ? './' : './en/';
  const app = lang === 'cs' ? '/app/' : '/en/app/';

  test(`the news is the changelog's features, release by release, in ${lang}`, async ({
    page,
  }) => {
    await page.goto(home);
    const section = page.locator('#novinky');
    await section.scrollIntoViewIfNeeded();
    await expect(section).toHaveAttribute('lang', lang);
    await expect(section.locator('h2')).toHaveText(translate('news.list.title', undefined, lang));
    await expect(page.getByTestId('news-list').locator(':scope > li')).toHaveCount(versions.length);
    for (const v of versions) {
      await expect(page.getByTestId(`news-at-${v}`)).toBeAttached();
      await expect(page.getByTestId(`news-version-${v}`)).toHaveAttribute('href',
        `${app}#/zmeny?v=${v}`);
    }
    const shown = section.locator('[data-news]');
    expect(await shown.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.news)))
      .toEqual(entries.map((e) => e.id));
    for (const e of entries) {
      const entry = page.getByTestId(`news-${e.id}`);
      await expect(entry.locator('h4')).toHaveText(translate(`showcase.feature.${e.id}.title`,
        undefined, lang));
      await expect(entry).toContainText(translate(`showcase.feature.${e.id}.line`, undefined,
        lang));
      // Under the base and in the page's language: `app/…` and `projekt/…` alike.
      await expect(page.getByTestId(`news-open-${e.id}`)).toHaveAttribute('href',
        `${lang === 'cs' ? '/' : '/en/'}${e.opens}`);
      await expect(page.getByTestId(`news-changes-${e.id}`)).toHaveAttribute('href',
        `${app}${changesHref(e)}`);
      if (e.doc) await expect(entry.locator(`[data-source="${e.doc}"]`)).toBeAttached();
    }
    await expect(page.getByTestId('cta-news')).toHaveAttribute('href', `${app}#/zmeny?kind=feat`);
  });

  test(`an entry opens the changes that made it news, and its feature, in ${lang}`, async ({
    page, flushCoverage,
  }) => {
    const [first] = entries;
    await page.goto(home);
    await flushCoverage();
    await page.getByTestId(`news-changes-${first.id}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-route', /^\/zmeny/);
    const list = page.getByTestId('changelog-list');
    for (const text of first.changes) await expect(list).toContainText(text);
    await expect(list.locator('[data-kind]').first()).toHaveAttribute('data-kind', 'feat');
    // The newest release's first entry, and the first that opens a page of the app: each button
    // leads to a page that shows its heading.
    const inApp = entries.find((x) => x.opens.startsWith('app/'))!;
    for (const e of new Set([first, inApp])) {
      await page.goto(home);
      await flushCoverage();
      await page.getByTestId(`news-open-${e.id}`).click();
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      const [where, hash] = e.opens.split('#');
      if (where === 'app/') {
        await expect(page).toHaveURL((u) => u.hash === `#${hash}`);
        await expect(page.locator('html')).toHaveAttribute('data-route', /^\//);
        await expect(page.locator('h1').first()).toBeVisible();
      } else {
        await expect(page.locator(`#${hash}`)).toBeInViewport();
        await expect(page.locator(`#${hash} h3`)).toBeVisible();
      }
    }
  });
}
