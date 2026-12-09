import { esc, icon } from './dom';

/**
 * The frame of a chart or a moving figure ([data-frame]) that fills the viewport and comes back:
 * one button, one Escape, the same on every page. The chart inside ([data-chart]) grows with its
 * box (ecInit watches its size).
 */

export const MAX = 'viz-max';

/** The frame's button; `on` when the frame is redrawn while it fills the viewport. */
export const maxButton = (id: string, title = '', on = false,
  what = 'graf'): string => `<button type="button"
  class="glove inline-flex shrink-0 items-center justify-center rounded-lg text-gray-500
  hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700" data-viz-max aria-pressed="${on}"
  aria-label="${esc(`Zvětšit ${what} ${title}`.trim())} (Esc vrátí)" data-testid="max-${esc(id)}">${
    icon('expand', 'h-5 w-5')}</button>`;

function setMax(frame: HTMLElement, on: boolean) {
  frame.classList.toggle(MAX, on);
  const button = frame.querySelector<HTMLElement>('[data-viz-max]')!;
  button.setAttribute('aria-pressed', String(on));
  button.focus();
}

/** Wires every frame under `root` (or `root` itself), those drawn later too; `changed` hears of
 *  each change. Returns the way to unwire them. */
export function maximisable(root: HTMLElement, changed?: (on: boolean) => void): () => void {
  const onClick = (ev: Event) => {
    const frame = (ev.target as Element).closest('[data-viz-max]')
      ?.closest<HTMLElement>('[data-frame]');
    if (!frame) return;
    setMax(frame, !frame.classList.contains(MAX));
    changed?.(frame.classList.contains(MAX));
  };
  // Before the page's own Escape: a chart over a maximised stage closes first, alone.
  const onKey = (ev: KeyboardEvent) => {
    // A dialog over the frame takes its Escape for itself.
    if (ev.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    const button = root.querySelector(`.${MAX}:not([hidden]) [data-viz-max]`);
    if (!button) return;
    ev.stopPropagation();
    setMax(button.closest<HTMLElement>('[data-frame]')!, false);
    changed?.(false);
  };
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey, true);
  return () => {
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey, true);
  };
}
