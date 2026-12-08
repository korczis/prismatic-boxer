import {
  choiceOf, rememberChoice, resolve, storedChoice, themeById, type Theme, type ThemeChoice,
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

/** The choice in force on this page: the address's over the stored one. */
export const currentChoice = (): ThemeChoice =>
  choiceOf(storedChoice(localStorage), location.search);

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
