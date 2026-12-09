/**
 * The live biomechanics charts: wrist speed with every punch's estimated force marked, joint
 * angles, kinetic energy per de Leva segment (stacked), and the elbow's phase plot (angle
 * against angular velocity). Fed from the kernel's Float32Array output, decimated to CHART_HZ so
 * nothing flickers, through the app's one ECharts layer (src/ui/charts.ts).
 *
 * A stable entry point for any page that runs the kernel, the training view and the landing's
 * synthetic athlete alike:
 *
 *   const charts = mountBiomechCharts(el);
 *   const bio = createTsBiomech();            // or kernel.biomech
 *   onFrame((f) => charts.push(f.t, bio.step(f)));
 */
import { ecInit, themeTokens, type Chart, type EChartsOption } from '../ui/charts';
import { evidenceOf, evidenceText, hypotheticalText, isHypothetical, poseRate } from './evidence';
import { format, metric, type ChartRole, type Metric } from './metrics';
import { CHART_HZ, channels, Recorder, WINDOW_S } from './series';

/** One chart of the panel. */
export interface ChartSpec {
  id: string;
  role: ChartRole;
  /** Czech title and the axis unit. */
  title: string;
  unit: string;
  stacked?: boolean;
}

/** The panel's charts, in order; the registry in src/ui/charts.ts declares each id. */
export const CHARTS: readonly ChartSpec[] = [
  { id: 'bio-speed', role: 'speed', title: 'Rychlost zápěstí a síla úderů (≈)', unit: 'm/s' },
  { id: 'bio-angle', role: 'angle', title: 'Úhly loktů a ramen', unit: '°' },
  { id: 'bio-energy', role: 'energy', title: 'Kinetická energie podle segmentů (≈)', unit: 'J',
    stacked: true },
  { id: 'bio-phase', role: 'phase', title: 'Fázový diagram lokte: úhel × ω', unit: '°/s' },
];

type Tokens = ReturnType<typeof themeTokens>;

/** The metrics a chart shows: its channels', the phase plot's angle, and each punch's peak and
 *  force on the speed chart. */
export function chartMetrics(spec: ChartSpec): Metric[] {
  const own = [...new Set(channels(spec.role).map((c) => c.metric))];
  if (spec.role === 'phase') return [metric('elbowAngle'), ...own];
  return spec.role === 'speed' ? [...own, metric('punchSpeed'), metric('punchForce')] : own;
}

/** What a chart may claim at a pose rate: each metric's class and error (src/biomech/evidence.ts),
 *  or that the camera is too slow for it, whose line is then left empty. */
export function chartEvidence(spec: ChartSpec, fps = poseRate()): string {
  return chartMetrics(spec).map((m) => {
    const said = evidenceText(evidenceOf(m, fps));
    return said ? `${m.label}: ${said.cs}` : '';
  }).filter(Boolean).join(' · ');
}

/** Whether a metric's line is hidden at the pose rate now: too slow, or no information. */
const slow = (m: Metric) => evidenceOf(m).slow || evidenceOf(m).uninformative;

const axis = (t: Tokens, name: string, extra: Record<string, unknown> = {}) => ({
  name,
  nameLocation: 'middle',
  nameGap: 22,
  nameTextStyle: { color: t.muted },
  axisLabel: { color: t.muted, hideOverlap: true },
  axisLine: { lineStyle: { color: t.grid } },
  splitLine: { lineStyle: { color: t.grid, type: 'dashed' } },
  ...extra,
});

/** The series of a chart from the recorder: what a live update sends. */
export function seriesFor(spec: ChartSpec, rec: Recorder): EChartsOption['series'] {
  if (spec.role === 'phase') {
    const hidden = chartMetrics(spec).some(slow);
    return [0, 1].map((side) => ({
      id: `${spec.id}-${side}`,
      data: hidden ? [] : rec.phase(`elbowAngle:${side}`, `elbowOmega:${side}`),
    }));
  }
  const lines = channels(spec.role).map((c) => ({ id: c.key,
    data: slow(c.metric) ? [] : rec.series(c.key) }));
  if (spec.role !== 'speed') return lines;
  return [...lines, {
    id: 'punches',
    data: slow(metric('punchSpeed')) ? []
      // untested: no measured rate carries a punch's speed yet (content/quality), so none is drawn
      : rec.punches.map((p) => [p.t / 1000, p.speed, p.force, p.side]),
  }];
}

/** The full option of a chart: axes, legend, tooltip, zoom and the series' styles. */
export function optionFor(spec: ChartSpec, rec: Recorder, t: Tokens): EChartsOption {
  const data = seriesFor(spec, rec) as Array<{ id: string; data: unknown[] }>;
  const common = {
    backgroundColor: 'transparent',
    textStyle: { color: t.ink },
    grid: { left: 44, right: 12, top: 28, bottom: 36 },
    tooltip: {
      trigger: spec.role === 'phase' ? 'item' : 'axis',
      confine: true,
      // A chart of models only (the energies) labels every value it writes.
      valueFormatter: (v: number) => (!Number.isFinite(v) ? '–' : chartMetrics(spec)
        .every(isHypothetical) ? `${v.toFixed(1)} (${hypotheticalText().cs})` : v.toFixed(1)),
    },
    legend: { top: 0, type: 'scroll', textStyle: { color: t.muted, fontSize: 10 },
      itemWidth: 12, itemHeight: 6 },
  };
  if (spec.role === 'phase') {
    const angle = metric('elbowAngle');
    return {
      ...common,
      xAxis: axis(t, `${angle.label} (${angle.unit})`, { type: 'value', scale: true }),
      yAxis: axis(t, '', { type: 'value', scale: true }),
      series: data.map((d, side) => ({
        ...d,
        name: `loket ${side ? 'P' : 'L'}`,
        type: 'scatter',
        symbolSize: 4,
        itemStyle: { color: t.palette[side], opacity: 0.7 },
      })),
    };
  }
  const chans = channels(spec.role);
  const series = data.map((d, i) => {
    if (d.id === 'punches') {
      return {
        ...d,
        name: 'úder (síla ≈ N)',
        type: 'scatter',
        symbolSize: (v: number[]) => 6 + Math.min(14, v[2] / 10),
        itemStyle: { color: t.accent, borderColor: t.ink, borderWidth: 1 },
        tooltip: { trigger: 'item', formatter: (p: { value: number[] }) => {
          const said = (id: string) => evidenceText(evidenceOf(metric(id)))?.cs ?? '';
          // format() writes no speed whose error carries no information.
          return `úder ${p.value[3] ? 'P' : 'L'}: ${format(metric('punchSpeed'), p.value[1])} `
            + `(${said('punchSpeed')}), ≈ ${p.value[2].toFixed(0)} N (${said('punchForce')})`;
        } },
        z: 5,
      };
    }
    return {
      ...d,
      name: chans[i].name,
      type: 'line',
      showSymbol: false,
      sampling: 'lttb',
      lineStyle: { width: 1.5 },
      color: t.palette[i % t.palette.length],
      ...(spec.stacked ? { stack: 'total', areaStyle: { opacity: 0.55 }, lineStyle: { width: 0 } }
        : {}),
    };
  });
  return {
    ...common,
    // The window's ends are not round seconds, so they carry no label.
    xAxis: axis(t, '', { type: 'value', min: 'dataMin', max: 'dataMax', axisLabel: {
      color: t.muted, formatter: '{value} s', showMinLabel: false, showMaxLabel: false } }),
    yAxis: axis(t, '', { type: 'value', scale: !spec.stacked }),
    dataZoom: [{ type: 'inside', xAxisIndex: 0, zoomOnMouseWheel: 'ctrl',
      moveOnMouseWheel: false, filterMode: 'none' }],
    series,
  };
}

export interface BiomechCharts {
  /** Offers one frame's output; the charts redraw at CHART_HZ unless paused. Punches are
   *  marked unless `boxing` is false (arm circles move as fast). */
  push(tMs: number, out: ArrayLike<number>, boxing?: boolean): void;
  pause(on?: boolean): void;
  maximise(on?: boolean): void;
  /** Forgets the recorded window: a new source starts an empty chart. */
  clear(): void;
  dispose(): void;
}

const BTN = 'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border '
  + 'border-gray-200 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-100 '
  + 'focus:ring-4 focus:ring-gray-100 focus:outline-none lg:min-h-9 dark:border-gray-600 '
  + 'dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:ring-gray-700';

/** Renders the panel into `host` (a Flowbite card) and returns its live handle. */
export function mountBiomechCharts(
  host: HTMLElement,
  opts: { hz?: number; windowS?: number } = {},
): BiomechCharts {
  const rec = new Recorder(opts.hz ?? CHART_HZ, opts.windowS ?? WINDOW_S);
  host.innerHTML = `<section class="rounded-lg border border-gray-200 bg-white p-3
    sm:p-4 dark:border-gray-700 dark:bg-gray-800" data-frame="bio-charts"
    data-testid="bio-charts" data-paused="false" data-updates="0">
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <h2 class="text-base font-semibold text-gray-900 dark:text-white">Biomechanika živě</h2>
      <span class="text-xs text-gray-600 dark:text-gray-400">${rec.hz} Hz · posledních
        ${rec.windowS} s · ≈ odhad</span>
      <div class="ms-auto flex gap-2">
        <button type="button" class="${BTN}" data-bio="pause" data-testid="bio-pause"
          aria-pressed="false">Pozastavit</button>
        <button type="button" class="${BTN}" data-bio="max" data-testid="bio-max"
          aria-pressed="false" title="Na celou obrazovku (Esc zavře)">Zvětšit</button>
      </div>
    </div>
    <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
      ${CHARTS.map((c) => `<figure class="flex min-w-0 flex-col">
        <figcaption class="mb-1 text-xs font-medium text-gray-700 dark:text-gray-300">${c.title},
          ${c.unit}<span class="block font-normal text-gray-600 dark:text-gray-400"
            data-ev-chart="${c.id}" data-testid="chart-evidence-${c.id}">${chartEvidence(c)}</span>
          </figcaption>
        <div class="mt-auto h-48 w-full" data-chart="${c.id}" data-testid="chart-${c.id}"
          role="img" aria-label="${c.title}"></div></figure>`).join('')}
    </div></section>`;
  const frame = host.querySelector<HTMLElement>('[data-frame="bio-charts"]')!;
  const pauseBtn = frame.querySelector<HTMLButtonElement>('[data-bio="pause"]')!;
  const maxBtn = frame.querySelector<HTMLButtonElement>('[data-bio="max"]')!;
  const charts = new Map<string, Chart>();
  let paused = false;
  let updates = 0;
  let disposed = false;
  // Scrolled out of view the charts only record: drawing them would cost a phone its battery.
  let seen = true;
  const watch = new IntersectionObserver((es) => {
    seen = es[es.length - 1].isIntersecting;
    if (seen && !paused) redraw();
  });

  const init = () => {
    if (disposed) return;
    const t = themeTokens();
    for (const spec of CHARTS) {
      if (charts.has(spec.id)) continue;
      const c = ecInit(frame.querySelector<HTMLElement>(`[data-chart="${spec.id}"]`)!);
      if (!c) continue;
      c.set(optionFor(spec, rec, t));
      charts.set(spec.id, c);
    }
    frame.dataset.charts = String(charts.size);
  };
  // The layer's rule: render after the box has a size, then settle (never requestAnimationFrame,
  // which a background tab holds back).
  const t1 = setTimeout(init, 30);
  const t2 = setTimeout(() => {
    init();
    charts.forEach((c) => c.chart.resize());
  }, 300);

  const redraw = () => {
    for (const spec of CHARTS) {
      charts.get(spec.id)?.live({ series: seriesFor(spec, rec) });
      const note = frame.querySelector<HTMLElement>(`[data-ev-chart="${spec.id}"]`);
      const said = chartEvidence(spec);
      if (note && note.textContent !== said) note.textContent = said;
    }
    updates++;
    frame.dataset.updates = String(updates);
  };

  const handle: BiomechCharts = {
    push(tMs, out, boxing) {
      if (rec.push(tMs, out, boxing) && !paused && seen) redraw();
    },
    pause(on = !paused) {
      paused = on;
      frame.dataset.paused = String(on);
      pauseBtn.setAttribute('aria-pressed', String(on));
      pauseBtn.textContent = on ? 'Pokračovat' : 'Pozastavit';
      if (!on) redraw();
    },
    maximise(on = !frame.classList.contains('viz-max')) {
      frame.classList.toggle('viz-max', on);
      maxBtn.setAttribute('aria-pressed', String(on));
      maxBtn.textContent = on ? 'Zmenšit' : 'Zvětšit';
      if (on) maxBtn.focus();
      setTimeout(() => charts.forEach((c) => c.chart.resize()), 50);
    },
    clear() {
      rec.clear();
      redraw();
    },
    dispose() {
      disposed = true;
      watch.disconnect();
      clearTimeout(t1);
      clearTimeout(t2);
      document.removeEventListener('keydown', onKey);
      frame.removeEventListener('click', onClick);
      charts.forEach((c) => c.dispose());
      charts.clear();
    },
  };
  const onClick = (ev: Event) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-bio]');
    if (b?.dataset.bio === 'pause') handle.pause();
    else if (b?.dataset.bio === 'max') handle.maximise();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && frame.classList.contains('viz-max')) {
      handle.maximise(false);
      maxBtn.focus();
    }
  };
  watch.observe(frame);
  frame.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  return handle;
}
