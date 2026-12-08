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
 * The phone's drawers (the sidebar, the sheet Víc) are dialogs (Flowbite marks one aria-modal
 * while open): opening one takes focus to the current place in it, or to its first link, closing
 * it gives focus back to its button unless the page has already put focus elsewhere (a chosen
 * place focuses the content), and the button says whether the drawer is open. While it is open,
 * what lies `behind` it is inert, as aria-modal promises: Tab stays in the drawer.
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

/** Flowbite's own instance of a drawer, as far as the shell uses it. */
interface Drawer { hide(): void; isVisible(): boolean }

/** The phone's drawers by id, each with the test id of the button that opens it. */
export const DRAWERS = { sidebar: 'menu', more: 'tab-more' } as const;

/** Closes the open drawer, if any, and takes focus to the page. */
export function closeDrawers(main: HTMLElement): void {
  const fb = (window as unknown as { FlowbiteInstances?: {
    instanceExists(t: string, id: string): boolean; getInstance(t: string, id: string): Drawer;
  } }).FlowbiteInstances;
  for (const id of Object.keys(DRAWERS)) {
    // The first page is routed before Flowbite has made them.
    if (!fb?.instanceExists('Drawer', id)) continue;
    const drawer = fb.getInstance('Drawer', id);
    if (!drawer.isVisible()) continue;
    drawer.hide();
    // The drawer took the focus with it: the page has it now, once focusDrawer has seen the
    // drawer close and made the page reachable again.
    queueMicrotask(() => main.focus({ preventScroll: true }));
  }
}

/**
 * Closes a drawer where no new address does: its link to the page already shown changes nothing,
 * and a screen turned wide has no drawers, so an open one would leave the page inert under it.
 */
export function closeDrawersWith(main: HTMLElement): void {
  document.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-nav] [aria-current="page"]')) closeDrawers(main);
  });
  window.matchMedia('(min-width: 768px)').addEventListener('change', () => closeDrawers(main));
}

/** The skip link moves focus itself: following #main would be a route and leave the page. */
export function skipTo(link: HTMLElement, target: HTMLElement): void {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    target.focus();
  });
}
