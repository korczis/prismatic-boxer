import Alpine from 'alpinejs';
import { applyChoice, currentChoice } from '../theme/dom';
import { tr } from '../i18n/pair';
import {
  DEFAULT_THEME, nextChoice, SWITCH_LABEL, SYSTEM, SYSTEM_LABEL, themeById, type ThemeChoice,
} from '../theme/themes';

/** Alpine stores for the shell's reactive state: the theme and the toasts. */
export interface Toast {
  id: number;
  text: string;
  action?: string;
  run?: () => void;
}

/** The switch's label: the theme shown, and the one a press goes to (lower case inside it). */
export function themeLabel(choice: ThemeChoice): string {
  const name = (c: ThemeChoice) => tr(c === SYSTEM ? SYSTEM_LABEL : themeById(c)!.label)
    .toLowerCase();
  return tr(SWITCH_LABEL).replace('{now}', name(choice))
    .replace('{next}', name(nextChoice(choice)));
}

/** The app's theme state; the themes themselves are the registry's (src/theme/themes.ts). */
export const theme = {
  choice: DEFAULT_THEME as ThemeChoice,
  id: DEFAULT_THEME as string,
  dark: true,
  label: themeLabel(DEFAULT_THEME),
  init(): void {
    this.set(currentChoice(), false);
  },
  set(c: ThemeChoice, persist = true): void {
    const t = applyChoice(c, persist);
    this.choice = c;
    this.id = t.id;
    this.dark = t.dark;
    this.label = themeLabel(c);
  },
  cycle(): void {
    this.set(nextChoice(this.choice));
  },
};

let seq = 0;
export const toasts = {
  items: [] as Toast[],
  show(text: string, opts: { action?: string; run?: () => void; ms?: number } = {}): number {
    const id = ++seq;
    this.items.push({ id, text, action: opts.action, run: opts.run });
    // 0 stays until it is answered or closed.
    if (opts.ms !== 0) setTimeout(() => this.dismiss(id), opts.ms ?? 6000);
    return id;
  },
  dismiss(id: number): void {
    this.items = this.items.filter((t) => t.id !== id);
  },
  act(id: number): void {
    this.items.find((t) => t.id === id)?.run?.();
    this.dismiss(id);
  },
};

export function startAlpine(): { theme: typeof theme; toasts: typeof toasts } {
  Alpine.store('theme', theme);
  Alpine.store('toasts', toasts);
  Alpine.start();
  const t = Alpine.store('theme') as typeof theme;
  t.init();
  return { theme: t, toasts: Alpine.store('toasts') as typeof toasts };
}

/** The reactive toast store (Alpine's proxy once started). */
export function toast(text: string, opts: { action?: string; run?: () => void; ms?: number } = {}) {
  return (Alpine.store('toasts') as typeof toasts).show(text, opts);
}

export function dismissToast(id: number) {
  (Alpine.store('toasts') as typeof toasts).dismiss(id);
}
