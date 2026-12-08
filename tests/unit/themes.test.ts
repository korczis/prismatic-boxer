import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { withThemes, THEME_MARK, themeHtml } from '../../src/theme/plugin';
import {
  choiceOf, DEFAULT_THEME, isChoice, LIME, nextChoice, prePaintScript, rememberChoice, resolve,
  storedChoice, SYSTEM, THEME_KEY, themeById, themeCss, themeErrors, THEMES, type Theme,
} from '../../src/theme/themes';

const PAGES = ['index.html', 'app/index.html', 'projekt/index.html', 'embed/index.html'];

/** Runs the pre-paint script against a fake page and returns what it set. */
function prePaint(search: string, stored: string | null, prefersLight = false) {
  const store = new Map<string, string>(stored === null ? [] : [[THEME_KEY, stored]]);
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
      setItem: (k: string, v: string) => store.set(k, v),
    } },
    document,
    location: { search },
    URLSearchParams,
    matchMedia: () => ({ matches: prefersLight }),
  });
  return { dark: classes.has('dark'), theme: attrs.get('data-theme'), chrome: meta.content,
    stored: store.get(THEME_KEY) ?? null };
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
      chrome: themeById('ruzova')!.chrome, stored: 'ruzova' });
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
