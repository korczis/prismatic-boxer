// p5 2.x fetches friendly-error translations when its rendering module loads: first
// ./<language>.json from this site, then from a CDN. The page needs neither (no request may leave
// for a third party, and the first one is a 404). p5 skips both when it finds a cached
// translation in localStorage, so one is stored before p5 is evaluated (src/landing/p5.ts
// imports this module first). The version must equal the installed p5's; a unit test checks it.
export const P5_VERSION = '2.4.0';

export const translationKey = (language: string): string => `${language}-${P5_VERSION}`;

/** `open` gives the storage: where it is blocked, reading the property itself throws. */
export function preventTranslationFetch(open: () => Pick<Storage, 'getItem' | 'setItem'>,
  language: string): void {
  try {
    const storage = open();
    if (storage.getItem(translationKey(language)) === null) {
      storage.setItem(translationKey(language), '{}');
    }
  } catch {
    // Storage disabled: p5 will try its fetches; the one to the CDN the page's policy refuses.
  }
}

preventTranslationFetch(() => globalThis.localStorage, globalThis.navigator?.language ?? 'en-US');
