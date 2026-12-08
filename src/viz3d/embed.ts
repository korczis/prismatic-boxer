import 'flowbite';
import '../styles.css';
import { TECHNIQUES } from '../analysis/techniques';
import { esc } from '../ui/dom';
import { GROUP_TITLE } from '../ui/labels';
import { keepSidebarHonest } from '../ui/shell';
import { techniqueById } from './clip';
import { failNote, groupsOf } from './common';
import { mountSkeleton } from './index';
import { attributesOf, embedParams, specFromAttributes } from './spec';

/**
 * The embed page (embed/index.html): one skeleton filling the frame, its whole state in the
 * address, for an <iframe> on any site. Parameters are the attributes of <boxer-skeleton>
 * (docs/embedding.md), read from the query or, as in the app, from the hash. The sidebar lists
 * every technique of the table; each keeps the other parameters.
 */
const params = embedParams(location);
const { spec, errors } = specFromAttributes((n) => params.get(n));
spec.controls ??= 'full';
spec.technique ??= spec.sequence?.length || spec.trace ? undefined : 'jab';
const tech = spec.technique ? techniqueById(spec.technique) : undefined;
const name = tech ? `${tech.name} (${tech.en})` : '3D kostra';
document.querySelector('[data-testid="embed-title"]')!.textContent = `3D kostra: ${name}`;
document.querySelector('[data-testid="embed-name"]')!.textContent = name;
document.title = `${name} · 3D kostra · Prismatic BoxER`;
const main = document.getElementById('main')!;
if (errors.length) main.dataset.errors = errors.join('; ');

const open = document.querySelector<HTMLAnchorElement>('[data-testid="embed-open"]')!;
open.hash = `/laborator?${new URLSearchParams(attributesOf(spec)).toString()}`;

const list = document.querySelector('[data-testid="embed-techniques"]')!;
list.innerHTML = groupsOf().map((g) => `<li class="pt-2 text-sm
  font-semibold text-gray-500 dark:text-gray-400">${esc(GROUP_TITLE[g])}</li>${TECHNIQUES
  .filter((t) => t.group === g).map((t) => {
    const p = new URLSearchParams({ ...Object.fromEntries(params), technique: t.id });
    p.delete('sequence');
    p.delete('trace');
    const on = t.id === spec.technique;
    return `<li><a href="?${esc(p.toString())}" data-testid="embed-technique-${esc(t.id)}"
      class="flex min-h-11 items-center rounded-lg px-2 text-sm text-gray-900 hover:bg-gray-100
      dark:text-white dark:hover:bg-gray-700 ${on ? 'bg-gray-100 dark:bg-gray-700' : ''}"
      ${on ? 'aria-current="page"' : ''}>${esc(t.name)}</a></li>`;
  }).join('')}`).join('');
keepSidebarHonest(document.getElementById('sidebar')!);

const stage = document.querySelector('[data-testid="embed-stage"]')!;
mountSkeleton(stage as HTMLElement, spec).then((v) => {
  main.dataset.ready = 'true';
  v.root.classList.remove('rounded-lg');
}).catch((e) => stage.replaceChildren(failNote(e)));
