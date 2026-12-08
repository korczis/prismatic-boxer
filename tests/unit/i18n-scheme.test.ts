import { describe, expect, it } from 'vitest';
import {
  alternates, DEFAULT_LOCALE, isLocale, LOCALES, localeOfPath, localizedPath, localizedUrl,
  negotiate, prefixOf, resolveLocale, SITE_URL, splitPath, switchHref, X_DEFAULT_LOCALE,
} from '../../src/i18n/scheme.mjs';

describe('the URL scheme (ADR 0014)', () => {
  it('serves Czech without a prefix and English under en/', () => {
    expect(LOCALES).toEqual(['cs', 'en']);
    expect(DEFAULT_LOCALE).toBe('cs');
    expect(prefixOf('cs')).toBe('');
    expect(prefixOf('en')).toBe('en/');
    expect(isLocale('en')).toBe(true);
    expect(isLocale('de')).toBe(false);
  });

  it('splits a pathname into its language and its page', () => {
    const b = '/prismatic-boxer/';
    expect(splitPath('/prismatic-boxer/', b)).toEqual({ locale: 'cs', rest: '' });
    expect(splitPath('/prismatic-boxer', b)).toEqual({ locale: 'cs', rest: '' });
    expect(splitPath('/prismatic-boxer/app/', b)).toEqual({ locale: 'cs', rest: 'app/' });
    expect(splitPath('/prismatic-boxer/en/', b)).toEqual({ locale: 'en', rest: '' });
    expect(splitPath('/prismatic-boxer/en', b)).toEqual({ locale: 'en', rest: '' });
    expect(splitPath('/prismatic-boxer/en/app/', b)).toEqual({ locale: 'en', rest: 'app/' });
    expect(splitPath('/prismatic-boxer/cs/app/', b)).toEqual({ locale: 'cs', rest: 'cs/app/' });
    expect(splitPath('/elsewhere/x', b)).toEqual({ locale: 'cs', rest: 'elsewhere/x' });
    expect(splitPath('/entry/')).toEqual({ locale: 'cs', rest: 'entry/' });
    expect(localeOfPath('/en/embed/')).toBe('en');
    expect(localeOfPath('/english/')).toBe('cs');
  });

  it('names a page in each language, under the base and absolutely', () => {
    expect(localizedPath('app/', 'en', '/prismatic-boxer/')).toBe('/prismatic-boxer/en/app/');
    expect(localizedPath('/app/', 'cs', '/prismatic-boxer')).toBe('/prismatic-boxer/app/');
    expect(localizedPath('', 'en')).toBe('/en/');
    expect(localizedUrl('projekt/', 'en')).toBe(`${SITE_URL}en/projekt/`);
    expect(localizedUrl('', 'cs', 'https://x.test')).toBe('https://x.test/');
  });

  it('keeps the route, the query and the hash across a switch', () => {
    const b = '/prismatic-boxer/';
    expect(switchHref('/prismatic-boxer/app/#/plany?plan=x', 'en', b))
      .toBe('/prismatic-boxer/en/app/#/plany?plan=x');
    expect(switchHref('/prismatic-boxer/en/app/?a=1#/trenink', 'cs', b))
      .toBe('/prismatic-boxer/app/?a=1#/trenink');
    expect(switchHref('/en/#metoda', 'cs')).toBe('/#metoda');
    expect(switchHref('/', 'en')).toBe('/en/');
  });

  it('lists every language, and x-default as the English address', () => {
    expect(X_DEFAULT_LOCALE).toBe('en');
    expect(alternates('app/')).toEqual([
      { hreflang: 'cs', href: `${SITE_URL}app/` },
      { hreflang: 'en', href: `${SITE_URL}en/app/` },
      { hreflang: 'x-default', href: `${SITE_URL}en/app/` },
    ]);
  });

  it('gives Czech to Czech and Slovak browsers and English to every other', () => {
    expect(negotiate(['cs-CZ', 'en'])).toBe('cs');
    expect(negotiate(['sk'])).toBe('cs');
    expect(negotiate(['de-DE', 'cs'])).toBe('en');
    expect(negotiate(['en-US'])).toBe('en');
    expect(negotiate(['', 'SK-sk'])).toBe('cs');
    expect(negotiate([])).toBe('en');
    expect(negotiate(undefined)).toBe('en');
  });

  it('decides by the URL prefix, then the stored choice, then the browser', () => {
    const languages = ['cs-CZ'];
    expect(resolveLocale({ pathLocale: 'en', prefixed: true, stored: 'cs', languages }))
      .toBe('en');
    expect(resolveLocale({ pathLocale: 'cs', prefixed: false, stored: 'en', languages }))
      .toBe('en');
    expect(resolveLocale({ pathLocale: 'cs', prefixed: false, stored: 'xx', languages }))
      .toBe('cs');
    expect(resolveLocale({ pathLocale: 'cs', prefixed: false, stored: null, languages: ['fr'] }))
      .toBe('en');
  });
});
