import type { Session } from '../store/types';
import {
  dayTotals, planCamera, planProgress, PLANS, planById, type DayProgress, type Plan,
  type PlanStep, type StepResult,
} from '../workout/plans';
import { journal } from './adapters';
import { BTN, CARD, esc, icon, pageHeader } from './dom';
import { clock, duration, shortDate, parseDay } from './format';
import {
  CAMERA_TEXT, counted, countOf, countWord, EXERCISE_NAME, LEVEL_TEXT,
} from './labels';
import { explainer } from './explain';
import { plansExplanation } from './plans-explain';
import { href, type Route } from './router';

/** A step's targets in a line: "2 série · 30 s dopředu + 30 s dozadu · pauza 30 s". */
export function stepText(s: PlanStep): string {
  if (s.exercise === 'armCircles') {
    return `${counted('set', s.sets)} · ${s.forwardS} s dopředu + ${s.backwardS} s dozadu`
      + `${s.sets > 1 ? ` · pauza ${s.restS} s` : ''}`;
  }
  if (s.exercise === 'pushups' || s.exercise === 'squats') {
    const last = s.sets[s.sets.length - 1];
    return `${s.sets.join(' + ')} ${countWord(s.exercise, last)}`
      + `${s.sets.length > 1 ? ` · pauza ${s.restS} s` : ''}`;
  }
  if (s.exercise === 'shadowbox') {
    return `${counted('round', s.rounds)} po ${clock(s.roundS * 1000)}`
      + `${s.rounds > 1 ? ` · pauza ${s.restS} s` : ''}`;
  }
  // Timed sets: "3 série po 45 s · pauza 30 s"; a plank's set is one hold.
  return `${counted('set', s.sets)} po ${s.workS} s${s.exercise === 'plank' ? ' výdrž' : ''}`
    + `${s.sets > 1 ? ` · pauza ${s.restS} s` : ''}`;
}

/** What a recorded training reached against a step: "2/3 série · 14/16 kliků". */
export function resultText(r: StepResult): string {
  const unit = r.exercise === 'shadowbox' ? 'round' : 'set';
  const sets = `${r.sets}/${counted(unit, r.plannedSets)}`;
  return r.plannedReps === null ? sets
    : `${sets} · ${r.reps ?? 0}/${countOf(r.exercise, r.plannedReps)}`;
}

/** The address that starts a day (0-based) of a plan as a guided routine. */
export const planStartHref = (plan: Plan, day: number): string =>
  href('/trenink', { mode: 'routine', plan: plan.id, day: String(day + 1) });

function badges(plan: Plan): string {
  const cam = planCamera(plan);
  return `<div class="flex flex-wrap gap-2">
    <span class="rounded-md bg-primary-100 px-2.5 py-0.5 text-xs font-semibold
      text-primary-900 dark:bg-primary-400 dark:text-gray-900" data-testid="plan-level"
      >${esc(LEVEL_TEXT[plan.level])}</span>
    <span class="rounded-md bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-800
      dark:bg-gray-700 dark:text-gray-300" data-testid="plan-camera" data-camera="${cam}"
      >${esc(CAMERA_TEXT[cam])}</span>
  </div>`;
}

function progressBar(plan: Plan, met: number): string {
  const pct = Math.round((met / plan.days.length) * 100);
  return `<div class="mt-3">
    <div class="mb-1 flex justify-between text-sm text-gray-600 dark:text-gray-300">
      <span>Splněno</span><span class="digits" data-testid="plan-met" data-met="${met}"
        >${met} z ${counted('trainingOf', plan.days.length)}</span></div>
    <div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" role="progressbar"
      aria-label="Postup plánem ${esc(plan.name)}" aria-valuemin="0"
      aria-valuemax="${plan.days.length}" aria-valuenow="${met}">
      <div class="h-2 rounded-full bg-primary-400" style="width:${pct}%"></div></div>
  </div>`;
}

/** The length of a plan's trainings: "práce 4–9 min". */
function workRange(plan: Plan): string {
  const mins = plan.days.map((_, d) => Math.round(dayTotals(plan, d).workS / 60));
  const lo = Math.min(...mins);
  const hi = Math.max(...mins);
  return `práce ${lo === hi ? lo : `${lo}–${hi}`} min na trénink`;
}

function planCard(plan: Plan, sessions: Session[]): string {
  const p = planProgress(plan, sessions);
  const next = p.next;
  return `<article class="${CARD} flex flex-col gap-3" data-testid="plan-card-${plan.id}">
    ${badges(plan)}
    <h2 class="text-xl font-bold text-gray-900 dark:text-white">${esc(plan.name)}</h2>
    <p class="text-sm text-gray-600 dark:text-gray-300">${esc(plan.summary)}</p>
    <p class="text-sm text-gray-600 dark:text-gray-300">${esc(counted('training',
      plan.days.length))} · ${esc(workRange(plan))}</p>
    ${progressBar(plan, p.met)}
    <div class="mt-auto flex flex-col gap-2 pt-2 sm:flex-row">
      <a href="${href('/plany', { plan: plan.id })}" class="${BTN.secondary} sm:flex-1"
        data-testid="plan-open-${plan.id}">Otevřít plán</a>
      ${next === null
        ? `<span class="${BTN.secondary} pointer-events-none opacity-70 sm:flex-1"
            data-testid="plan-done-${plan.id}">${icon('check', 'mr-2 h-5 w-5')}Hotovo</span>`
        : `<a href="${planStartHref(plan, next)}" role="button" class="${BTN.primary} sm:flex-1"
            data-testid="plan-start-${plan.id}">${icon('play', 'mr-2 h-5 w-5')}Trénink
            ${next + 1}</a>`}
    </div>
  </article>`;
}

function dayItem(plan: Plan, d: DayProgress, next: number | null): string {
  const t = dayTotals(plan, d.day);
  const status = d.met ? 'met' : d.session ? 'short' : 'todo';
  const label = { met: 'Splněno', short: 'Nedotaženo, zkus znovu', todo: 'Čeká' }[status];
  const tone = {
    met: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    short: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
    todo: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
  }[status];
  const steps = plan.days[d.day].steps.map((s, i) => `<li class="flex flex-col gap-0.5 py-2
      sm:flex-row sm:items-baseline sm:justify-between sm:gap-4" data-testid="plan-step">
      <span><a href="${href('/navody', { ex: s.exercise })}" class="font-medium
        text-gray-900 underline decoration-gray-300 underline-offset-2 hover:text-primary-800
        dark:text-white dark:decoration-gray-600 dark:hover:text-primary-400"
        >${esc(EXERCISE_NAME[s.exercise])}</a>
        <span class="block text-sm text-gray-600 dark:text-gray-300">${esc(stepText(s))}</span>
      </span>
      ${d.session ? `<span class="digits text-sm text-gray-600 dark:text-gray-300"
        data-testid="plan-result">${esc(resultText(d.steps[i]))}</span>` : ''}
    </li>`).join('');
  const primary = d.day === next;
  return `<li class="mb-8 ms-6" data-testid="plan-day" data-day="${d.day + 1}"
      data-status="${status}">
    <span class="absolute -start-3 flex h-6 w-6 items-center justify-center rounded-full
      ring-8 ring-white dark:ring-gray-800 ${d.met ? 'bg-primary-400 text-gray-900'
        : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300'}"
      aria-hidden="true">${d.met ? icon('check', 'h-3.5 w-3.5') : `<span
      class="text-xs font-semibold">${d.day + 1}</span>`}</span>
    <div class="flex flex-wrap items-center gap-2">
      <h2 class="text-lg font-semibold text-gray-900 dark:text-white">Trénink ${d.day + 1}</h2>
      <span class="rounded-md px-2.5 py-0.5 text-xs font-medium ${tone}">${label}</span>
      ${d.session ? `<a href="${href('/historie', { day: d.session.day,
        session: d.session.id })}" class="text-sm text-gray-600 underline underline-offset-2
        dark:text-gray-300" data-testid="plan-record">${esc(shortDate(parseDay(
          d.session.day)))}</a>` : ''}
    </div>
    <p class="mt-1 text-sm font-medium text-gray-900 dark:text-white"
      data-testid="plan-day-focus"><span class="text-primary-800 dark:text-primary-400"
      >Dnes:</span> ${esc(plan.days[d.day].focus)}</p>
    <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">Práce ${esc(duration(t.workS
      * 1000))}${t.restS ? ` · pauzy ${esc(duration(t.restS * 1000))}` : ''}${t.reps
      ? ` · ${esc(countOf('pushups', t.reps))}` : ''}${t.squats
      ? ` · ${esc(countOf('squats', t.squats))}` : ''}</p>
    <ul class="mt-2 divide-y divide-gray-200 dark:divide-gray-700">${steps}</ul>
    <a href="${planStartHref(plan, d.day)}" role="button" class="${primary ? BTN.primary
      : BTN.secondary} mt-3 w-full sm:w-auto" data-testid="plan-day-start"
      >${icon('play', 'mr-2 h-5 w-5')}${d.session ? 'Znovu' : 'Začít'}</a>
  </li>`;
}

function renderPlan(root: HTMLElement, plan: Plan): void {
  const p = planProgress(plan, journal.list());
  root.innerHTML = `${pageHeader(plan.name, [['Plány', '#/plany'], [plan.name,
    href('/plany', { plan: plan.id })]])}
    ${explainer(plansExplanation(plan))}
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <section class="${CARD} flex flex-col gap-3 lg:col-span-1" data-testid="plan-detail"
        data-plan="${plan.id}">
        ${badges(plan)}
        <p class="text-base text-gray-700 dark:text-gray-300">${esc(plan.summary)}</p>
        <p class="text-sm text-gray-600 dark:text-gray-300">${esc(workRange(plan))}.
          ${plan.confirmBetween ? 'Mezi cviky aplikace počká, až potvrdíš, že jsi připraven.'
            : 'Cviky jdou plynule za sebou, bez čekání.'}</p>
        ${progressBar(plan, p.met)}
        <p class="text-sm text-gray-600 dark:text-gray-300">Postup se čte z deníku: trénink
          je splněný, když zápis dosáhl všech sérií a opakování. Nic dalšího se neukládá.</p>
      </section>
      <section class="${CARD} lg:col-span-2" aria-label="Tréninky plánu">
        <ol class="relative ms-3 border-s border-gray-200 dark:border-gray-700"
          data-testid="plan-days">${p.days.map((d) => dayItem(plan, d, p.next)).join('')}</ol>
      </section>
    </div>`;
}

/** #/plany lists the plans; #/plany?plan=<id> shows one plan with its trainings. */
export function renderPlans(root: HTMLElement, route: Route): () => void {
  const plan = planById(route.params.get('plan'));
  if (plan) {
    renderPlan(root, plan);
    return () => undefined;
  }
  const sessions = journal.list();
  root.innerHTML = `${pageHeader('Tréninkové plány', [['Plány', '#/plany']])}
    ${explainer(plansExplanation())}
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4" data-testid="plan-list">
      ${PLANS.map((p) => planCard(p, sessions)).join('')}</div>`;
  return () => undefined;
}
