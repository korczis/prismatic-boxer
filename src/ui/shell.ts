/**
 * Flowbite's drawer marks the sidebar aria-hidden whenever the drawer is closed. From md up the
 * same sidebar is on screen, so screen readers lost the navigation there; on a phone its links
 * stayed in the tab order while off screen. The sidebar is hidden exactly when it cannot be seen.
 * `pinned` is the width from which the page keeps it open (the app: Tailwind's md).
 */
export function keepSidebarHonest(sidebar: HTMLElement, pinned = 768): void {
  const wide = window.matchMedia(`(min-width: ${pinned}px)`);
  const sync = () => {
    const hidden = !wide.matches && sidebar.getAttribute('aria-modal') !== 'true';
    sidebar.inert = hidden;
    // Written only on a change: the observer would otherwise answer its own write for ever.
    if (hidden === (sidebar.getAttribute('aria-hidden') === 'true')) return;
    if (hidden) sidebar.setAttribute('aria-hidden', 'true');
    else sidebar.removeAttribute('aria-hidden');
  };
  new MutationObserver(sync).observe(sidebar, { attributeFilter: ['aria-hidden', 'aria-modal'] });
  wide.addEventListener('change', sync);
  sync();
}

/**
 * The phone's drawer is a dialog (Flowbite marks it aria-modal while open): opening it takes
 * focus to the current place in it, closing it gives focus back to the menu button unless the
 * page has already put focus elsewhere (a chosen place focuses the content), and the button says
 * whether the drawer is open. While it is open, what lies `behind` it is inert, as aria-modal
 * promises: Tab stays in the drawer.
 */
export function focusDrawer(
  sidebar: HTMLElement, toggle: HTMLElement, behind: Iterable<HTMLElement>,
): void {
  const rest = [...behind];
  let open = false;
  const sync = () => {
    const now = sidebar.getAttribute('aria-modal') === 'true';
    if (now === open) return;
    open = now;
    toggle.setAttribute('aria-expanded', String(open));
    // Read first: making the page inert takes the focus off it.
    const at = document.activeElement;
    for (const e of rest) e.inert = open;
    if (open) {
      (sidebar.querySelector<HTMLElement>('[aria-current="page"]')
        ?? sidebar.querySelector<HTMLElement>('a[href]'))?.focus();
    } else if (sidebar.contains(at) || at === document.body) {
      toggle.focus();
    }
  };
  new MutationObserver(sync).observe(sidebar, { attributeFilter: ['aria-modal'] });
  toggle.setAttribute('aria-expanded', 'false');
}

/** The skip link moves focus itself: following #main would be a route and leave the page. */
export function skipTo(link: HTMLElement, target: HTMLElement): void {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    target.focus();
  });
}
