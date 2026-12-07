import type { Session } from '../store/types';
import { EXERCISES } from '../vision/types';
import { journal } from './adapters';
import { ecInit, themeTokens, type Chart } from './charts';
import { $, BTN, CARD, esc, icon, onAction, pageHeader } from './dom';
import { clock, duration, isDay, longDate, parseDay, shortDate, timeOf } from './format';
import { countOf, EXERCISE_NAME, FAULT_TEXT, SOURCE_TEXT } from './labels';
import { go, href, type Route } from './router';
import { dailyMinutes, repsOf, weeklyByExercise } from './stats';
import { toast } from './stores';
import { detailChips } from './technique';
import type { Fault } from '../analysis/coach';

const WEEKS = 6;

export function renderHistory(root: HTMLElement, route: Route): () => void {
  // A malformed ?day= (a hand-edited or truncated link) is ignored, not rendered as a blank page.
  const asked = route.params.get('day');
  const day = isDay(asked) ? asked : null;
  const sessionId = route.params.get('session');
  const today = new Date();
  const sessions = journal.list();
  const daySessions = day ? sessions.filter((s) => s.day === day) : [];
  const session = sessionId ? journal.get(sessionId) : undefined;

  const crumbs: Array<[string, string]> = [['Historie', '#/historie']];
  if (day) crumbs.push([shortDate(parseDay(day)), href('/historie', { day })]);
  if (session) crumbs.push(['Zápis', '']);

  root.innerHTML = `
    ${pageHeader(session ? 'Zápis tréninku' : day ? longDate(parseDay(day)) : 'Historie',
      crumbs)}
    <div class="grid grid-cols-1 gap-4 xl:grid-cols-2">
      ${frame('calendar', 'Šest týdnů', 'Minuty odměřené práce po dnech; klepni na den.',
        'Kalendář tréninků za posledních šest týdnů, minuty práce po dnech')}
      ${frame('weekly', 'Cviky po týdnech', 'Kolikrát který cvik; klepni na týden.',
        'Počet cviků po týdnech za posledních šest týdnů')}
    </div>
    <p class="mt-2"><a href="#/analyza" class="${BTN.ghost}" data-testid="to-analyses">Trendy,
      chyby a rekordy v Analýzách</a></p>
    ${day ? dayCard(day, daySessions) : ''}
    ${session ? sessionCard(session) : ''}
    <div class="${CARD} mt-4">
      <h2 class="text-xl font-bold text-gray-900 dark:text-white">Záloha deníku</h2>
      <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">Deník žije jen v tomto
        prohlížeči. Stáhni si zálohu, nebo ji nahraj na jiném zařízení.</p>
      <div class="mt-4 flex flex-col gap-3 sm:flex-row">
        <button type="button" class="${BTN.secondary}" data-action="export"
          data-testid="export">${icon('download', 'mr-2 h-5 w-5')}Stáhnout zálohu (JSON)</button>
        <label class="${BTN.secondary} cursor-pointer" data-testid="import-label">
          ${icon('upload', 'mr-2 h-5 w-5')}Nahrát zálohu
          <input type="file" accept="application/json,.json" class="sr-only"
            data-testid="import" /></label>
      </div>
    </div>
    ${sessions.length === 0 ? `<p class="mt-4 text-sm text-gray-500 dark:text-gray-400"
      data-testid="history-empty">Deník je zatím prázdný. Zapni kameru, nebo spusť
      sestavu.</p>` : ''}`;

  const charts: Chart[] = [];
  const render = () => {
    charts.splice(0).forEach((c) => c.dispose());
    const t = themeTokens();
    const cal = ecInit($('[data-chart="calendar"]', root));
    if (cal) {
      const data = dailyMinutes(sessions, today, WEEKS);
      const max = Math.max(10, ...data.map((d) => d[1]));
      cal.set({
        tooltip: {
          formatter: (p: { value: [string, number] }) =>
            `${shortDate(parseDay(p.value[0]))}: ${p.value[1]} min práce`,
        },
        visualMap: {
          show: false, min: 0, max,
          inRange: { color: [t.grid, t.accent] },
        },
        calendar: {
          range: [data[0][0], data[data.length - 1][0]],
          orient: 'horizontal',
          cellSize: ['auto', 28],
          top: 30, left: 30, right: 10, bottom: 10,
          dayLabel: { firstDay: 1, nameMap: ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'],
            color: t.muted },
          monthLabel: { color: t.muted, nameMap: 'cs' },
          yearLabel: { show: false },
          itemStyle: { color: t.surface, borderColor: t.surface, borderWidth: 3 },
          splitLine: { show: false },
        },
        series: [{
          type: 'heatmap',
          coordinateSystem: 'calendar',
          data,
          itemStyle: { borderRadius: 4 },
        }],
      });
      cal.chart.on('click', (p) => {
        const v = (p as unknown as { value: [string, number] }).value;
        go('/historie', { day: v[0] });
      });
      charts.push(cal);
    }
    const wk = ecInit($('[data-chart="weekly"]', root));
    if (wk) {
      const w = weeklyByExercise(sessions, today, WEEKS);
      wk.set({
        color: t.palette,
        tooltip: { trigger: 'axis' },
        legend: { textStyle: { color: t.ink }, top: 0 },
        grid: { left: 30, right: 10, top: 40, bottom: 30 },
        xAxis: {
          type: 'category',
          data: w.weeks.map((d) => shortDate(parseDay(d))),
          axisLabel: { color: t.muted },
          axisLine: { lineStyle: { color: t.grid } },
        },
        yAxis: {
          type: 'value', minInterval: 1,
          axisLabel: { color: t.muted },
          splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
        },
        series: EXERCISES.map((ex) => ({
          type: 'bar', stack: 'all', name: EXERCISE_NAME[ex], data: w.series[ex],
          barMaxWidth: 28,
        })),
      });
      wk.chart.on('click', (p) => {
        const i = (p as unknown as { dataIndex: number }).dataIndex;
        go('/historie', { day: w.weeks[i] });
      });
      charts.push(wk);
    }
    root.dataset.charts = String(charts.length);
  };
  // Charts initialise once the page has laid out (not on rAF, which hidden tabs hold back).
  const t1 = setTimeout(render, 30);
  const t2 = setTimeout(() => charts.forEach((c) => c.chart.resize()), 300);
  const onTheme = () => render();
  window.addEventListener('dark-mode', onTheme);

  const fileInput = root.querySelector<HTMLInputElement>('[data-testid="import"]')!;
  const onFile = async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const r = journal.importJson(await f.text());
      toast(`Nahráno: ${r.added} nových, ${r.duplicates} už v deníku, `
        + `${r.conflicts} sporných.`);
      go('/historie', { t: String(Date.now()) });
    } catch (e) {
      toast(`Zálohu nejde nahrát: ${(e as Error).message}`);
    }
  };
  fileInput.addEventListener('change', onFile);

  const unbind = onAction(root, {
    max: (el) => {
      const box = el.closest<HTMLElement>('[data-frame]')!;
      const on = box.classList.toggle('viz-max');
      el.setAttribute('aria-pressed', String(on));
      if (on) el.focus();
      setTimeout(() => charts.forEach((c) => c.chart.resize()), 50);
    },
    export: () => {
      const blob = new Blob([journal.exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `prismatic-boxer-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    delete: (el) => {
      if (el.dataset.armed !== 'true') {
        el.dataset.armed = 'true';
        el.textContent = 'Opravdu smazat? Klepni znovu';
        return;
      }
      const id = el.dataset.id!;
      const s = journal.get(id);
      journal.remove(id);
      toast('Zápis smazán.', {
        action: 'Vrátit',
        run: () => {
          if (s) journal.save(s);
          go('/historie', { day: s?.day, session: s?.id });
        },
      });
      go('/historie', { day: s?.day });
    },
  });
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Escape') return;
    const max = root.querySelector<HTMLElement>('.viz-max');
    if (!max) return;
    max.classList.remove('viz-max');
    max.querySelector<HTMLElement>('[data-action="max"]')?.focus();
    setTimeout(() => charts.forEach((c) => c.chart.resize()), 50);
  };
  document.addEventListener('keydown', onKey);

  return () => {
    clearTimeout(t1);
    clearTimeout(t2);
    unbind();
    fileInput.removeEventListener('change', onFile);
    window.removeEventListener('dark-mode', onTheme);
    document.removeEventListener('keydown', onKey);
    charts.forEach((c) => c.dispose());
  };
}

function frame(id: string, title: string, hint: string, aria: string): string {
  return `<div class="${CARD} bg-white dark:bg-gray-800" data-frame="${id}">
    <div class="mb-2 flex items-start justify-between gap-2">
      <div><h2 class="text-lg font-bold text-gray-900 dark:text-white">${esc(title)}</h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">${esc(hint)}</p></div>
      <button type="button" class="glove inline-flex items-center justify-center rounded-lg
        text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
        data-action="max" aria-pressed="false" aria-label="Zvětšit graf (Esc vrátí)"
        data-testid="max-${id}">${icon('expand', 'h-5 w-5')}</button>
    </div>
    <div class="h-64 w-full" data-chart="${id}" data-testid="chart-${id}" role="img"
      aria-label="${esc(aria)}"></div>
  </div>`;
}

function dayCard(day: string, list: Session[]): string {
  const rows = list.map((s) => `
    <tr class="border-b border-gray-200 dark:border-gray-700">
      <td class="px-4 py-3 whitespace-nowrap">${esc(timeOf(s.startedAt))}</td>
      <td class="px-4 py-3 font-medium text-gray-900 dark:text-white">${esc(s.blocks
        .map((b) => EXERCISE_NAME[b.exercise]).join(' → '))}</td>
      <td class="digits px-4 py-3">${esc(clock(s.totals.workMs))}</td>
      <td class="digits px-4 py-3">${repsOf(s, 'pushups')}</td>
      <td class="px-4 py-3">${esc(SOURCE_TEXT[s.source] ?? s.source)}</td>
      <td class="px-4 py-3 text-right"><a class="${BTN.ghost}" data-testid="open-session"
        href="${href('/historie', { day, session: s.id })}">Detail</a></td>
    </tr>`).join('');
  return `<div class="${CARD} mt-4" data-testid="day-card" data-day="${esc(day)}">
    <h2 class="mb-3 text-xl font-bold text-gray-900 dark:text-white">Tréninky dne
      ${esc(shortDate(parseDay(day)))}</h2>
    ${list.length === 0
      ? `<p class="text-sm text-gray-500 dark:text-gray-400" data-testid="day-empty">V tento
          den žádný trénink.</p>`
      : `<div class="relative overflow-x-auto"><table class="w-full text-left text-sm text-gray-500
          dark:text-gray-400">
          <thead class="bg-gray-50 text-xs text-gray-700 uppercase dark:bg-gray-700
            dark:text-gray-400"><tr>
            <th scope="col" class="px-4 py-3">Čas</th><th scope="col" class="px-4 py-3">Cviky</th>
            <th scope="col" class="px-4 py-3">Práce</th>
            <th scope="col" class="px-4 py-3">Kliky</th>
            <th scope="col" class="px-4 py-3">Zdroj</th>
            <th scope="col" class="px-4 py-3"><span class="sr-only">Akce</span></th>
          </tr></thead><tbody>${rows}</tbody></table></div>`}
  </div>`;
}

function sessionCard(s: Session): string {
  const blocks = s.blocks.map((b) => {
    const detail = detailChips(b.detail);
    const faults = Object.entries(b.faults ?? {}).filter(([, v]) => v > 0)
      .map(([k, v]) => `<li><a
        href="${href('/slovnik', { term: k })}" class="inline-flex min-h-11 items-center underline
        decoration-dotted underline-offset-4" data-testid="fault-link">${esc(FAULT_TEXT[k as Fault]
        ?? k)}</a>: ${v}×</li>`).join('');
    return `<li class="py-3" data-testid="session-block" data-exercise="${b.exercise}">
      <p class="font-semibold text-gray-900 dark:text-white">${esc(EXERCISE_NAME[b.exercise])}
      </p>
      <p class="digits text-sm text-gray-500 dark:text-gray-400">Práce ${b.workMs === null
        ? 'neměřeno' : esc(clock(b.workMs))} · pauza ${esc(clock(b.restMs))} · ${b.sets}
        ${b.exercise === 'shadowbox' ? 'kol' : 'sérií'}${b.reps !== null
        ? ` · ${countOf(b.exercise, b.reps)}` : ''}</p>
      ${detail ? `<p class="mt-1 flex flex-wrap gap-1">${detail}</p>` : ''}
      ${faults ? `<ul class="mt-1 list-inside list-disc text-sm text-yellow-700
        dark:text-yellow-300">${faults}</ul>` : ''}
    </li>`;
  }).join('');
  return `<div class="${CARD} mt-4" data-testid="session-card" data-id="${esc(s.id)}">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div><h2 class="text-xl font-bold text-gray-900 dark:text-white">${esc(
        longDate(parseDay(s.day)))}, ${esc(timeOf(s.startedAt))}</h2>
        <p class="text-sm text-gray-500 dark:text-gray-400">${esc(SOURCE_TEXT[s.source]
          ?? s.source)} · práce ${esc(duration(s.totals.workMs))}${s.totals.workIncomplete
          ? ' (kliky neměřeny)' : ''} · pauzy ${esc(duration(s.totals.restMs))}</p></div>
      <button type="button" class="${BTN.danger}" data-action="delete" data-id="${esc(s.id)}"
        data-testid="delete-session" data-armed="false">${icon('trash', 'mr-2 h-5 w-5')}
        Smazat</button>
    </div>
    <ul class="mt-2 divide-y divide-gray-200 dark:divide-gray-700">${blocks}</ul>
  </div>`;
}
