import Alpine from 'alpinejs';

/** Alpine stores for the shell's reactive state: the theme and the toasts. */
export interface Toast {
  id: number;
  text: string;
  action?: string;
  run?: () => void;
}

type ThemeChoice = 'dark' | 'light' | 'system';

const THEME_LABEL: Record<ThemeChoice, string> = {
  dark: 'Motiv: tmavý (přepnout na světlý)',
  light: 'Motiv: světlý (přepnout na systémový)',
  system: 'Motiv: podle systému (přepnout na tmavý)',
};

export const theme = {
  choice: 'dark' as ThemeChoice,
  dark: true,
  label: THEME_LABEL.dark,
  init(): void {
    const t = localStorage.getItem('color-theme');
    this.set(t === 'light' || t === 'system' ? t : 'dark', false);
  },
  set(c: ThemeChoice, persist = true): void {
    this.choice = c;
    const sys = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    this.dark = c === 'dark' || (c === 'system' && sys === 'dark');
    this.label = THEME_LABEL[c];
    document.documentElement.classList.toggle('dark', this.dark);
    if (persist) localStorage.setItem('color-theme', c);
    window.dispatchEvent(new CustomEvent('dark-mode', { detail: this.dark }));
  },
  cycle(): void {
    this.set(this.choice === 'dark' ? 'light' : this.choice === 'light' ? 'system' : 'dark');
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
