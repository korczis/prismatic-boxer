import { metric } from '../biomech/metrics';
import { axisOf, DEMO_FPS, DEMO_WINDOW_S, DemoStream } from '../entities/demo';
import { constantText, decimal } from '../entities/derive';
import { buildWorld, search, type World } from '../entities/registry';
import { entityHref, kindHref, parseEntityPath } from '../entities/route';
import type { ChartSpec, Entity, Kind } from '../entities/types';
import { journal } from './adapters';
import { ecInit, themeTokens } from './charts';
import { esc, icon, onAction, pageHeader, setCrumbs } from './dom';
import {
  chartBoxClass, chartText, chosenMetric, chosenSide, entityCard, facetsHtml, frameClass, hubHtml, indexHtml,
  maxIcon, maxLabel, missingHtml, pageHtml, sideClass, type PageState,
} from './entity-html';
import { FIGURE_AT, figureSlotClass, figureSvg } from './figure';
import { go, setParams, type Route } from './router';
import { loadSkeleton } from '../viz3d/panel';

/**
 * The entity pages' view (#/k, #/k/<kind>, #/k/<kind>/<id>): it mounts the text of
 * entity-html.ts and drives what moves. The figure plays and scrubs, the demo charts stream the
 * synthetic athlete through the kernel's twin, the journal charts drill into a training, and
 * every choice (sections, moment, metric, side, full screen, search, filter) lives in the address.
 */
const TITLE = 'Prismatic BoxER';
const LIBRARY: [string, string] = ['Knihovna', '#/knihovna'];
const HUB: [string, string] = ['Rejstřík', '#/k'];

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function titled(root: HTMLElement, title: string): void {
  document.title = `${title} · ${TITLE}`;
  document.getElementById('announce')!.textContent = title;
  root.dataset.entityTitle = title;
}

function renderHub(root: HTMLElement, w: World): () => void {
  root.innerHTML = `${pageHeader('Rejstřík stránek', [LIBRARY, HUB])}${hubHtml(w)}`;
  titled(root, 'Rejstřík stránek');
  return () => undefined;
}

function renderMissing(root: HTMLElement, k?: Kind, id?: string): () => void {
  root.innerHTML = `${pageHeader('Stránka neexistuje', [LIBRARY, HUB])}${missingHtml(k, id)}`;
  titled(root, 'Stránka neexistuje');
  return () => undefined;
}

function renderIndex(root: HTMLElement, w: World, k: Kind, route: Route): () => void {
  const asked = route.params.get('f');
  const facet = asked && w.rows(k.id).some((e) => e.facet === asked) ? asked : null;
  let q = route.params.get('q') ?? '';
  root.innerHTML = `${pageHeader(`Všechny: ${k.title}`, [LIBRARY, HUB, [k.title,
    kindHref(k.id)]])}${indexHtml(w, k, q)}`;
  titled(root, k.title);
  const list = root.querySelector<HTMLElement>('[data-testid="entity-list"]')!;
  const count = root.querySelector<HTMLElement>('[data-testid="entity-count"]')!;
  const groups = root.querySelector<HTMLElement>('[data-bind="facets"]')!;
  const paint = () => {
    const found = search(w, k.id, q, facet);
    count.textContent = found.length ? `${found.length} z ${w.rows(k.id).length}`
      : k.personal && !w.rows(k.id).length ? 'Deník je zatím prázdný: zatrénuj si a tvé '
        + 'tréninky se tu objeví.' : 'Nic takového tu není. Zkus jiné slovo.';
    list.innerHTML = found.map((e) => entityCard(e, w)).join('');
    groups.innerHTML = facetsHtml(w, k, q, facet);
  };
  paint();
  const input = root.querySelector<HTMLInputElement>('#entity-q')!;
  input.addEventListener('input', () => {
    q = input.value;
    setParams({ q: q || null });
    paint();
  });
  root.querySelector('form')!.addEventListener('submit', (ev) => ev.preventDefault());
  return () => undefined;
}

/** A mounted chart: redrawn in the page's colours, and for a live one its metric and stream. */
interface Mounted {
  /** Draws the chart again in the current theme. */
  paint(): void;
  /** Shows the metric and the side the page's state names; the stream goes on as it was. */
  choose?(): void;
  /** Starts or pauses the stream; whether it now runs. */
  toggle?(): boolean;
  dispose(): void;
}

/** A demo chart: the stream, its window, the chosen metric and side, paused off screen. */
function mountDemo(box: HTMLElement, c: ChartSpec & { type: 'demo' }, s: PageState): Mounted {
  const chart = ecInit(box)!;
  const stream = new DemoStream(c.motion, c.boxing);
  const data: Array<[number, number | null]> = [];
  const keep = DEMO_WINDOW_S * DEMO_FPS;
  let m = metric(chosenMetric(c, s));
  let side = 0;
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      stream.step();
      data.push([Math.round(stream.t) / 1000, stream.value(m.id, side)]);
    }
    data.splice(0, Math.max(0, data.length - keep));
    box.dataset.points = String(Number(box.dataset.points) + frames);
  };
  const paint = () => {
    const t = themeTokens();
    const lines = c.lines[m.id];
    const axis = (v: { min: number; max: number }) =>
      axisOf([v.min, v.max, ...lines.map((l) => l.value)]);
    chart.set({
      animation: false,
      grid: { left: 56, right: 16, top: 28, bottom: 32 },
      tooltip: { trigger: 'axis', valueFormatter: (v: unknown) => (Number.isFinite(v)
        ? `${decimal(v as number, m.digits)} ${m.unit}` : '–') },
      xAxis: { type: 'value', name: 's', min: 'dataMin', max: 'dataMax',
        axisLabel: { color: t.muted, formatter: (v: number) => decimal(v, 0),
          showMinLabel: false, showMaxLabel: false },
        splitLine: { lineStyle: { color: t.grid } } },
      yAxis: { type: 'value', name: m.unit, nameTextStyle: { color: t.muted },
        min: (v: { min: number; max: number }) => axis(v)?.min,
        max: (v: { min: number; max: number }) => axis(v)?.max,
        axisLabel: { color: t.muted, formatter: (v: number) => decimal(v) },
        splitLine: { lineStyle: { color: t.grid } } },
      series: [{
        type: 'line', name: m.label, showSymbol: false, data: [...data], connectNulls: false,
        lineStyle: { width: 2, color: t.palette[side] }, itemStyle: { color: t.palette[side] },
        markLine: { symbol: 'none', silent: true,
          lineStyle: { type: 'dashed', width: 2, color: t.accent },
          label: { color: t.ink, formatter: '{b}', position: 'insideStartTop' },
          data: lines.map((l) => ({ name: `${l.name} ${constantText(l.name)}`, yAxis: l.value })) },
      }],
    });
  };
  const choose = () => {
    m = metric(chosenMetric(c, s));
    side = m.sided ? chosenSide(c, s) : 0;
    box.dataset.metric = m.id;
    // The window starts full, so the new curve is there at once, also when the stream is paused.
    data.length = 0;
    advance(keep);
    paint();
  };
  let running = false;
  let timer = 0;
  // What the reader wants (the pause button); the screen decides whether it may run. Under
  // reduced motion the window stands still until the reader starts it.
  let wanted = !reduced();
  let visible = true;
  const step = () => {
    advance(Math.round(DEMO_FPS / 10));
    chart.live({ series: [{ data: [...data] }] });
  };
  const sync = () => {
    const on = wanted && visible;
    if (on === running) return;
    running = on;
    if (on) timer = window.setInterval(step, 100);
    else clearInterval(timer);
  };
  choose();
  sync();
  const seen = new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    sync();
  });
  seen.observe(box);
  return {
    paint,
    choose,
    toggle() {
      wanted = !wanted;
      sync();
      return wanted;
    },
    dispose() {
      wanted = false;
      sync();
      seen.disconnect();
      chart.dispose();
    },
  };
}

/** A journal chart: one bar per training (or block); a training's bar opens its page. */
function mountJournal(box: HTMLElement, c: ChartSpec & { type: 'journal' }): Mounted | null {
  const points = c.points(journal.list());
  box.dataset.points = String(points.length);
  if (!points.length) {
    box.hidden = true;
    box.parentElement!.querySelector<HTMLElement>('[data-testid="chart-empty"]')!.hidden = false;
    return null;
  }
  const chart = ecInit(box)!;
  const paint = () => {
    const t = themeTokens();
    chart.set({
      grid: { left: 56, right: 16, top: 28, bottom: 48 },
      // ECharts writes a tooltip as HTML, and the labels come from the journal.
      tooltip: { trigger: 'item', formatter: (p: { name: string; value: number }) =>
        esc(`${p.name}: ${decimal(p.value)} ${c.unit}`) },
      xAxis: { type: 'category', data: points.map((p) => p.label),
        axisLabel: { color: t.muted, rotate: points.length > 6 ? 30 : 0 } },
      yAxis: { type: 'value', name: c.unit, nameTextStyle: { color: t.muted, align: 'left' },
        axisLabel: { color: t.muted, formatter: (v: number) => decimal(v) },
        splitLine: { lineStyle: { color: t.grid } } },
      series: [{ type: 'bar', data: points.map((p) => p.value), itemStyle: { color: t.accent },
        barMaxWidth: 96, cursor: c.blocks ? 'default' : 'pointer' }],
    });
  };
  paint();
  chart.chart.on('click', (p) => {
    const session = points[(p as { dataIndex: number }).dataIndex]?.session;
    if (session) go(entityHref({ kind: 'session', id: session }).slice(1));
  });
  return { paint, dispose: () => chart.dispose() };
}

function stateOf(route: Route): PageState {
  const p = route.params;
  const open = p.get('open');
  return {
    open: open === null ? null : open.split(',').filter(Boolean),
    at: Math.min(1, Math.max(0, Number(p.get('t') ?? FIGURE_AT) || 0)),
    metric: p.get('m'),
    side: p.has('side') ? Number(p.get('side') === '1') : null,
    max: p.get('max'),
  };
}

function renderPage(root: HTMLElement, w: World, e: Entity, route: Route): () => void {
  const k = w.kind(e.kind)!;
  const s = stateOf(route);
  let playing = false;
  let frame = 0;

  const stopFigure = () => {
    playing = false;
    cancelAnimationFrame(frame);
    root.querySelector('[data-testid="figure-play"]')?.setAttribute('aria-pressed', 'false');
  };
  const drawFigure = () => {
    const slot = root.querySelector<HTMLElement>('[data-bind="figure"]');
    if (!slot || !e.figure) return;
    slot.innerHTML = figureSvg(e.figure, { at: s.at, title: e.title });
    root.querySelector<HTMLInputElement>('[data-testid="figure-at"]')!.value = String(
      Math.round(s.at * 100));
  };
  const playFigure = () => {
    if (!e.figure) return;
    playing = true;
    root.querySelector('[data-testid="figure-play"]')!.setAttribute('aria-pressed', 'true');
    // A third of real speed: a jab takes 0.3 s, too fast to follow.
    const span = 3 * (e.figure.to - e.figure.from);
    const t0 = performance.now() - s.at * span;
    const tick = (now: number) => {
      if (!playing) return;
      s.at = ((now - t0) % span) / span;
      drawFigure();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  root.innerHTML = pageHtml(w, e, s);
  loadSkeleton(root);
  setCrumbs([LIBRARY, [k.title, kindHref(k.id)], [e.title, entityHref(e)]]);
  titled(root, e.title);

  // The sections open as drawn: a <details> drawn open fires its toggle on insertion, which is no
  // choice of the reader's and must not write `open=` into the address.
  const openNow = () => [...root.querySelectorAll<HTMLDetailsElement>('details[data-section]')]
    .filter((x) => x.open).map((x) => x.dataset.section!).join(',');
  let drawn = openNow();
  const onToggle = (ev: Event) => {
    const d = ev.target as HTMLElement;
    const now = openNow();
    if (!d.matches('details[data-section]') || now === drawn) return;
    drawn = now;
    s.open = now ? now.split(',') : [];
    setParams({ open: now });
  };

  const cards = [...root.querySelectorAll<HTMLElement>('[data-testid="entity-chart"]')];
  const boxOf = (card: HTMLElement) => card.querySelector<HTMLElement>('[data-chart]')!;
  const charts = e.charts.map((c, i) => (c.type === 'demo' ? mountDemo(boxOf(cards[i]), c, s)
    : mountJournal(boxOf(cards[i]), c)));
  root.dataset.charts = String(charts.length);
  const onTheme = () => charts.forEach((c) => c?.paint());

  /** The pause button says what it does next. */
  const showRunning = (button: HTMLElement, on: boolean) => {
    button.setAttribute('aria-pressed', String(!on));
    button.setAttribute('aria-label', on ? 'Pozastavit graf' : 'Spustit graf');
    button.innerHTML = icon(on ? 'pause' : 'play', 'h-6 w-6');
  };
  root.querySelectorAll<HTMLElement>('[data-testid="chart-pause"]')
    .forEach((b) => showRunning(b, !reduced()));

  // A choice changes the chart in place: the stream, the focus, the opened lists and the figure
  // stay as they are.
  const choose = () => e.charts.forEach((c, i) => {
    if (c.type !== 'demo') return;
    charts[i]!.choose!();
    const id = chosenMetric(c, s);
    cards[i].querySelector('[data-testid="chart-text"]')!.innerHTML = chartText(c, id);
    const sides = cards[i].querySelector<HTMLElement>('[data-testid="chart-sides"]');
    if (sides) sides.hidden = !metric(id).sided;
    cards[i].querySelectorAll<HTMLElement>('[data-action="chart-side"]').forEach((b, side) => {
      b.setAttribute('aria-pressed', String(side === s.side));
      b.className = sideClass(side, side === s.side);
    });
  });
  root.querySelectorAll<HTMLSelectElement>('[data-testid="chart-metric"]').forEach((sel) =>
    sel.addEventListener('change', () => {
      s.metric = sel.value;
      setParams({ m: sel.value });
      choose();
    }));
  root.querySelector<HTMLInputElement>('[data-testid="figure-at"]')?.addEventListener('input',
    (ev) => {
      stopFigure();
      s.at = Number((ev.target as HTMLInputElement).value) / 100;
      drawFigure();
      setParams({ t: s.at.toFixed(2) });
    });

  /** Lets one figure or chart fill the screen (or none); its button keeps the focus. */
  const setMax = (what: string | null) => {
    const changed = what ?? s.max;
    s.max = what;
    setParams({ max: what });
    const figure = root.querySelector<HTMLElement>('[data-testid="entity-figure"]');
    for (const el of [...(figure ? [figure] : []), ...cards]) {
      const kind = el === figure ? 'figure' : 'chart';
      const key = el === figure ? 'figure' : `chart-${el.dataset.chartIndex}`;
      const on = key === what;
      el.className = frameClass(on);
      el.dataset.max = String(on);
      if (el === figure) {
        el.querySelector('[data-bind="figure"]')!.className = figureSlotClass(on);
      } else boxOf(el).className = chartBoxClass(on);
      const button = el.querySelector<HTMLElement>(`[data-testid="${kind}-max"]`)!;
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('aria-label', maxLabel(on, kind));
      button.innerHTML = maxIcon(on);
      if (key === changed) button.focus();
    }
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && s.max) setMax(null);
  };

  if (e.figure && !route.params.has('t') && !reduced()) playFigure();
  root.addEventListener('toggle', onToggle, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('dark-mode', onTheme);
  const indexOf = (el: HTMLElement) => cards.indexOf(el.closest<HTMLElement>(
    '[data-testid="entity-chart"]')!);
  const unbind = onAction(root, {
    'figure-play': () => (playing ? stopFigure() : playFigure()),
    'figure-max': () => setMax(s.max === 'figure' ? null : 'figure'),
    'chart-max': (el) => {
      const key = `chart-${indexOf(el)}`;
      setMax(s.max === key ? null : key);
    },
    'chart-side': (el) => {
      s.side = Number(el.dataset.side);
      setParams({ side: String(s.side) });
      choose();
    },
    'chart-pause': (el) => showRunning(el, charts[indexOf(el)]!.toggle!()),
  });
  return () => {
    stopFigure();
    charts.forEach((c) => c?.dispose());
    unbind();
    root.removeEventListener('toggle', onToggle, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('dark-mode', onTheme);
    delete root.dataset.charts;
  };
}

/** #/k, #/k/<kind>, #/k/<kind>/<id>. */
export function renderEntities(root: HTMLElement, route: Route): () => void {
  const at = parseEntityPath(route.path) ?? {};
  const w = buildWorld({ sessions: journal.list() });
  if (!at.kind) return renderHub(root, w);
  const k = w.kind(at.kind);
  if (!k) return renderMissing(root);
  if (at.id === undefined) return renderIndex(root, w, k, route);
  const e = w.get({ kind: k.id, id: at.id });
  return e ? renderPage(root, w, e, route) : renderMissing(root, k, at.id);
}

