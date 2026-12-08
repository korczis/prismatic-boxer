// The app's navigation as one component (rule project.sidebar-derived): the sidebar and the phone's
// sheet Víc are drawn from the route table (src/ui/routes.ts) and nothing else. Every group is a
// heading and a list, every place one item with its icon and its badge, a subgroup one Flowbite
// collapse with aria-expanded. Flowbite Pro's application-shell sidebar is the model: items
// `p-2 rounded-lg` with a gray hover and the hover held on for the page shown, counts in a round
// badge, the groups apart by a rule.

import { t, translate } from '../i18n/t';
import { esc, icon } from './dom';
import type { Badge, Place } from './places';
import { GROUP_IDS, GROUPS, SUBGROUPS, type SubgroupId } from './routes';

/** One item of the sidebar, a link or a subgroup's button: a thumb's height (44 px). */
export const ITEM = 'group flex min-h-11 w-full items-center rounded-lg p-2 text-base '
  + 'font-medium text-gray-900 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700';
const ACTIVE = 'bg-gray-100 dark:bg-gray-700';
const iconClass = (on: boolean): string => `h-6 w-6 shrink-0 transition duration-75 ${on
  ? 'text-gray-900 dark:text-white'
  : 'text-gray-500 group-hover:text-gray-900 dark:text-gray-400 dark:group-hover:text-white'}`;

/** A place's name in test ids: `side-slovnik`, `more-slovnik`. */
export const slug = (p: Pick<Place, 'path'>): string => p.path.slice(1) || 'home';

/** The badge of a place: a count, read in full by a screen reader, or `new`. */
export function badgeHtml(b: Badge | null): string {
  if (b === null) return '';
  if (b === 'new') {
    return '<span data-badge="new" class="ms-3 inline-flex shrink-0 items-center rounded-full '
      + 'bg-primary-100 px-2 py-0.5 text-xs font-medium text-primary-900 dark:bg-primary-900 '
      + `dark:text-primary-200">${esc(t('shell.badgeNew'))}</span>`;
  }
  return `<span data-badge="${b}" class="ms-3 inline-flex h-5 min-w-5 shrink-0 items-center `
    + 'justify-center rounded-full bg-gray-200 px-1.5 text-xs font-medium text-gray-800 '
    + `dark:bg-gray-600 dark:text-gray-100"><span aria-hidden="true">${b}</span><span `
    + `class="sr-only">${esc(t('shell.badgeCount', { n: b }))}</span></span>`;
}

/** A place's badge; one that cannot be read is no badge, and the navigation is drawn all the
 *  same. */
export function badgeOf(p: Pick<Place, 'badge'>): Badge | null {
  try {
    return p.badge();
  } catch {
    return null;
  }
}

/** One place in the sidebar; `nested` under a subgroup's button. */
export function sideItem(p: Place, active: string, nested = false): string {
  const on = p.path === active;
  return `<li><a href="#${p.path}" data-testid="side-${slug(p)}" data-item class="${ITEM}${
    nested ? ' ps-6' : ''}${on ? ` ${ACTIVE}` : ''}"${on ? ' aria-current="page"' : ''}>${
    icon(p.icon, iconClass(on))}<span data-label class="ms-3 flex-1 whitespace-nowrap">${
    esc(p.label)}</span>${badgeHtml(badgeOf(p))}</a></li>`;
}

/** Subgroups folded by the reader, kept between visits. Open unless folded: the places stay one
 *  tap away, and a subgroup holding the page shown is always open. */
const FOLDED_KEY = 'boxer.sidebar.folded.v1';
function folded(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
export function fold(sub: string, shut: boolean): void {
  const set = folded();
  if (shut) set.add(sub);
  else set.delete(sub);
  try {
    localStorage.setItem(FOLDED_KEY, JSON.stringify([...set]));
  } catch {
    // Storage blocked: the choice holds for the page.
  }
}

/** A subgroup: Flowbite's collapsible item, its places nested under it. */
export function sideSubgroup(sub: SubgroupId, places: Place[], active: string,
  shut: ReadonlySet<string> = new Set()): string {
  const id = `side-sub-${sub}`;
  const open = places.some((p) => p.path === active) || !shut.has(sub);
  return `<li data-sub="${sub}"><button type="button" data-testid="${id}" data-item `
    + `aria-controls="${id}-list" aria-expanded="${open}" class="${ITEM}">`
    + `${icon(SUBGROUPS[sub].icon, iconClass(false))}<span data-label class="ms-3 flex-1 `
    + `whitespace-nowrap text-left">${esc(translate(`shell.sub.${sub}`))}</span>`
    + `${icon('chevron', 'h-5 w-5 shrink-0 text-gray-500 transition-transform '
      + 'group-aria-expanded:rotate-90 dark:text-gray-400')}</button>`
    + `<ul id="${id}-list" class="${open ? '' : 'hidden '}mt-1 space-y-1">`
    + `${places.map((p) => sideItem(p, active, true)).join('')}</ul></li>`;
}

/** A group's places in the table's order, a subgroup in the place of its first member. */
function itemsOf(places: Place[], active: string, shut: ReadonlySet<string>): string {
  const done = new Set<string>();
  return places.map((p) => {
    if (!p.sub) return sideItem(p, active);
    if (done.has(p.sub)) return '';
    done.add(p.sub);
    return sideSubgroup(p.sub, places.filter((q) => q.sub === p.sub), active, shut);
  }).join('');
}

/** A group's heading, named by the catalogue's `shell.group.<id>`. */
const heading = (g: number, prefix: string): string => `<p id="${prefix}-group-${GROUP_IDS[g]}" `
  + `data-testid="${prefix}-group-${GROUP_IDS[g]}" class="mb-2 px-2 text-xs font-semibold `
  + `tracking-wide text-gray-500 uppercase dark:text-gray-400">${esc(
    translate(`shell.group.${GROUP_IDS[g]}`))}</p>`;

/** The places of each group that `keep` keeps, the empty groups left out. */
const groupsOf = (places: readonly Place[], keep: (p: Place) => boolean) => Array.from(
  { length: GROUPS }, (_, g) => ({ g, places: places.filter((p) => p.group === g && keep(p)) }))
  .filter((x) => x.places.length);

/** The whole sidebar: every group the same, a heading and a list, a rule between two. */
export function sideNav(places: readonly Place[], active: string,
  shut: ReadonlySet<string> = folded()): string {
  return groupsOf(places, () => true).map(({ g, places: ps }, i) => `<div data-group="${g}" `
    + `class="${i ? 'mt-4 border-t border-gray-200 pt-4 dark:border-gray-700' : ''}">`
    + `${heading(g, 'side')}<ul aria-labelledby="side-group-${GROUP_IDS[g]}" class="space-y-1">`
    + `${itemsOf(ps, active, shut)}</ul></div>`).join('');
}

/** The phone's sheet Víc: the same groups and headings, each place a tile with its icon and
 *  badge; the bottom bar's places are not repeated. */
export function sheetNav(places: readonly Place[], active: string): string {
  return groupsOf(places, (p) => !p.tab).map(({ g, places: ps }, i) => `<div data-group="${g}" `
    + `class="${i ? 'mt-3 border-t border-gray-200 pt-3 dark:border-gray-600' : ''}">`
    + `${heading(g, 'more')}<ul aria-labelledby="more-group-${GROUP_IDS[g]}" `
    + 'class="grid grid-cols-3 gap-2">'
    + ps.map((p) => {
      const on = p.path === active;
      return `<li><a href="#${p.path}" data-testid="more-${slug(p)}" data-item class="relative `
        + 'flex min-h-20 flex-col items-center justify-center rounded-lg px-1 py-2 text-center '
        + 'text-sm font-medium text-gray-900 hover:bg-gray-100 dark:text-white '
        + `dark:hover:bg-gray-600 ${on ? 'bg-gray-200 dark:bg-gray-600'
          : 'bg-gray-50 dark:bg-gray-700'}"${on ? ' aria-current="page"' : ''}>`
        + `${icon(p.icon, 'mb-1 h-6 w-6 text-gray-500 dark:text-gray-300')}<span data-label>`
        + `${esc(p.label)}</span>${badgeHtml(badgeOf(p)).replace('ms-3', 'mt-1')}</a></li>`;
    }).join('') + '</ul></div>').join('');
}
