import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentChoice } from '../../src/theme/dom';
import { withThemes, THEME_MARK, themeHtml } from '../../src/theme/plugin';
import {
  addressWithout, choiceOf, DEFAULT_THEME, isChoice, LIME, nextChoice, prePaintScript, rememberChoice, resolve,
  storedChoice, switchIcon, switchLabel, SYSTEM, THEME_ICONS, THEME_KEY, themeById, themeCss,
  themeErrors, THEMES, type Theme,
} from '../../src/theme/themes';

const PAGES = ['index.html', 'app/index.html', 'projekt/index.html', 'embed/index.html'];

/** Runs the pre-paint script against a fake page and returns what it set. */
function prePaint(search: string, stored: string | null, prefersLight = false,
  where: { pathname?: string; hash?: string; storage?: boolean } = {}) {
  const store = new Map<string, string>(stored === null ? [] : [[THEME_KEY, stored]]);
  const replaced: string[] = [];
  const classes = new Set<string>();
  const attrs = new Map<string, string>();
  const meta = { content: '' };
  const document = {
    documentElement: {
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
      setAttribute: (k: string, v: string) => attrs.set(k, v),
    },
    querySelector: () => meta,
  };
  runInNewContext(prePaintScript(), {
    window: { localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (where.storage === false) throw new Error('SecurityError');
        store.set(k, v);
      },
    } },
    document,
    location: { search, pathname: where.pathname ?? '/app/', hash: where.hash ?? '' },
    history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => {
      replaced.push(url);
    } },
    URLSearchParams,
    matchMedia: () => ({ matches: prefersLight }),
  });
  return { dark: classes.has('dark'), theme: attrs.get('data-theme'), chrome: meta.content,
    stored: store.get(THEME_KEY) ?? null, replaced };
}

describe('the theme registry', () => {
  it('holds dark, light and Růžová, each complete', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['dark', 'light', 'ruzova']);
    for (const t of THEMES) expect(themeErrors(t), t.id).toEqual([]);
    expect(themeById('ruzova')!.label).toEqual({ cs: 'Růžová', en: 'Pink' });
    expect(themeById('ruzova')!.dark).toBe(false);
  });

  it('refuses a theme without a full primary family, chart tokens or a skeleton accent', () => {
    const good = themeById('ruzova')!;
    const bad: Theme = {
      ...good,
      chrome: 'pink',
      colors: { primary: { 50: '#ffffff' } },
      chart: { ...good.chart, palette: ['#000000'], ink: 'red' },
      skeleton: { accent: '' },
    };
    const errors = themeErrors(bad);
    expect(errors).toContain('ruzova: chrome is not a #rrggbb colour');
    expect(errors).toContain('ruzova: chart.palette needs 8 slots');
    expect(errors).toContain('ruzova: chart.ink is not a #rrggbb colour');
    expect(errors).toContain('ruzova: skeleton.accent is not a #rrggbb colour');
    expect(errors).toContain('ruzova: colors.primary.400 is not a #rrggbb colour');
    expect(themeErrors({ ...good, chart: { ...good.chart, palette: [...good.chart.palette.slice(0,
      7), 'x'] } })).toEqual(['ruzova: chart.palette[7] is not a #rrggbb colour']);
  });

  it('keeps BoxER\'s lime equal to the stylesheet\'s own primary', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    for (const [shade, hex] of Object.entries(LIME)) {
      expect(css, shade).toContain(`--color-primary-${shade}: ${hex};`);
    }
  });

  it('writes each theme\'s colour families over the stylesheet\'s, and nothing for the others',
    () => {
      const css = themeCss();
      expect(css).toContain(':root[data-theme="ruzova"]{--color-primary-50:#fdf2f8');
      expect(css).toContain('--color-gray-50:#fdf6f9');
      expect(css).not.toContain('data-theme="dark"');
      expect(themeCss([])).toBe('');
    });

  it('takes the address\'s choice over the stored one, and falls back to dark', () => {
    expect(choiceOf(null)).toBe(DEFAULT_THEME);
    expect(choiceOf('light')).toBe('light');
    expect(choiceOf('light', '?theme=ruzova')).toBe('ruzova');
    expect(choiceOf('light', '?theme=nope')).toBe('light');
    expect(choiceOf('nope', '')).toBe('dark');
    expect(choiceOf(null, '?theme=system')).toBe(SYSTEM);
    expect(isChoice(3)).toBe(false);
  });

  it('resolves the system to dark or light and an unknown theme to the default', () => {
    expect(resolve(SYSTEM, true).id).toBe('light');
    expect(resolve(SYSTEM, false).id).toBe('dark');
    expect(resolve('ruzova', false).id).toBe('ruzova');
    expect(resolve('nope', true).id).toBe('dark');
  });

  it('cycles every theme, then the system, on the app\'s switch', () => {
    expect(nextChoice('dark')).toBe('light');
    expect(nextChoice('light')).toBe('ruzova');
    expect(nextChoice('ruzova')).toBe(SYSTEM);
    expect(nextChoice(SYSTEM)).toBe('dark');
    expect(nextChoice('ruzova', false)).toBe('dark');
  });

  it('names a one-button switch and draws it from the registry: the next theme\'s name and icon',
    () => {
      expect(switchLabel('dark', false, 'cs')).toBe('Motiv: tmavý (přepnout: světlý)');
      expect(switchLabel('light', false, 'cs')).toBe('Motiv: světlý (přepnout: růžová)');
      expect(switchLabel('ruzova', false, 'en')).toBe('Theme: pink (switch to: dark)');
      expect(switchLabel('ruzova', true, 'cs')).toBe('Motiv: růžová (přepnout: podle systému)');
      expect(THEMES.map((t) => switchIcon(t.id))).toEqual(['sun', 'heart', 'moon']);
      expect(switchIcon(SYSTEM)).toBe(themeById(DEFAULT_THEME)!.icon);
      for (const t of THEMES) expect(THEME_ICONS).toContain(t.icon);
      expect(themeErrors({ ...themeById('dark')!, icon: 'star' as never }))
        .toEqual([`dark: icon is not one of ${THEME_ICONS}`]);
    });

  it('remembers a choice under its key', () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => {
      store.set(k, v);
    } };
    expect(storedChoice(s)).toBeNull();
    rememberChoice('ruzova', s);
    expect(storedChoice(s)).toBe('ruzova');
  });
});

describe('the theme before the first paint', () => {
  it('opens a link\'s theme and remembers it', () => {
    expect(prePaint('?theme=ruzova', 'dark')).toEqual({ dark: false, theme: 'ruzova',
      chrome: themeById('ruzova')!.chrome, stored: 'ruzova', replaced: ['/app/'] });
  });

  it('honours the address once: takes it out, keeping the hash and every other parameter', () => {
    const r = prePaint('?a=1&theme=ruzova&b=2', 'dark', false, { hash: '#/po-porodu' });
    expect(r.replaced).toEqual(['/app/?a=1&b=2#/po-porodu']);
    expect(prePaint('?theme=ruzova', null, false, { hash: '#/po-porodu' }).replaced)
      .toEqual(['/app/#/po-porodu']);
    // A later choice survives the reload: the address no longer asks for a theme.
    expect(prePaint('', 'dark')).toMatchObject({ theme: 'dark', replaced: [] });
    // An unknown theme is taken out too, and the stored one stands.
    expect(prePaint('?theme=nope', 'light')).toMatchObject({ theme: 'light', replaced: ['/app/'] });
    // A device that cannot remember keeps the parameter, and shows the theme it asks for.
    expect(prePaint('?theme=ruzova', null, false, { storage: false }))
      .toMatchObject({ theme: 'ruzova', replaced: [] });
  });

  it('derives the address without the parameter', () => {
    expect(addressWithout({ pathname: '/app/', search: '?theme=ruzova', hash: '#/x' }))
      .toBe('/app/#/x');
    expect(addressWithout({ pathname: '/', search: '?day=1&theme=dark', hash: '' }))
      .toBe('/?day=1');
    expect(addressWithout({ pathname: '/', search: '', hash: '' })).toBe('/');
  });

  it('opens the stored theme, the system\'s, or dark', () => {
    expect(prePaint('', 'light')).toMatchObject({ dark: false, theme: 'light', stored: 'light' });
    expect(prePaint('', 'system', true)).toMatchObject({ dark: false, theme: 'light' });
    expect(prePaint('', 'system', false)).toMatchObject({ dark: true, theme: 'dark' });
    expect(prePaint('', null)).toMatchObject({ dark: true, theme: 'dark', stored: null });
    expect(prePaint('?theme=nope', 'nope')).toMatchObject({ dark: true, theme: 'dark' });
  });

  it('is written into every page\'s head, and a page without the mark is refused', () => {
    for (const page of PAGES) {
      const html = readFileSync(page, 'utf8');
      expect(html, page).toContain(THEME_MARK);
      const out = withThemes(html);
      expect(out).toContain('<style data-theme-tokens>:root[data-theme="ruzova"]');
      expect(out).toContain('<script data-theme-pre-paint>(function(){');
      expect(out).not.toContain(THEME_MARK);
    }
    expect(() => withThemes('<head></head>')).toThrow(/no <!--theme:head-->/);
    const plugin = themeHtml();
    expect(plugin.transformIndexHtml.order).toBe('pre');
    expect(plugin.transformIndexHtml.handler(THEME_MARK)).toContain('data-theme-tokens');
  });
});

describe('the choice a page reads', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A page at `search` with `stored` remembered; `replaced` collects history.replaceState. */
  function page(search: string, stored: string | null, storage = true) {
    const store = new Map<string, string>(stored === null ? [] : [[THEME_KEY, stored]]);
    const replaced: string[] = [];
    vi.stubGlobal('location', { pathname: '/app/', search, hash: '#/nastaveni' });
    vi.stubGlobal('history', { state: null, replaceState: (_s: unknown, _t: string, u: string) => {
      replaced.push(u);
    } });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (!storage) throw new Error('SecurityError');
        store.set(k, v);
      },
    });
    return { store, replaced };
  }

  it('honours the address once, remembers it and takes it out of the address', () => {
    const p = page('?theme=ruzova', 'dark');
    expect(currentChoice()).toBe('ruzova');
    expect(p.store.get(THEME_KEY)).toBe('ruzova');
    expect(p.replaced).toEqual(['/app/#/nastaveni']);
  });

  it('reads the stored choice when the address asks for none, or for an unknown one', () => {
    page('', null);
    expect(currentChoice()).toBe(DEFAULT_THEME);
    const p = page('', 'light');
    expect(currentChoice()).toBe('light');
    expect(p.replaced).toEqual([]);
    const q = page('?theme=nope', 'light');
    expect(currentChoice()).toBe('light');
    expect(q.replaced).toEqual(['/app/#/nastaveni']);
  });

  it('keeps the parameter, and its theme, on a device that cannot remember', () => {
    const p = page('?theme=ruzova', null, false);
    expect(currentChoice()).toBe('ruzova');
    expect(p.replaced).toEqual([]);
  });
});
