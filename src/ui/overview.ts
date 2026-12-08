import type { Session } from '../store/types';
import { countsReps, EXERCISES, type Exercise } from '../vision/types';
import { loadDraft } from '../workout/draft';
import { restoreState } from '../workout/runner';
import { activePlan, dayTotals, planProgress, PLANS, type Plan } from '../workout/plans';
import type { ExerciseSettings } from '../workout/types';
import { currentRoutine, journal, loadMeta } from './adapters';
import { BTN, CARD, CARD_LINK, esc, icon } from './dom';
import { explainer } from './explain';
import { overviewExplanation } from './overview-explain';
import { clock, duration, longDate, parseDay, plural, shortDate, timeOf } from './format';
import { counted, countWord, EXERCISE_NAME, EXERCISE_TAG, SOURCE_TEXT } from './labels';
import { planStartHref, stepText } from './plans';
import { href } from './router';
import { rankCard } from './rank';
import { weekDays, weekStats } from './stats';

const DAY_SHORT = ['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'];

/** What one exercise of the person's settings amounts to, in a line. */
export function settingsLine(ex: Exercise, s: ExerciseSettings): string {
  if (ex === 'armCircles') {
    const c = s.armCircles;
    return `${counted('set', c.sets)} · ${c.forwardS} + ${c.backwardS} s`;
  }
  if (countsReps(ex)) {
    const { sets, restS } = s[ex];
    // The counted word agrees with the last number read: "12 + 8 kliků", "3 + 2 kliky".
    return `${sets.join(' + ')} ${countWord(ex, sets[sets.length - 1] ?? 0)} · pauza `
      + `${restS} s`;
  }
  if (ex !== 'shadowbox') {
    const { sets, workS, restS } = s[ex];
    return `${counted('set', sets)} · ${workS} s · pauza ${restS} s`;
  }
  const b = s.shadowbox;
  return `${counted('round', b.rounds)} · ${clock(b.roundS * 1000)} min`;
}

/** A session in one line: what it was and how much. */
export function sessionLine(s: Session): string {
  const parts = s.blocks.map((b) => {
    const n = countsReps(b.exercise)
      ? `${b.reps ?? 0}×`
      : b.workMs !== null ? clock(b.workMs) : '';
    return `${EXERCISE_NAME[b.exercise]} ${n}`.trim();
  });
  return parts.join(' · ');
}

/** Every exercise the app knows, as the start of a sentence: "Točení rukama, kliky a plank". */
export const exerciseList = (): string => new Intl.ListFormat('cs')
  .format(EXERCISES.map((ex, i) => (i ? EXERCISE_NAME[ex].toLowerCase() : EXERCISE_NAME[ex])));

export function renderOverview(root: HTMLElement): () => void {
  const today = new Date();
  const sessions = journal.list();
  const settings = journal.settings;
  const routine = currentRoutine();
  const goal = journal.goal.daysPerWeek;
  const week = weekStats(sessions, today);
  const days = weekDays(sessions, today);
  const left = loadDraft();
  // As the training page will restore it: a draft left for long waits paused, not running.
  const draft = left && restoreState(left, Date.now());
  const meta = loadMeta();
  const base = import.meta.env.BASE_URL;

  const draftCard = draft && draft.status !== 'abandoned'
    ? `<div class="${CARD} mb-4 flex flex-col gap-3 border-primary-400 sm:flex-row sm:items-center
        dark:border-primary-400" data-testid="draft-card">
        <div class="flex-1">
          <p class="text-sm font-semibold tracking-wide text-primary-800 uppercase
            dark:text-primary-400">Rozdělaný trénink</p>
          <p class="text-base text-gray-900 dark:text-white">${esc(draft.phases
            .map((p) => p.exercise).filter((e, i, a) => a.indexOf(e) === i)
            .map((e) => EXERCISE_NAME[e]).join(' → '))}
            ${draft.status === 'paused' ? '· pozastaveno' : ''}
            ${draft.status === 'finished' ? '· čeká na uložení' : ''}</p>
        </div>
        <a href="${href('/trenink', { resume: '1', mode: meta?.mode })}" data-testid="resume"
          class="${BTN.primary}">${icon('play', 'mr-2 h-5 w-5')}Pokračovat</a>
      </div>`
    : '';

  const quick = EXERCISES.map((ex) => `
    <a href="${href('/trenink', { mode: 'single', ex })}" data-testid="quick-${ex}" data-card
      class="${CARD_LINK} group flex min-h-32 flex-col justify-between">
      <span class="text-xs font-semibold tracking-widest text-primary-800 uppercase
        dark:text-primary-400">— ${esc(EXERCISE_TAG[ex])}</span>
      <span class="mt-3 text-xl font-bold text-gray-900 dark:text-white">${esc(EXERCISE_NAME[ex])}
      </span>
      <span class="mt-1 flex items-center justify-between text-sm text-gray-500
        dark:text-gray-400">${esc(settingsLine(ex, settings))}
        <span class="glove inline-flex items-center justify-center rounded-full border
          border-gray-300 text-gray-900 group-hover:bg-primary-400 dark:border-gray-600
          dark:text-white dark:group-hover:text-gray-900">${icon('play', 'h-5 w-5')}</span>
      </span>
    </a>`).join('');

  const pills = days.map((d, i) => `
    <li class="flex flex-col items-center gap-1">
      <span class="text-xs text-gray-500 dark:text-gray-400">${DAY_SHORT[i]}</span>
      <span class="flex h-9 w-9 items-center justify-center rounded-lg border text-sm
        ${d.trained
          ? 'border-primary-400 bg-primary-400 text-gray-900'
          : 'border-gray-200 text-gray-400 dark:border-gray-700'}
        ${d.today ? 'ring-2 ring-primary-400 ring-offset-2 ring-offset-white '
          + 'dark:ring-offset-gray-800' : ''}"
        role="img" data-testid="day-${d.day}" data-trained="${d.trained}"
        aria-label="${esc(shortDate(parseDay(d.day)))}: ${d.trained
          ? 'odcvičeno' : 'bez tréninku'}"
        >${d.trained ? icon('check', 'h-4 w-4') : ''}</span>
    </li>`).join('');

  const recent = sessions.slice(0, 4).map((s) => `
    <li><a href="${href('/historie', { day: s.day, session: s.id })}"
      class="flex items-center gap-3 rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-700"
      data-testid="recent-entry">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100
        text-gray-500 dark:bg-gray-700 dark:text-gray-300">${icon('history', 'h-5 w-5')}</span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-medium text-gray-900 dark:text-white"
          >${esc(sessionLine(s))}</span>
        <span class="block text-xs text-gray-500 dark:text-gray-400">${esc(
          shortDate(parseDay(s.day)))} ${esc(timeOf(s.startedAt))} · ${esc(
          SOURCE_TEXT[s.source] ?? s.source)}</span>
      </span>
    </a></li>`).join('');

  root.innerHTML = `
    ${draftCard}
    <section class="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div class="relative overflow-hidden rounded-lg border border-gray-200 bg-gray-900
        xl:col-span-2 dark:border-gray-700" data-testid="hero">
        <img src="${base}img/portrait.jpg" alt="Černobílý portrét boxera v gardě"
          class="absolute inset-x-0 top-0 h-72 w-full object-cover object-[72%_25%]
            sm:inset-y-0 sm:right-0 sm:left-auto sm:h-full sm:w-3/5 sm:opacity-80" />
        <div class="absolute inset-0 bg-gradient-to-t from-gray-950 from-45% via-gray-950/60
          via-65% to-transparent sm:bg-gradient-to-r sm:from-gray-950 sm:from-40%
          sm:via-gray-950/70 sm:to-transparent"></div>
        <div class="relative flex min-h-[34rem] flex-col justify-end gap-4 p-5 sm:min-h-72
          sm:p-8">
          <p class="text-xs font-semibold tracking-widest text-primary-400 uppercase">
            — ${esc(longDate(today))}</p>
          <h1 class="text-4xl leading-none font-extrabold tracking-tight text-white uppercase
            sm:text-5xl">Tréninkový <br /><em class="text-white">deník</em><span
            class="text-primary-400">.</span></h1>
          <p class="max-w-md text-sm text-gray-300" data-testid="hero-lead">Zapni kameru a cvič.
            ${esc(exerciseList())} se poznají samy, počítají se opakování a hlídá se
            technika.</p>
          <div class="flex flex-col gap-3 sm:flex-row">
            <a href="${href('/trenink', { mode: 'auto', src: 'camera', go: '1' })}"
              data-testid="start-camera" role="button" class="${BTN.primary}">
              ${icon('camera', 'mr-2 h-5 w-5')}Zapnout kameru</a>
            <a href="${href('/trenink', { mode: 'routine' })}" data-testid="start-routine"
              role="button" class="${BTN.secondary} dark:border-gray-500 dark:bg-gray-900/60">
              ${icon('routine', 'mr-2 h-5 w-5')}Spustit sestavu</a>
          </div>
          <p class="text-xs text-gray-400">Sestava: ${esc(routine.order
            .map((e) => EXERCISE_NAME[e]).join(' → '))}</p>
        </div>
      </div>

      <div class="${CARD}" data-testid="goal-card">
        <div class="mb-2 flex items-center justify-between">
          <p class="text-xs font-semibold tracking-widest text-primary-800 uppercase
            dark:text-primary-400">Můj závazek</p>
          <a href="#/nastaveni" class="${BTN.ghost}" aria-label="Nastavit týdenní cíl"
            >${icon('settings', 'h-5 w-5')}</a>
        </div>
        <h2 class="text-xl font-bold text-gray-900 dark:text-white">Týdenní cíl</h2>
        <p class="mt-2 flex items-baseline gap-2">
          <span class="digits text-5xl font-extrabold text-gray-900 dark:text-white"
            data-testid="goal-done">${week.days}</span>
          <span class="text-base text-gray-500 dark:text-gray-400">z ${goal}
            tréninkových dnů</span>
        </p>
        <div class="mt-3 h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" role="progressbar"
          aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(week.days, goal)}"
          aria-label="Splnění týdenního cíle">
          <div class="h-2 rounded-full bg-primary-400"
            style="width:${Math.min(100, Math.round((week.days / goal) * 100))}%"></div>
        </div>
        <ul class="mt-4 grid grid-cols-7 gap-1">${pills}</ul>
        <p class="mt-3 text-sm text-gray-500 dark:text-gray-400">${week.days >= goal
          ? 'Cíl na tento týden je splněný.'
          : `Zbývá ${plural(goal - week.days, 'den', 'dny', 'dnů')}.`}</p>
      </div>
    </section>

    <section class="mt-6">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-xl font-bold text-gray-900 dark:text-white">Rychlý start</h2>
        <a href="${href('/trenink', { mode: 'auto', src: 'demo', demo: 'demo', go: '1' })}"
          data-testid="start-demo" class="${BTN.ghost}">
          ${icon('user', 'mr-2 h-5 w-5')}Ukázka bez kamery</a>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">${quick}
      </div>
    </section>

    <section class="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
      ${planCard(sessions)}
      <div class="${CARD} flex flex-col gap-3" data-testid="overview-guides">
        <h2 class="text-xl font-bold text-gray-900 dark:text-white">Návody</h2>
        <p class="text-sm text-gray-600 dark:text-gray-300">Kam s kamerou, správná technika
          a chyby, které aplikace hlídá, i s tím, jak je opravit.</p>
        <div class="flex flex-wrap gap-2">${EXERCISES.map((ex) => `<a
          href="${href('/navody', { ex })}" class="${BTN.secondary}"
          data-testid="overview-guide-${ex}">${esc(EXERCISE_NAME[ex])}</a>`).join('')}</div>
      </div>
    </section>

    <section class="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <a href="#/historie" class="${CARD_LINK} block" data-testid="week-stats" data-card>
        <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Tento týden</h2>
        <dl class="grid grid-cols-2 gap-4 sm:grid-cols-4">
          ${stat('Tréninky', String(week.trainings), 'stat-trainings')}
          ${stat('Čas práce', duration(week.workMs), 'stat-work')}
          ${stat('Kliky', String(week.reps), 'stat-reps')}
          ${week.squats ? stat('Dřepy', String(week.squats), 'stat-squats') : ''}
          ${stat('Údery', String(week.punches), 'stat-punches')}
        </dl>
      </a>
      ${rankCard(sessions)}
      <div class="${CARD}">
        <div class="mb-2 flex items-center justify-between">
          <h2 class="text-xl font-bold text-gray-900 dark:text-white">Poslední zápisy</h2>
          <a href="#/historie" class="${BTN.ghost}">Celá historie</a>
        </div>
        ${recent
          ? `<ul class="space-y-1">${recent}</ul>`
          : `<p class="text-sm text-gray-500 dark:text-gray-400" data-testid="no-entries">
              Zatím žádný trénink. První dokončený trénink se objeví tady.</p>`}
      </div>
    </section>
    <div class="mt-6">${explainer(overviewExplanation(goal))}</div>`;
  return () => undefined;
}

/** On a phone the library is not in the bottom bar itself, so the overview leads to it too. */
const LIBRARY_LINK = `<a href="#/knihovna" class="${BTN.secondary}"
  data-testid="overview-library">${icon('book', 'mr-2 h-5 w-5')}Knihovna cviků a technik</a>`;

/** One plan of each kind to begin with, when the person follows none yet. */
export const SUGGESTED: readonly string[] = ['zacatecnik', 'ranni-rozcvicka', 'prestavka-u-stolu'];

function suggestion(plan: Plan): string {
  const mins = Math.round(dayTotals(plan, 0).workS / 60);
  return `<li><a href="${href('/plany', { plan: plan.id })}" data-testid="overview-suggest"
      data-plan="${plan.id}" class="flex min-h-11 flex-col rounded-lg border border-gray-200 p-3
      hover:border-primary-400 dark:border-gray-700 dark:hover:border-primary-400">
      <span class="font-semibold text-gray-900 dark:text-white">${esc(plan.name)}</span>
      <span class="text-sm text-gray-600 dark:text-gray-300">${esc(plan.summary)}</span>
      <span class="mt-1 text-xs text-gray-500 dark:text-gray-400">${esc(counted('training',
        plan.days.length))} · první ${mins} min práce</span></a></li>`;
}

/** The plan the person follows (read from the journal), or the way to choose one. */
function planCard(sessions: Session[]): string {
  const plan = activePlan(sessions);
  if (!plan) {
    const picks = SUGGESTED.map((id) => PLANS.find((p) => p.id === id)).filter(Boolean) as Plan[];
    return `<div class="${CARD} flex flex-col gap-3" data-testid="overview-plan" data-plan="">
      <h2 class="text-xl font-bold text-gray-900 dark:text-white">Tréninkový plán</h2>
      <p class="text-sm text-gray-600 dark:text-gray-300">${esc(counted('plan', PLANS.length))}
        na výběr, každý je řada tréninků s cíli pro každý cvik. Pro začátek:</p>
      <ul class="flex flex-col gap-2">${picks.map(suggestion).join('')}</ul>
      <a href="#/plany" class="${BTN.primary}" data-testid="overview-plans">${icon('routine',
        'mr-2 h-5 w-5')}Vybrat plán</a>${LIBRARY_LINK}</div>`;
  }
  const p = planProgress(plan, sessions);
  const next = p.next === null ? '' : nextDay(plan, p.next);
  return `<div class="${CARD} flex flex-col gap-3" data-testid="overview-plan"
      data-plan="${plan.id}">
    <p class="text-xs font-semibold tracking-widest text-primary-800 uppercase
      dark:text-primary-400">Můj plán</p>
    <h2 class="text-xl font-bold text-gray-900 dark:text-white">${esc(plan.name)}</h2>
    <p class="text-sm text-gray-600 dark:text-gray-300">Splněno ${p.met} z ${esc(counted('trainingOf',
      plan.days.length))}</p>
    ${next}
    <a href="${href('/plany', { plan: plan.id })}" class="${p.next === null ? BTN.primary
      : BTN.secondary}" data-testid="overview-plans">${p.next === null
        ? 'Plán je hotový: otevřít' : `Pokračovat: trénink ${p.next + 1}`}</a>${LIBRARY_LINK}</div>`;
}

/** The next training of a plan: its focus, its steps and a tap that starts it. */
function nextDay(plan: Plan, day: number): string {
  const d = plan.days[day];
  const mins = Math.round(dayTotals(plan, day).workS / 60);
  return `<div class="rounded-lg bg-gray-50 p-3 dark:bg-gray-700" data-testid="overview-next"
      data-day="${day + 1}">
    <p class="text-sm font-semibold text-gray-900 dark:text-white">Trénink ${day + 1} ·
      ${mins} min práce</p>
    <p class="mt-1 text-sm text-gray-900 dark:text-white" data-testid="overview-next-focus"><span
      class="text-primary-800 dark:text-primary-400">Dnes:</span> ${esc(d.focus)}</p>
    <ul class="mt-2 text-sm text-gray-600 dark:text-gray-300">${d.steps.map((s) => `<li
      data-testid="overview-next-step">${esc(EXERCISE_NAME[s.exercise])}: ${esc(stepText(s))
      }</li>`).join('')}</ul>
    <a href="${planStartHref(plan, day)}" role="button" class="${BTN.primary} mt-3 w-full"
      data-testid="overview-plan-start">${icon('play', 'mr-2 h-5 w-5')}Začít trénink
      ${day + 1}</a>
  </div>`;
}

function stat(label: string, value: string, id: string): string {
  return `<div>
    <dt class="text-sm text-gray-500 dark:text-gray-400">${esc(label)}</dt>
    <dd class="digits text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white"
      data-testid="${id}">${esc(value)}</dd>
  </div>`;
}
