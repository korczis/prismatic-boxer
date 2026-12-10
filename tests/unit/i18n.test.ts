import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTO_KEY, CRAWLER, entryScript } from '../../src/i18n/entry';
import {
  EXTRACTED_PAGES, fillMessages, fillSwitch, i18nHtml, localizeHead, localizeLinks,
  localizePage, markUnextracted, switchMark, withEntry, writeMirrors,
} from '../../src/i18n/html';
import { intlTag, pageLocale, SPOKEN, voiceTag } from '../../src/i18n/locale';
import {
  format, formatNumber, parse, placeholders, plurals, render, wholeCategories,
} from '../../src/i18n/message.mjs';
import { negotiate, SITE_URL } from '../../src/i18n/scheme.mjs';
import { LANG_KEY, mountSwitcher, othersOf, switcherHtml } from '../../src/i18n/switcher';
import { html, MESSAGES, t, translate } from '../../src/i18n/t';
import {
  CATALOGUE_TITLES, EXTRACTED_VIEWS, rowLangAttr, viewLang, viewLocale,
} from '../../src/i18n/views';
import { fillLanding } from '../../src/landing/html';

const dirs: string[] = [];
afterEach(() => {
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the message syntax', () => {
  it('reads placeholders and plurals, nested', () => {
    const src = 'Hi {name}: {n, plural, =0 {none} one {# set of {name}} other {# sets}}';
    expect(placeholders(src)).toEqual(['n', 'name']);
    expect(plurals(src)).toEqual([{ arg: 'n', forms: ['=0', 'one', 'other'] }]);
    expect(format(src, { name: 'Eva', n: 0 }, 'en-GB')).toBe('Hi Eva: none');
    expect(format(src, { name: 'Eva', n: 1 }, 'en-GB')).toBe('Hi Eva: 1 set of Eva');
    expect(format(src, { name: 'Eva', n: 12000 }, 'en-GB')).toBe('Hi Eva: 12,000 sets');
    expect(format('{ x }', { x: 'a' }, 'cs-CZ')).toBe('a');
    expect(format('{x}', { x: 2.5 }, 'cs-CZ')).toBe('2,5');
    expect(render(parse('plain #'), undefined, 'cs-CZ')).toBe('plain #');
  });

  it('picks Czech one, few and other, and other for a fraction without many', () => {
    const cs = '{n, plural, one {# klik} few {# kliky} other {# kliků}}';
    expect([0, 1, 2, 4, 5, 21, 1.5].map((n) => format(cs, { n }, 'cs-CZ')))
      .toEqual(['0 kliků', '1 klik', '2 kliky', '4 kliky', '5 kliků', '21 kliků', '1,5 kliků']);
    expect(wholeCategories('cs-CZ')).toEqual(['one', 'few', 'other']);
    expect(wholeCategories('en-GB')).toEqual(['one', 'other']);
    expect(formatNumber(10000, 'cs-CZ')).toBe('10 000');
    expect(formatNumber(1000, 'cs-CZ')).toBe('1000');
  });

  it.each([
    ['{x', '{x is not closed'],
    ['a } b', 'closes nothing'],
    ['{}', 'has no name'],
    ['{n, select, a {b}}', 'select is not a supported'],
    ['{n, plural, lots {x} other {y}}', 'lots is no plural category'],
    ['{n, plural, one {x} one {y} other {z}}', 'one repeats'],
    ['{n, plural, one {x}}', 'has no other'],
    ['{n, plural, one x}', 'has no {'],
    ['{n, plural, one {x', 'not closed'],
  ])('refuses %j', (src, why) => {
    expect(() => parse(src)).toThrow(why);
  });

  it('refuses a message rendered without its value', () => {
    expect(() => format('{x}', {}, 'cs-CZ')).toThrow('no value for {x}');
  });
});

describe('t() over the catalogue', () => {
  it('speaks the page language, Czech by default, and every key has both languages', () => {
    expect(t('shell.skip')).toBe('Přeskočit na obsah');
    expect(t('shell.skip', undefined, 'en')).toBe('Skip to content');
    expect(t('labels.unit.set', { n: 3 })).toBe('3 série');
    expect(t('labels.unit.set', { n: 3 }, 'en')).toBe('3 sets');
    expect(t('labels.fault.shallow', { deg: 100 }, 'en')).toBe('Go lower: elbow below 100°');
    for (const [key, e] of MESSAGES) {
      expect(e.cs, key).toBeTruthy();
      expect(e.en, key).toBeTruthy();
    }
    expect(() => translate('nope.nothing')).toThrow('no message nope.nothing');
  });

  it('builds HTML: words escaped, parameters inserted as given', () => {
    const out = html('notfound.lead', { path: '<code>#/x</code>', hash: '<b>#</b>' }, 'en');
    expect(out).toBe('The address <code>#/x</code> leads to no place in the app. What the app '
      + 'shows is decided by the part of the address after the <b>#</b> sign, and this one '
      + 'matches no page in the menu.');
    expect(html('shell.skip', undefined, 'en')).toBe('Skip to content');
  });
});

describe('the page language', () => {
  const doc = (lang: string) => ({ documentElement: { lang } }) as unknown as Document;

  it('is the page\'s own <html lang>, else Czech', () => {
    expect(pageLocale(doc('en'))).toBe('en');
    expect(pageLocale(doc('de'))).toBe('cs');
    expect(pageLocale(undefined)).toBe('cs');
    expect(pageLocale()).toBe('cs');
    expect(intlTag('en')).toBe('en-GB');
    expect(intlTag()).toBe('cs-CZ');
  });

  it('speaks the cues in Czech until they exist in English', () => {
    expect(SPOKEN).toEqual(['cs']);
    expect(voiceTag('en')).toBe('cs-CZ');
    expect(voiceTag('cs')).toBe('cs-CZ');
    expect(voiceTag()).toBe('cs-CZ');
  });

  it('marks a view not yet extracted as Czech on an English page', () => {
    expect([...EXTRACTED_VIEWS]).toEqual([null, '/akademie']);
    expect(viewLang('cs', '/trenink')).toBe('');
    expect(viewLang('en', '/trenink')).toBe('cs');
    expect(viewLang('en', null)).toBe('');
    expect(viewLang('en', '/akademie')).toBe('');
    // A view marked Czech reads its catalogue words in Czech; an extracted one in the page's.
    expect(viewLocale('en', '/historie')).toBe('cs');
    expect(viewLocale('en', '/akademie')).toBe('en');
    expect(viewLocale('cs', '/historie')).toBe('cs');
    // The registry's words stay Czech inside an extracted view, and say so on an English page,
    // but for the titles of the kinds that take them from the catalogue.
    expect(rowLangAttr('en')).toBe(' lang="cs"');
    expect(rowLangAttr('en', 'technique-punch')).toBe(' lang="cs"');
    expect(rowLangAttr('en', 'exercise')).toBe('');
    expect(rowLangAttr('cs')).toBe('');
  });

  it('writes the history\'s span of weeks from the number, in each language\'s plural', () => {
    const title = (weeks: number, l: 'cs' | 'en') =>
      translate('history.calendar.title', { weeks }, l);
    expect([1, 3, 6].map((n) => title(n, 'cs'))).toEqual(['1 týden', '3 týdny', '6 týdnů']);
    expect([1, 6].map((n) => title(n, 'en'))).toEqual(['1 week', '6 weeks']);
    expect(translate('history.calendar.label', { weeks: 6 }, 'cs'))
      .toBe('Kalendář tréninků za posledních 6 týdnů, minuty práce po dnech');
    expect(translate('history.weekly.label', { weeks: 1 }, 'cs'))
      .toBe('Počet cviků po týdnech za poslední týden');
    expect(translate('history.weekly.label', { weeks: 4 }, 'en'))
      .toBe('Exercises per week over the last 4 weeks');
  });

  it('lists a view as extracted only once its own module has left the allowlist', () => {
    // The module of each route's view, read from src/ui/places.ts: an import() or a render*
    // function imported by name.
    const places = readFileSync('src/ui/places.ts', 'utf8');
    const imports = new Map([...places.matchAll(/import \{([^}]*)\} from '(\.[^']+)'/g)]
      .flatMap(([, names, from]) => names.split(',').map((n) => [n.trim(), from] as const)));
    const moduleOf = (path: string): string => {
      const line = places.split('\n').find((l) => l.trimStart().startsWith(`'${path}':`))!;
      const from = /import\('(\.[^']+)'\)/.exec(line)?.[1]
        ?? imports.get(/(render\w+)/.exec(line)![1])!;
      return join('src/ui', `${from}.ts`);
    };
    const allowed = Object.keys(JSON.parse(readFileSync('scripts/gates/i18n-allowlist.json',
      'utf8')).files as Record<string, number>);
    const views = [...EXTRACTED_VIEWS].filter((v): v is string => v !== null);
    expect(views.length).toBeGreaterThan(0);
    for (const v of views) expect(allowed, v).not.toContain(moduleOf(v));
    // The parser reads both forms: a route still on the allowlist is found there.
    expect(allowed).toContain(moduleOf('/historie'));
    expect(allowed).toContain(moduleOf('/plany'));
  });
});

describe('the shell in English', () => {
  it('names the routes, labels and counted words in English on an English page', async () => {
    vi.resetModules();
    // Loaded before the page exists, as in Node: the kernel's loader then stays idle.
    await import('../../src/kernel/scripts');
    vi.stubGlobal('document', { documentElement: { lang: 'en' } });
    const labels = await import('../../src/ui/labels');
    const { ROUTES } = await import('../../src/ui/routes');
    const { NOT_FOUND } = await import('../../src/ui/notfound');
    expect(ROUTES.map((r) => r.label)).toContain('Overview');
    expect(ROUTES.find((r) => r.path === '/trenink')!.blurb)
      .toBe('The camera, or a demo without one: it counts reps and watches your form.');
    expect(NOT_FOUND).toBe('Page not found');
    expect(labels.EXERCISE_NAME.pushups).toBe('Push-ups');
    expect(labels.COUNT_WORDS.pushups).toEqual(['push-up', 'push-ups', 'push-ups']);
    expect(labels.countOf('pushups', 1)).toBe('1 push-up');
    expect(labels.counted('fault', 2)).toBe('2 faults');
    expect(labels.UNIT_WORDS.week).toEqual(['week', 'weeks', 'weeks']);
    expect(labels.FAULT_TEXT.shallow).toMatch(/^Go lower: elbow below \d+°$/);
    expect(labels.GROUP_TITLE.punch).toBe('Punches');
    expect(labels.KERNEL_FAILED.title)
      .toMatch(/^[A-Z][a-z].*push-ups.*\sand\s.+ are not being counted /);
    expect(labels.KERNEL_FAILED.loading).toMatch(/^Loading the counters for .*push-ups.*…$/);
    vi.resetModules();
  });

  it('takes from the catalogue the titles of exactly the CATALOGUE_TITLES kinds', async () => {
    /** Every row's title by kind, from the registry built on a page in `lang`. */
    const titles = async (lang: 'cs' | 'en') => {
      vi.resetModules();
      await import('../../src/kernel/scripts');
      vi.stubGlobal('document', { documentElement: { lang } });
      const { buildWorld } = await import('../../src/entities/registry');
      const w = buildWorld({ sessions: [] });
      vi.unstubAllGlobals();
      return new Map(w.kinds.map((k) => [k.id, w.rows(k.id).map((e) => e.title)]));
    };
    const cs = await titles('cs');
    const en = await titles('en');
    const changed = [...cs].filter(([k, list]) => list.some((x, i) => x !== en.get(k)![i]))
      .map(([k]) => k);
    expect(changed.sort()).toEqual([...CATALOGUE_TITLES].sort());
    vi.resetModules();
    // The whole registry is loaded twice, instrumented under --coverage: give it the time.
  }, 120_000);

  it('keeps the Czech tables as they were', async () => {
    const labels = await import('../../src/ui/labels');
    expect(labels.COUNT_WORDS.pushups).toEqual(['klik', 'kliky', 'kliků']);
    expect(labels.UNIT_WORDS.fault).toEqual(['chybu', 'chyby', 'chyb']);
    expect(labels.countWord('plank', 2)).toBe('sekundy');
    expect(labels.DIRECTION_TEXT.forward).toBe('dopředu');
    expect(labels.KERNEL_FAILED.title).toMatch(/^\S.*kliky.*\sa\s.+ se teď nepočítají$/);
  });
});

/** A fake window for the entry script. */
function entryWindow(o: {
  path?: string; stored?: string | null; auto?: boolean; languages?: string[];
  language?: string; ua?: string; search?: string; hash?: string; throws?: boolean;
}) {
  const replaced: string[] = [];
  const session = new Map<string, string>(o.auto ? [[AUTO_KEY, '1']] : []);
  const w = {
    location: {
      pathname: o.path ?? '/prismatic-boxer/', search: o.search ?? '', hash: o.hash ?? '',
      replace: (u: string) => replaced.push(u),
    },
    navigator: { userAgent: o.ua ?? 'Mozilla/5.0 Chrome', languages: o.languages,
      language: o.language },
    localStorage: { getItem: (k: string) => {
      if (o.throws) throw new Error('blocked');
      return k === LANG_KEY ? o.stored ?? null : null;
    } },
    sessionStorage: { getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => session.set(k, v) },
  };
  new Function('window', entryScript('/prismatic-boxer'))(w);
  return { replaced, session };
}

describe('the entry redirect', () => {
  it('sends a browser neither Czech nor Slovak to /en/ once, with query and hash', () => {
    const r = entryWindow({ languages: ['de-DE'], search: '?a=1', hash: '#metoda' });
    expect(r.replaced).toEqual(['/prismatic-boxer/en/?a=1#metoda']);
    expect(r.session.get(AUTO_KEY)).toBe('1');
    expect(entryWindow({ languages: ['de-DE'], auto: true }).replaced).toEqual([]);
    expect(entryWindow({ path: '/prismatic-boxer/index.html', languages: [], language: 'fr' })
      .replaced).toEqual(['/prismatic-boxer/en/']);
    expect(entryWindow({ languages: undefined, language: undefined }).replaced)
      .toEqual(['/prismatic-boxer/en/']);
  });

  it('agrees with negotiate() on every browser', () => {
    for (const languages of [['cs-CZ'], ['sk'], ['en-US', 'cs'], ['', 'SK-sk'], ['de'], []]) {
      const moved = entryWindow({ languages }).replaced.length > 0;
      expect(moved, languages.join()).toBe(negotiate(languages) === 'en');
    }
  });

  it('follows a stored choice, and leaves deeper addresses and crawlers alone', () => {
    expect(entryWindow({ stored: 'en', languages: ['cs'], auto: true }).replaced)
      .toEqual(['/prismatic-boxer/en/']);
    expect(entryWindow({ stored: 'cs', languages: ['de'] }).replaced).toEqual([]);
    expect(entryWindow({ path: '/prismatic-boxer/app/', languages: ['de'] }).replaced)
      .toEqual([]);
    expect(entryWindow({ ua: 'Googlebot/2.1', languages: ['de'] }).replaced).toEqual([]);
    expect(CRAWLER.test('facebookexternalhit/1.1')).toBe(true);
    expect(entryWindow({ throws: true, languages: ['de'] }).replaced).toEqual([]);
  });
});

describe('the switcher', () => {
  it('renders a link to each other language, named in it, for every place', () => {
    expect(othersOf('cs')).toEqual(['en']);
    const bar = switcherHtml('cs', (l) => `/${l}/app/`, 'bar');
    expect(bar).toContain('href="/en/app/" hreflang="en" title="English" ');
    expect(bar).toContain('data-testid="lang-bar"');
    expect(bar).toMatch(/<span lang="en">EN<\/span>/);
    const side = switcherHtml('en', () => '/app/', 'side');
    expect(side).toMatch(/<span lang="cs">Čeština<\/span>/);
    const item = switcherHtml('cs', () => '/en/', 'item');
    expect(item).toMatch(/^<li><a /);
    expect(item).toContain('<span lang="en" class="lg:hidden">English</span>'
      + '<span lang="en" class="hidden lg:inline">EN</span>');
  });

  it('is named by the words it shows, then the language in the page\'s words (WCAG 2.5.3)', () => {
    // No aria-label: the name is the text, which starts with what is visible (axe
    // label-content-name-mismatch). The hidden span is out of the name where it is hidden.
    const name = (html: string, hidden: RegExp) => html.replace(hidden, '')
      .replace(/<span class="sr-only">/g, '').replace(/<[^>]+>/g, '');
    for (const place of ['bar', 'side', 'item'] as const) {
      for (const locale of ['cs', 'en'] as const) {
        expect(switcherHtml(locale, () => '/', place)).not.toContain('aria-label');
      }
    }
    expect(name(switcherHtml('cs', () => '/', 'bar'), /^$/)).toBe('EN, jazyk: angličtina');
    expect(name(switcherHtml('en', () => '/', 'side'), /^$/)).toBe('Čeština, language: Czech');
    const item = switcherHtml('cs', () => '/', 'item');
    // Below lg the name shows; from lg the code.
    expect(name(item, /<span lang="en" class="hidden lg:inline">EN<\/span>/))
      .toBe('English, jazyk: angličtina');
    expect(name(item, /<span lang="en" class="lg:hidden">English<\/span>/))
      .toBe('EN, jazyk: angličtina');
  });

  it('keeps the route, query and hash, and stores a click', () => {
    const handlers: Record<string, () => void> = {};
    const link = {
      dataset: { langSwitch: 'en' }, href: '',
      addEventListener: (_: string, fn: () => void) => { handlers.click = fn; },
    };
    const stored: string[] = [];
    const win = {
      location: { pathname: '/b/app/', search: '', hash: '#/plany?plan=x' },
      localStorage: { setItem: (k: string, v: string) => stored.push(`${k}=${v}`) },
      addEventListener: (_: string, fn: () => void) => { handlers.hash = fn; },
    };
    const doc = { querySelectorAll: () => [link] } as unknown as ParentNode;
    expect(mountSwitcher(doc, win, '/b/')).toBe(1);
    expect(link.href).toBe('/b/en/app/#/plany?plan=x');
    win.location.hash = '#/historie';
    handlers.hash();
    expect(link.href).toBe('/b/en/app/#/historie');
    handlers.click();
    expect(stored).toEqual(['boxer.lang=en']);
    win.localStorage.setItem = () => {
      throw new Error('blocked');
    };
    expect(() => handlers.click()).not.toThrow();
  });
});

describe('the bilingual pages', () => {
  const app = readFileSync('app/index.html', 'utf8');

  it('fills the placeholders in each language and refuses an unknown key', () => {
    expect(fillMessages('<p>{{t:shell.skip}}</p>', 'en')).toBe('<p>Skip to content</p>');
    expect(fillMessages('<p title="{{t:shell.brand}}">', 'cs'))
      .toBe('<p title="Prismatic BoxER">');
    expect(() => fillMessages('{{t:shell.nope}}', 'cs')).toThrow('no message shell.nope');
    // A feature's id holds hyphens (src/landing/news.ts names its card words by it).
    expect(fillMessages('{{t:showcase.feature.legs-and-core.title}}', 'en')).toBe('Legs and core');
    // A part already extracted says its own language inside a body still marked Czech.
    expect(fillMessages('<section lang="{{lang}}">{{t:news.carousel.plays}}</section>', 'en'))
      .toBe('<section lang="en">Live</section>');
  });

  it('writes lang, hreflang, og:locale, canonical and og:url for the address', () => {
    const head = '<html lang="cs"><head><link rel="canonical" href="https://x.test/">'
      + '<meta property="og:url" content="https://x.test/">'
      + '<meta property="og:locale" content="cs_CZ">\n</head>';
    const en = localizeHead(head, '', 'en', 'https://x.test/');
    expect(en).toContain('<html lang="en">');
    expect(en).toContain('<link rel="canonical" href="https://x.test/en/">');
    expect(en).toContain('<meta property="og:url" content="https://x.test/en/">');
    expect(en).toContain('<meta property="og:locale" content="en_GB">');
    expect(en).toContain('<meta property="og:locale:alternate" content="cs_CZ">');
    expect(en).toContain('<link rel="alternate" hreflang="x-default" href="https://x.test/en/">');
    expect(en.match(/og:locale"/g)).toHaveLength(1);
    const cs = localizeHead(head, '', 'cs', 'https://x.test/');
    expect(cs).toContain('<link rel="canonical" href="https://x.test/">');
    expect(cs).toContain('<link rel="alternate" hreflang="en" href="https://x.test/en/">');
  });

  it('leads the links between pages to the same language', () => {
    const a = '<a href="/b/">h</a><a href="/b/app/#/plany">p</a><a href="/b/img/x.png">i</a>'
      + '<a href="/b/projekt/?q=1">q</a><a href="/b/#metoda">m</a>';
    expect(localizeLinks(a, 'en', '/b/')).toBe('<a href="/b/en/">h</a>'
      + '<a href="/b/en/app/#/plany">p</a><a href="/b/img/x.png">i</a>'
      + '<a href="/b/en/projekt/?q=1">q</a><a href="/b/en/#metoda">m</a>');
    expect(localizeLinks(a, 'cs', '/b/')).toBe(a);
  });

  it('renders the switchers, marks an unextracted mirror Czech, and enters at the root', () => {
    expect(fillSwitch(`x${switchMark('bar')}y`, 'app/', 'en', '/b/'))
      .toContain('href="/b/app/" hreflang="cs"');
    expect(EXTRACTED_PAGES).toEqual(['app/']);
    expect(markUnextracted('<body class="a">', '', 'en')).toBe('<body lang="cs" class="a">');
    expect(markUnextracted('<body class="a">', 'app/', 'en')).toBe('<body class="a">');
    expect(markUnextracted('<body class="a">', '', 'cs')).toBe('<body class="a">');
    const entry = withEntry('<meta charset="utf-8">', '', 'cs', '/b/');
    expect(entry).toContain(`<script>${entryScript('/b/')}</script>`);
    expect(withEntry('<meta charset="utf-8">', '', 'en', '/b/')).not.toContain('<script>');
    expect(withEntry('<meta charset="utf-8">', 'app/', 'cs', '/b/')).not.toContain('<script>');
  });

  it('makes the app\'s shell Czech at app/ and English at en/app/', () => {
    const cs = localizePage(app, '/app/index.html', '/');
    const en = localizePage(app, '/en/app/index.html', '/');
    for (const page of [cs, en]) {
      expect(page).not.toContain('{{t:');
      expect(page).not.toContain('<!--i18n:');
      expect(page.match(/rel="alternate" hreflang=/g)).toHaveLength(3);
    }
    expect(cs).toContain('<html lang="cs"');
    expect(cs).toContain('Přeskočit na obsah');
    expect(cs).toContain('<meta property="og:locale" content="cs_CZ">');
    expect(cs).toContain('data-testid="lang-bar"');
    expect(cs).toContain('href="/en/app/"');
    expect(en).toContain('<html lang="en"');
    expect(en).toContain('<title>Prismatic BoxER: a training journal with a camera</title>');
    expect(en).toContain('Skip to content');
    expect(en).toContain('href="/app/" hreflang="cs" title="Čeština"');
    expect(en).toContain(`<link rel="alternate" hreflang="en" href="${SITE_URL}en/app/">`);
    expect(en).not.toMatch(/Přeskočit|Zapnout kameru/);
    expect(en).not.toMatch(/<body[^>]* lang=/);
  });

  it('gives the landing its head and entry in Czech, and its English mirror its own', () => {
    const source = readFileSync('index.html', 'utf8');
    const landing = fillLanding(source, '/');
    const cs = localizePage(landing, '/index.html', '/');
    const en = localizePage(landing, '/en/index.html', '/');
    expect(cs).toContain(`<link rel="canonical" href="${SITE_URL}">`);
    expect(cs).toContain('<script>(function(w)');
    expect(cs).toContain('data-testid="lang-item"');
    expect(en).toContain(`<link rel="canonical" href="${SITE_URL}en/">`);
    expect(en).toContain('<body lang="cs"');
    expect(en).not.toContain('<script>(function(w)');
    expect(en).toContain('href="/en/app/');
    expect(en).not.toMatch(/href="\/app\//);
  });

  it('writes the mirrors of the pages that exist, and the plugin localises by address', () => {
    const root = mkdtempSync(join(tmpdir(), 'boxer-mirrors-'));
    dirs.push(root);
    mkdirSync(join(root, 'app'));
    writeFileSync(join(root, 'index.html'), '<html lang="cs">root</html>');
    writeFileSync(join(root, 'app/index.html'), '<html lang="cs">app</html>');
    expect(writeMirrors(root))
      .toEqual({ 'en-main': 'en/index.html', 'en-app': 'en/app/index.html' });
    expect(readFileSync(join(root, 'en/app/index.html'), 'utf8'))
      .toBe('<html lang="cs">app</html>');
    writeFileSync(join(root, 'app/index.html'), '<html lang="cs">app 2</html>');
    writeMirrors(root);
    expect(readFileSync(join(root, 'en/app/index.html'), 'utf8')).toContain('app 2');
    const plugin = i18nHtml();
    plugin.configResolved({ base: '/b/' });
    const out = plugin.transformIndexHtml.handler('<html lang="cs"><head></head>'
      + '<a href="/b/app/">a</a>', { path: '/en/app/index.html' });
    expect(out).toContain('<html lang="en">');
    expect(out).toContain('href="/b/en/app/"');
  });
});
