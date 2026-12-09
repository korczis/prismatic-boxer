import {
  type Course, curriculum, type Lesson, nextLesson, progress, readTicks, setTick,
} from '../academy/curriculum';
import { buildWorld } from '../entities/registry';
import { entityHref } from '../entities/route';
import { pageLocale } from '../i18n/locale';
import { t } from '../i18n/t';
import { rowLangAttr } from '../i18n/views';
import { journal } from './adapters';
import { BTN, esc, icon, PANEL, pageHeader } from './dom';
import { FIGURE_AT, figureSvg } from './figure';
import { href, type Route } from './router';

/**
 * #/akademie?course=<kind>: the curriculum of src/academy, a course per kind, every lesson with
 * its three steps (read the page, watch the demo athlete, try it in front of the camera) and its
 * state, read from the journal or ticked here. The chosen course lives in the address.
 */

const STEP = `${BTN.secondary} min-h-12 gap-2 px-4 text-sm`;

/** Most words of the registry are still Czech on an English page: say so; `titleOf` a row's
 *  kind for its title, which some kinds take from the catalogue. */
const rows = (titleOf?: string): string => rowLangAttr(pageLocale(), titleOf);

function bar(label: string, done: number, all: number, pct: number, testid: string): string {
  return `<div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" role="progressbar"
    aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${all}" aria-valuenow="${done}"
    data-testid="${esc(testid)}"><div class="h-2 rounded-full bg-primary-400"
    style="width:${pct}%"></div></div>`;
}

/** The ring of the whole academy: done over all, drawn as an arc. */
function ring(pct: number): string {
  const r = 34;
  const c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 80 80" class="h-20 w-20 shrink-0 -rotate-90" aria-hidden="true">
    <circle cx="40" cy="40" r="${r}" fill="none" stroke-width="8"
      class="stroke-gray-200 dark:stroke-gray-700" />
    <circle cx="40" cy="40" r="${r}" fill="none" stroke-width="8" stroke-linecap="round"
      class="stroke-primary-400" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}"
      data-testid="academy-ring" /></svg>`;
}

function art(l: Lesson): string {
  const e = l.entity;
  if (e.image) {
    return `<img src="${esc(`${import.meta.env.BASE_URL}${e.image}`)}" alt="" width="480"
      height="360" loading="lazy" class="block h-auto w-full rounded-lg bg-gray-950" />`;
  }
  return e.figure ? `<span class="mx-auto block w-full text-gray-900 dark:text-white
    [&>svg]:h-auto [&>svg]:w-full" aria-hidden="true">${figureSvg(e.figure, { at: FIGURE_AT })}
    </span>` : '';
}

function lesson(l: Lesson, n: number, names: ReadonlyMap<string, string>): string {
  const first = l.after.map((r) => `<a href="${esc(entityHref(r))}" class="inline-flex min-h-11
    items-center rounded-full border border-gray-300 px-3 text-sm font-medium text-gray-900
    hover:bg-gray-100 dark:border-gray-600 dark:text-white dark:hover:bg-gray-700"
    data-testid="lesson-after"${rows(r.kind)}>${esc(names.get(`${r.kind}/${r.id}`) ?? r.id)}</a>`)
    .join('');
  const state = l.done === 'journal'
    ? `<span class="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary-100 px-3
        text-sm font-semibold text-primary-900 dark:bg-primary-900 dark:text-primary-100"
        data-testid="lesson-journal">${icon('check', 'h-4 w-4')}${esc(t('academy.done.journal',
        { n: l.trainings }))}</span>`
    : `<label class="inline-flex min-h-12 cursor-pointer items-center gap-3 text-sm font-medium
        text-gray-900 dark:text-white"><input type="checkbox" data-testid="lesson-tick"
        data-kind="${esc(l.kind)}" data-id="${esc(l.id)}" ${l.done ? 'checked' : ''}
        class="h-5 w-5 rounded border-gray-300 bg-gray-100 text-primary-600 focus:ring-2
        focus:ring-primary-500 dark:border-gray-600 dark:bg-gray-700" />${esc(
        t('academy.tick'))}</label>`;
  return `<li class="${PANEL} grid gap-4 sm:grid-cols-[10rem_1fr]" data-testid="lesson"
      data-kind="${esc(l.kind)}" data-id="${esc(l.id)}" data-done="${l.done ?? 'no'}">
    <div class="max-w-40">${art(l)}</div>
    <div class="min-w-0">
      <p class="text-xs font-semibold tracking-wide text-primary-800 uppercase
        dark:text-primary-400">${esc(t('academy.lessonNo', { n }))}</p>
      <h3 class="text-lg font-bold wrap-anywhere text-gray-900 dark:text-white"${rows(l.kind)}
        >${esc(l.title)}</h3>
      <p class="mt-1 text-sm text-gray-700 dark:text-gray-300"${rows()}>${esc(l.summary)}</p>
      ${first ? `<div class="mt-3 flex flex-wrap items-center gap-2"><span class="text-sm
        text-gray-600 dark:text-gray-300">${esc(t('academy.after'))}</span>${first}</div>` : ''}
      <div class="mt-3 flex flex-wrap gap-2">
        <a href="${esc(l.understand)}" class="${STEP}" data-testid="lesson-understand"
          >${icon('book', 'h-4 w-4')}${esc(t('academy.step.understand'))}</a>
        ${l.watch ? `<a href="${esc(l.watch.href)}" class="${STEP}" data-testid="lesson-watch"
          >${icon('play', 'h-4 w-4')}${esc(t('academy.step.watch'))}</a>` : ''}
        <a href="${esc(l.practise)}" class="${STEP}" data-testid="lesson-practise"
          >${icon('camera', 'h-4 w-4')}${esc(t('academy.step.practise'))}</a>
      </div>
      <div class="mt-3">${state}</div>
    </div></li>`;
}

function course(c: Course, names: ReadonlyMap<string, string>): string {
  const p = progress(c.lessons);
  return `<section class="mb-8" aria-labelledby="course-${esc(c.id)}"
      data-testid="course" data-course="${esc(c.id)}">
    <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="course-${esc(c.id)}" class="text-xl font-bold text-gray-900 dark:text-white"
        ${rows()}>${esc(c.title)}</h2>
      <span class="digits text-sm text-gray-600 dark:text-gray-300" data-testid="course-count"
        >${esc(t('academy.count', { done: p.done, all: p.all }))}</span></div>
    ${bar(t('academy.courseProgress', { name: c.title }), p.done, p.all, p.pct,
      'course-progress')}
    <p class="mt-3 mb-4 max-w-3xl text-sm text-gray-700 dark:text-gray-300"${rows()}
      >${esc(c.intro)}</p>
    <ol class="grid gap-4">${c.lessons.map((l, i) => lesson(l, i + 1, names)).join('')}</ol>
  </section>`;
}

/** #/akademie: the courses, the whole academy's progress and the next lesson to take. */
export function renderAcademy(root: HTMLElement, route: Route): () => void {
  const world = buildWorld({ sessions: [] });
  const sessions = journal.list();
  const asked = route.params.get('course');
  root.innerHTML = `${pageHeader(t('academy.title'), [[t('academy.title'), '#/akademie']])}
    <div data-bind="academy"></div>`;
  const at = root.querySelector<HTMLElement>('[data-bind="academy"]')!;

  const paint = () => {
    const courses = curriculum(world, sessions, readTicks());
    const chosen = courses.find((c) => c.id === asked) ?? null;
    const names = new Map(courses.flatMap((c) => c.lessons)
      .map((l) => [`${l.kind}/${l.id}`, l.title]));
    const all = progress(courses.flatMap((c) => c.lessons));
    const next = nextLesson(courses);
    at.innerHTML = `<div class="${PANEL} mb-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div class="flex items-center gap-4">${ring(all.pct)}
          <div><p class="digits text-2xl font-bold text-gray-900 dark:text-white"
            data-testid="academy-count">${esc(t('academy.count', { done: all.done,
              all: all.all }))}</p>
          ${bar(t('academy.progress'), all.done, all.all, all.pct, 'academy-progress')}</div></div>
        <div class="min-w-0 flex-1">
          <p class="text-base text-gray-700 dark:text-gray-300">${esc(t('academy.lead'))}</p>
          <p class="mt-2 text-sm text-gray-600 dark:text-gray-400">${esc(t('academy.local'))}</p>
        </div></div>
      <div class="${PANEL} mb-4" data-testid="academy-next">
        <h2 class="text-sm font-semibold tracking-wide text-gray-600 uppercase
          dark:text-gray-400">${esc(t('academy.next.title'))}</h2>
        ${next ? `<p class="mt-1 text-lg font-bold text-gray-900 dark:text-white"
          ${rows(next.kind)}>${esc(next.title)}</p><a href="${esc(next.understand)}"
          class="${BTN.primary} mt-3 gap-2"
          data-testid="academy-next-go">${icon('play', 'h-5 w-5')}${esc(
          t('academy.next.go'))}</a>`
          : `<p class="mt-1 text-base text-gray-900 dark:text-white">${esc(
            t('academy.next.none'))}</p>`}
      </div>
      <nav aria-label="${esc(t('academy.courses'))}" class="mb-4 flex flex-wrap gap-2">${[null,
        ...courses].map((c) => {
        const on = (c?.id ?? null) === (chosen?.id ?? null);
        const p = progress(c ? c.lessons : courses.flatMap((x) => x.lessons));
        return `<a href="${esc(href('/akademie', { course: c?.id }))}"
          data-testid="course-${c?.id ?? 'all'}" ${on ? 'aria-current="true"' : ''}
          class="inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium ${on
          ? 'border-primary-400 bg-primary-400 text-gray-900'
          : 'border-gray-300 text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-white '
            + 'dark:hover:bg-gray-700'}">${c ? `<span${rows()}>${esc(c.title)}</span>`
          : esc(t('academy.all'))}<span
          class="digits ms-2 text-xs">${p.done}/${p.all}</span></a>`;
      }).join('')}</nav>
      ${(chosen ? [chosen] : courses).map((c) => course(c, names)).join('')}`;
  };
  paint();

  const onChange = (ev: Event) => {
    const box = ev.target as HTMLInputElement;
    if (box.dataset.testid !== 'lesson-tick') return;
    setTick({ kind: box.dataset.kind!, id: box.dataset.id! }, box.checked);
    paint();
    root.querySelector<HTMLInputElement>(
      `[data-testid="lesson-tick"][data-kind="${box.dataset.kind}"][data-id="${box.dataset.id}"]`,
    )?.focus();
  };
  root.addEventListener('change', onChange);
  return () => root.removeEventListener('change', onChange);
}
