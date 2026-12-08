import { tr, type Lang, type LocalizedText } from '../i18n/pair';

/**
 * The themes, as data: the one place that says what dark, light and Růžová are. Every surface
 * reads this registry: the pages' head (the colour overrides and the script that picks a theme
 * before the first paint, written by src/theme/plugin.ts), the app's theme store and Settings, the
 * landing's switch, the ECharts tokens (src/ui/charts.ts, src/landing/vitals.ts), the 3D
 * skeleton's accent (src/viz3d/stage.ts) and, through the overridden colour families, the living
 * background (src/ambient reads the stylesheet's tokens). No DOM here, so Node reads it too.
 */

/** A Tailwind colour family, 50 to 950 where it has them. */
export type Shade = '50' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900'
  | '950';
export type Family = Partial<Record<Shade, string>>;

/** The ECharts tokens of a theme: text, axes, the card behind a chart, the accent and the
 *  validated 8-slot categorical palette. */
export interface ChartTokens {
  ink: string;
  muted: string;
  grid: string;
  surface: string;
  accent: string;
  palette: readonly string[];
}

export interface Theme {
  id: string;
  /** Its name in Settings and on the switch. */
  label: LocalizedText;
  /** Uses Tailwind's dark variant (the `dark` class on <html>). */
  dark: boolean;
  /** The browser's chrome colour (<meta name="theme-color">). */
  chrome: string;
  /** Colour families that replace the stylesheet's own (src/styles.css @theme) in this theme. */
  colors: Partial<Record<'primary' | 'gray', Family>>;
  chart: ChartTokens;
  /** The 3D skeleton's highlight: the joints and bones a page is about. */
  skeleton: { accent: string };
  /** Its picture on a one-button switch, which shows the theme a press goes to. */
  icon: ThemeIcon;
}

/** The pictures a switch can show for a theme (the landing draws them, src/landing/render.ts). */
export const THEME_ICONS = ['moon', 'sun', 'heart'] as const;
export type ThemeIcon = (typeof THEME_ICONS)[number];

/** The validated categorical palettes (dataviz), one for dark surfaces and one for light. */
const PALETTE = {
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767'],
  light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
} as const;

/** BoxER's own accent, lime: the stylesheet's @theme primary (a unit test holds the two equal). */
export const LIME: Family = {
  50: '#fbfee7', 100: '#f5fccb', 200: '#ebf99c', 300: '#e2f86b', 400: '#d9f63f',
  500: '#c0dd1f', 600: '#97ae14', 700: '#5f6e10', 800: '#515e12', 900: '#4b5718',
};

/** Pink for Růžová: Tailwind's pink family. */
const PINK: Family = {
  50: '#fdf2f8', 100: '#fce7f3', 200: '#fbcfe8', 300: '#f9a8d4', 400: '#f472b6',
  500: '#ec4899', 600: '#db2777', 700: '#be185d', 800: '#9d174d', 900: '#831843',
};

export const THEMES: readonly Theme[] = [
  {
    id: 'dark',
    label: { cs: 'Tmavý', en: 'Dark' },
    dark: true,
    chrome: '#111312',
    colors: {},
    chart: {
      ink: '#e5e7e6', muted: '#9ca29e', grid: '#2f3431', surface: '#1c1f1d', accent: LIME[400]!,
      palette: PALETTE.dark,
    },
    skeleton: { accent: LIME[400]! },
    icon: 'moon',
  },
  {
    id: 'light',
    label: { cs: 'Světlý', en: 'Light' },
    dark: false,
    chrome: '#f9fafa',
    colors: {},
    chart: {
      ink: '#1c1f1d', muted: '#6b716d', grid: '#e5e7e6', surface: '#ffffff', accent: '#728414',
      palette: PALETTE.light,
    },
    skeleton: { accent: LIME[400]! },
    icon: 'sun',
  },
  {
    id: 'ruzova',
    label: { cs: 'Růžová', en: 'Pink' },
    dark: false,
    chrome: PINK[50]!,
    colors: {
      primary: PINK,
      // The page and the quiet surfaces take a blush; text and borders stay the neutral grays.
      gray: { 50: '#fdf6f9', 100: '#fbeef3' },
    },
    chart: {
      ink: '#1c1f1d', muted: '#6b716d', grid: '#f3dbe5', surface: '#ffffff', accent: PINK[700]!,
      palette: PALETTE.light,
    },
    skeleton: { accent: PINK[400]! },
    icon: 'heart',
  },
];

export type ThemeId = (typeof THEMES)[number]['id'];

/** What a person can choose: a theme, or whatever the system prefers (dark or light). */
export type ThemeChoice = string;

export const SYSTEM = 'system';
/** The system's choice, as Settings and the switch name it. */
export const SYSTEM_LABEL: LocalizedText = { cs: 'Podle systému', en: 'As the system' };
/** The app's one-button switch: the theme shown, and the one a press goes to. */
export const SWITCH_LABEL: LocalizedText = {
  cs: 'Motiv: {now} (přepnout: {next})', en: 'Theme: {now} (switch to: {next})',
};
/** BoxER is dark unless asked. */
export const DEFAULT_THEME = 'dark';
/** Where the choice is remembered on the device, and the address parameter that sets it. */
export const THEME_KEY = 'color-theme';
export const THEME_PARAM = 'theme';

export const themeById = (id: string): Theme | undefined => THEMES.find((t) => t.id === id);

/** The choice remembered on this device, if any. */
export const storedChoice = (s: Pick<Storage, 'getItem'>): string | null =>
  s.getItem(THEME_KEY);

/** Remembers a choice on this device. */
export function rememberChoice(c: ThemeChoice, s: Pick<Storage, 'setItem'>): void {
  s.setItem(THEME_KEY, c);
}

/** Whether `c` names a theme or the system's. */
export const isChoice = (c: unknown): c is ThemeChoice =>
  c === SYSTEM || (typeof c === 'string' && !!themeById(c));

/**
 * The address without its `?theme=`: the path, every other parameter and the hash kept. A page
 * honours the parameter once, remembers it, then puts this address in place of its own
 * (history.replaceState), so a later choice is not undone by a reload.
 */
export function addressWithout(loc: Pick<Location, 'pathname' | 'search' | 'hash'>): string {
  const q = new URLSearchParams(loc.search);
  q.delete(THEME_PARAM);
  const rest = q.toString();
  return `${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash}`;
}

/** The choice in force: the address's (`?theme=`) over the stored one, else the default. */
export function choiceOf(stored: string | null, search = ''): ThemeChoice {
  const asked = new URLSearchParams(search).get(THEME_PARAM);
  if (isChoice(asked)) return asked;
  return isChoice(stored) ? stored : DEFAULT_THEME;
}

/** The theme a choice resolves to; the system's is dark or light. */
export function resolve(choice: ThemeChoice, prefersLight: boolean): Theme {
  if (choice === SYSTEM) return themeById(prefersLight ? 'light' : 'dark')!;
  return themeById(choice) ?? themeById(DEFAULT_THEME)!;
}

/** The choice after `c` on a one-button switch: every theme in order, then the system's. */
export function nextChoice(c: ThemeChoice, withSystem = true): ThemeChoice {
  const order = [...THEMES.map((t) => t.id), ...withSystem ? [SYSTEM] : []];
  return order[(order.indexOf(c) + 1) % order.length];
}

/**
 * A one-button switch's accessible name: the theme shown and the one a press goes to, from the
 * registry's names (lower case inside the sentence). `withSystem` is false on the landing's switch,
 * which cycles the themes only.
 */
export function switchLabel(c: ThemeChoice, withSystem = true, lang?: Lang): string {
  const name = (x: ThemeChoice) => tr(x === SYSTEM ? SYSTEM_LABEL : themeById(x)!.label, lang)
    .toLowerCase();
  return tr(SWITCH_LABEL, lang).replace('{now}', name(c))
    .replace('{next}', name(nextChoice(c, withSystem)));
}

/** The picture a one-button switch shows while `c` is in force: the next theme's. */
export function switchIcon(c: ThemeChoice, withSystem = false): ThemeIcon {
  const next = nextChoice(c, withSystem);
  return (themeById(next) ?? themeById(DEFAULT_THEME)!).icon;
}

/** Every reason a theme is not complete; empty when it is. */
export function themeErrors(t: Theme): string[] {
  const hex = /^#[0-9a-f]{6}$/i;
  const out: string[] = [];
  const colour = (where: string, v: unknown) => {
    if (typeof v !== 'string' || !hex.test(v)) {
      out.push(`${t.id}: ${where} is not a #rrggbb colour`);
    }
  };
  colour('chrome', t.chrome);
  for (const [k, v] of Object.entries(t.chart)) {
    if (k === 'palette') {
      if (!Array.isArray(v) || v.length !== 8) out.push(`${t.id}: chart.palette needs 8 slots`);
      else v.forEach((c, i) => colour(`chart.palette[${i}]`, c));
    } else colour(`chart.${k}`, v);
  }
  colour('skeleton.accent', t.skeleton?.accent);
  if (!THEME_ICONS.includes(t.icon)) out.push(`${t.id}: icon is not one of ${THEME_ICONS}`);
  const primary = t.colors.primary;
  if (primary) {
    for (const s of Object.keys(LIME) as Shade[]) colour(`colors.primary.${s}`, primary[s]);
  }
  for (const [name, fam] of Object.entries(t.colors)) {
    for (const [s, v] of Object.entries(fam ?? {})) colour(`colors.${name}.${s}`, v);
  }
  return out;
}

/** The stylesheet that puts each theme's colour families over the stylesheet's own: Tailwind's
 *  utilities read `var(--color-…)`, so every class of a family follows. */
export function themeCss(themes: readonly Theme[] = THEMES): string {
  return themes.filter((t) => Object.keys(t.colors).length).map((t) => {
    const vars = Object.entries(t.colors).flatMap(([name, fam]) => Object.entries(fam ?? {})
      .map(([s, v]) => `--color-${name}-${s}:${v}`));
    return `:root[data-theme="${t.id}"]{${vars.join(';')}}`;
  }).join('');
}

/**
 * The script each page runs in its head, before the first paint: it reads the choice (the
 * address's, which it then remembers and takes out of the address, or the stored one), resolves
 * it and sets the `dark` class, `data-theme` and the browser's chrome colour. The parameter stays
 * in the address only when the device cannot remember it. Written from the registry, never by
 * hand; the address it leaves is addressWithout()'s.
 */
export function prePaintScript(themes: readonly Theme[] = THEMES): string {
  const table = Object.fromEntries(themes.map((t) => [t.id, [t.dark ? 1 : 0, t.chrome]]));
  return `(function(){var T=${JSON.stringify(table)},K=${JSON.stringify(THEME_KEY)},`
    + `S=${JSON.stringify(SYSTEM)},c=null;`
    + `P=${JSON.stringify(THEME_PARAM)};`
    + 'try{var Q=new URLSearchParams(location.search);c=Q.get(P);'
    + 'var L=window.localStorage;if(c&&(T[c]||c===S))L.setItem(K,c);else c=L.getItem(K);'
    + 'if(Q.has(P)){Q.delete(P);var q=Q.toString();history.replaceState(history.state,"",'
    + 'location.pathname+(q?"?"+q:"")+location.hash);}}'
    + 'catch(e){}'
    + `if(!(c&&(T[c]||c===S)))c=${JSON.stringify(DEFAULT_THEME)};`
    + 'if(c===S)c=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";'
    + 'var d=document.documentElement;d.classList.toggle("dark",!!T[c][0]);'
    + 'd.setAttribute("data-theme",c);'
    + 'var m=document.querySelector(\'meta[name="theme-color"]\');if(m)m.content=T[c][1];})();';
}
