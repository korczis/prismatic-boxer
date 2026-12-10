import type { Page } from '@playwright/test';

/** Letters Czech has and English has not: a text holding one is Czech. */
const CZECH = /[áčďéěíňóřšťúůýž]/i;

/**
 * The texts under `selector` that hold Czech letters although no ancestor marks them
 * `lang="cs"` (ADR 0014: on an English page a part not yet in the catalogue says it is Czech).
 * An extracted view must answer none; each found text is returned, trimmed, for the message.
 */
export async function unmarkedCzech(page: Page, selector = '#app'): Promise<string[]> {
  return page.locator(selector).evaluate((root, source) => {
    const czech = new RegExp(source, 'i');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent!.trim();
      if (!czech.test(text)) continue;
      if (n.parentElement!.closest('[lang]')?.getAttribute('lang') === 'cs') continue;
      found.push(text.slice(0, 80));
    }
    return found;
  }, CZECH.source);
}
