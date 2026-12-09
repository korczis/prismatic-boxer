import {
  addressWithout, choiceOf, isChoice, rememberChoice, resolve, storedChoice, THEME_PARAM,
  themeById, type Theme, type ThemeChoice,
} from './themes';

/**
 * The themes in the page: which one is in force, and switching to another. Every switch goes
 * through applyChoice(), which sets what the head's script sets before the first paint (the
 * `dark` class, `data-theme`, the chrome colour), remembers the choice on this device and tells
 * the page: `dark-mode` (detail: dark or not) for the charts that listen, `boxer-theme` (detail:
 * the theme's id) for everything else.
 */

/** The theme the page shows now, read from <html>: its `data-theme`, unless the `dark` class
 *  was switched without it (a test judging the other side), when the class decides. */
export function currentTheme(root: HTMLElement = document.documentElement): Theme {
  const named = themeById(root.dataset?.theme ?? '');
  const dark = root.classList.contains('dark');
  return named && named.dark === dark ? named : themeById(dark ? 'dark' : 'light')!;
}

/**
 * The choice in force on this page. The address's `?theme=` is honoured once: remembered, then
 * taken out of the address, so the stored choice decides every later load (the head's script
 * does the same before the first paint; this covers a page that kept the parameter).
 */
export function currentChoice(): ThemeChoice {
  const q = new URLSearchParams(location.search);
  if (!q.has(THEME_PARAM)) return choiceOf(storedChoice(localStorage));
  const asked = q.get(THEME_PARAM);
  try {
    if (isChoice(asked)) rememberChoice(asked, localStorage);
    history.replaceState(history.state, '', addressWithout(location));
  } catch {
    // A device that cannot remember keeps the parameter, and with it the theme it asked for.
  }
  return isChoice(asked) ? asked : choiceOf(storedChoice(localStorage));
}

const prefersLight = () => matchMedia('(prefers-color-scheme: light)').matches;

/** Shows the theme `choice` resolves to; remembers the choice unless `persist` is false. */
export function applyChoice(choice: ThemeChoice, persist = true): Theme {
  const t = resolve(choice, prefersLight());
  const root = document.documentElement;
  root.classList.toggle('dark', t.dark);
  root.dataset.theme = t.id;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = t.chrome;
  if (persist) rememberChoice(choice, localStorage);
  window.dispatchEvent(new CustomEvent('dark-mode', { detail: t.dark }));
  window.dispatchEvent(new CustomEvent('boxer-theme', { detail: t.id }));
  return t;
}
