import * as K from '../kernel/biomech';
import { SEGMENTS } from '../kernel/biomech';
import { localized, t } from '../i18n/t';
import { esc } from '../ui/dom';
import { DIAGNOSES } from './diagnose';
import { evidenceOf, evidenceText, LABELS, versusAverage, type Label } from './evidence';
import { TONE_CLASS } from './exercise/draw';
import { OVERLAY_LIST } from './exercise/index';
import { LAYERS } from './hud';
import { METRICS, numberText, type Group, type Metric } from './metrics';
import type { Telemetry } from './telemetry';

/** The groups of the metric table, in the order the panels show them, with Czech titles. */
export const GROUPS: ReadonlyArray<[Group, string]> = [
  ['motion', 'Pohyb'],
  ['punch', 'Údery'],
  ['rep', 'Kliky'],
  ['joint', 'Klouby'],
  ['body', 'Tělo'],
  ['energy', 'Energie'],
  ['detection', 'Detekce'],
  ['kernel', 'Jádro (WASM)'],
];

const BADGE = {
  estimate: 'rounded-sm bg-yellow-100 px-1.5 py-0.5 text-xs font-medium text-yellow-800 '
    + 'dark:bg-yellow-900 dark:text-yellow-300',
  crude: 'rounded-sm bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900 '
    + 'dark:text-red-300',
};

/** The estimate badge of a metric, in Czech. */
export function badge(m: Metric): string {
  if (m.estimate === 'crude') return `<span class="${BADGE.crude}">hrubý odhad</span>`;
  if (m.estimate === 'estimate') return `<span class="${BADGE.estimate}">odhad</span>`;
  return '';
}

const EVIDENCE: Record<Label, string> = {
  measured: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
  estimate: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300',
  indicative: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
  hypothetical: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
};

/** The dossier's class of a metric (section 8b), as a badge, with the rate its quality file
 *  shows it from; the pose rate decides the rest live. */
export function evidenceBadge(m: Metric): string {
  const ev = evidenceOf(m, 0);
  if (!ev.label) return '';
  const from = ev.minFps === null ? '' : `, ${t('evidence.from', { fps: ev.minFps })}`;
  return `<span class="rounded-sm px-1.5 py-0.5 text-xs font-medium ${EVIDENCE[ev.label]}"
    data-label="${ev.label}" title="${esc(ev.never ?? '')}">${esc(localized(LABELS[ev.label]))}${from}
    </span>`;
}

/** A metric's value for the panel: both sides when it has two. */
export function panelValue(m: Metric, out: ArrayLike<number>, tel: Telemetry): string {
  // A number whose error carries no information is only compared with the session's own.
  const one = evidenceOf(m).uninformative
    ? (side: number) => versusAverage(m, side, m.value(out, side, tel))?.cs ?? '–'
    // The number alone: the row's note beside it carries its label (and a model's mass).
    : (side: number) => numberText(m, m.value(out, side, tel));
  return m.sided ? `${one(0)} / ${one(1)}` : one(0);
}

/** The developer panel: every metric of the table, grouped, each with its value. */
export function devPanelHtml(): string {
  return GROUPS.map(([g, title]) => {
    const rows = METRICS.filter((m) => m.group === g).map((m) => `
      <div class="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 border-b
        border-gray-100 py-1 dark:border-gray-700">
        <dt class="min-w-0 truncate text-gray-600 dark:text-gray-400" title="${esc(m.name)}">
          ${esc(m.label)} <span class="text-gray-600 dark:text-gray-400">${esc(m.symbol)}</span>
        </dt>
        <dd class="digits shrink-0 font-medium text-gray-900 dark:text-white"
          data-m="${m.id}">–</dd>
        <dd class="basis-full text-end text-xs text-gray-600 dark:text-gray-400"
          data-ev="${m.id}"></dd></div>`).join('');
    return `<section><h3 class="mb-1 text-xs font-semibold tracking-wide text-gray-600 uppercase
      dark:text-gray-400">${esc(title)}</h3>
      <dl class="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">${rows}</dl></section>`;
  }).join('');
}

/** Writes the current values into a rendered developer panel: each number, and beside it its
 *  class and error at the pose rate now, or why the camera is too slow to show it. */
export function updateDevPanel(el: HTMLElement, out: ArrayLike<number>, tel: Telemetry): void {
  for (const m of METRICS) {
    const cell = el.querySelector<HTMLElement>(`[data-m="${m.id}"]`);
    if (!cell) continue;
    const text = panelValue(m, out, tel);
    if (cell.textContent !== text) cell.textContent = text;
    const ev = evidenceOf(m);
    const slow = ev.slow && ev.minFps !== null ? String(ev.minFps) : '';
    if (cell.dataset.slow !== slow) cell.dataset.slow = slow;
    const note = el.querySelector<HTMLElement>(`[data-ev="${m.id}"]`);
    if (!note) continue;
    const said = evidenceText(ev)?.cs ?? '';
    if (note.textContent !== said) note.textContent = said;
    const label = ev.slow ? 'slow' : ev.label ?? '';
    if (note.dataset.label !== label) note.dataset.label = label;
  }
}

/** The in-app help: what the overlay draws, every metric with its formula, the hints, and the
 *  segment table. All of it generated from the same tables the code runs on. */
export function helpHtml(): string {
  const layers = LAYERS.map((l) => `<li>${esc(l.label)}${l.motion
    ? ' <span class="text-gray-600 dark:text-gray-400">(vypnuto při omezení pohybu)</span>'
    : ''}</li>`).join('');
  const metrics = GROUPS.map(([g, title]) => {
    const items = METRICS.filter((m) => m.group === g && !m.id.startsWith('ke_')).map((m) => `
      <li class="py-1"><span class="font-medium text-gray-900 dark:text-white">${esc(m.label)}
        (${esc(m.symbol)}${m.unit ? `, ${esc(m.unit)}` : ''})</span> ${badge(m)}
        ${evidenceBadge(m)}
        <span class="block text-gray-600 dark:text-gray-400">${esc(m.formula(K))}</span></li>`)
      .join('');
    return `<h3 class="mt-3 font-semibold text-gray-900 dark:text-white">${esc(title)}</h3>
      <ul class="divide-y divide-gray-100 dark:divide-gray-700">${items}</ul>`;
  }).join('');
  const exercises = OVERLAY_LIST.map((o) => `<li data-testid="overlay-help-${o.exercise}">
    ${esc(o.help)}</li>`).join('');
  const tones = ([['ok', 'správně, v cíli'], ['warn', 'na hraně: mělce, malý kruh, napůl'],
    ['bad', 'chyba, kterou analyzátor počítá'], ['info', 'propnuto, nahoře, směr']] as const)
    .map(([t, text]) => `<li><span class="me-2 inline-block h-3 w-3 rounded-full align-middle
      ${TONE_CLASS[t]}"></span>${esc(text)}</li>`).join('');
  const hints = DIAGNOSES.map((d) => `<li>${esc(d.text)}</li>`).join('');
  const segs = SEGMENTS.map((s) => `<tr class="border-b border-gray-100 dark:border-gray-700">
    <td class="py-1 pr-2">${esc(s.label)}</td><td class="digits px-2 text-right">${s.massPct} %
    </td><td class="digits pl-2 text-right">${s.comPct} %</td></tr>`).join('');
  return `<div class="space-y-3 text-sm text-gray-700 dark:text-gray-300">
    <p>Čísla počítá jádro v Rustu (WebAssembly) z bodů těla, které vidí kamera. Rychlosti a úhly
      jsou měření z pozice. <strong>Hmotnosti, síly, energie, práce a kalorie jsou odhady</strong>
      (≈): hmotnost segmentů je z tabulky de Leva (1996) podle tvé hmotnosti v Nastavení
      (${K.DEFAULT_MASS_KG} kg, dokud ji nezadáš), a kamera sílu nevidí.</p>
    <h3 class="font-semibold text-gray-900 dark:text-white">Co HUD kreslí</h3>
    <ul class="list-disc space-y-1 ps-5">${layers}</ul>
    <h3 class="font-semibold text-gray-900 dark:text-white">Analyzátor cviku</h3>
    <p>Nahoře nad obrazem je měřítko signálu, podle kterého analyzátor počítá: ryska na každém
      prahu z kódu, pásma v barvě závěru a jezdec s aktuální hodnotou. Na těle kreslí, co právě
      posuzuje:</p>
    <ul class="list-disc space-y-1 ps-5" data-testid="overlay-help-exercises">${exercises}</ul>
    <ul class="space-y-1" data-testid="overlay-help-tones">${tones}</ul>
    <h3 class="font-semibold text-gray-900 dark:text-white">Proč se nic nepočítá</h3>
    <ul class="list-disc space-y-1 ps-5">${hints}</ul>
    ${metrics}
    <h3 class="mt-3 font-semibold text-gray-900 dark:text-white">Segmenty těla (de Leva)</h3>
    <table class="w-full text-left text-sm"><thead class="text-xs text-gray-600 uppercase
      dark:text-gray-400"><tr><th scope="col" class="py-1 pr-2">Segment</th>
      <th scope="col" class="px-2 text-right">Hmotnost</th>
      <th scope="col" class="pl-2 text-right">Těžiště od začátku</th></tr></thead>
      <tbody>${segs}</tbody></table>
  </div>`;
}
