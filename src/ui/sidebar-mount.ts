// The subgroups of the sidebar (src/ui/sidebar.ts) as Flowbite collapses: the DOM half of the
// component, apart so that the markup can be tested without a browser.

import { Collapse } from 'flowbite';
import { fold } from './sidebar';

/** Turns the subgroups' buttons into Flowbite collapses and remembers what the reader folds. */
export function mountSubgroups(nav: HTMLElement): void {
  for (const button of nav.querySelectorAll<HTMLButtonElement>('button[aria-controls]')) {
    const list = document.getElementById(button.getAttribute('aria-controls')!);
    if (!list) continue;
    // A new drawing replaces the instance of the one before (the same id).
    new Collapse(list, button, {}, { id: list.id, override: true });
    const sub = button.closest<HTMLElement>('[data-sub]')!.dataset.sub!;
    button.addEventListener('click', () => fold(sub,
      button.getAttribute('aria-expanded') !== 'true'));
  }
}
