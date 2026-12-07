import { metric } from '../biomech/metrics';
import { DEMO_FPS, DEMO_WINDOW_S, DemoStream } from '../entities/demo';
import { buildWorld, search, type World } from '../entities/registry';
import { entityHref, kindHref, parseEntityPath } from '../entities/route';
import type { ChartSpec, Entity, Kind } from '../entities/types';
import { journal } from './adapters';
import { ecInit, themeTokens } from './charts';
import { onAction, pageHeader, setCrumbs } from './dom';
import { entityCard, hubHtml, indexHtml, pageHtml, type PageState } from './entity-html';
import { FIGURE_AT, figureSvg } from './figure';
import { go, setParams, type Route } from './router';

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

function renderMissing(root: HTMLElement, k: Kind | undefined, id: string | undefined):
  () => void {
  root.innerHTML = `${pageHeader('Stránka neexistuje', [LIBRARY, HUB])}
    <p class="text-base text-gray-700 dark:text-gray-300" data-testid="entity-missing">${k
      ? `${k.one} „${id}“ v tabulce není: možná byl přejmenován.` : 'Takový druh stránek '
        + 'neznáme.'} Pokračuj <a href="${k ? kindHref(k.id) : '#/k'}" class="font-medium
      text-primary-800 underline dark:text-primary-400">${k ? `na seznam: ${k.title}`
        : 'do rejstříku'}</a>.</p>`;
  titled(root, 'Stránka neexistuje');
  return () => undefined;
}

function renderIndex(root: HTMLElement, w: World, k: Kind, route: Route): () => void {
  const asked = route.params.get('f');
  const facet = asked && w.rows(k.id).some((e) => e.facet === asked) ? asked : null;
  let q = route.params.get('q') ?? '';
  root.innerHTML = `${pageHeader(`Všechny: ${k.title}`, [LIBRARY, HUB, [k.title,
    kindHref(k.id)]])}${indexHtml(w, k, q, facet)}`;
  titled(root, k.title);
  const list = root.querySelector<HTMLElement>('[data-testid="entity-list"]')!;
  const count = root.querySelector<HTMLElement>('[data-testid="entity-count"]')!;
  const paint = () => {
    const found = search(w, k.id, q, facet);
    count.textContent = found.length ? `${found.length} z ${w.rows(k.id).length}`
      : k.personal && !w.rows(k.id).length ? 'Deník je zatím prázdný: zatrénuj si a tvé '
        + 'tréninky se tu objeví.' : 'Nic takového tu není. Zkus jiné slovo.';
    list.innerHTML = found.map((e) => entityCard(e, w)).join('');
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

/** A demo chart: the stream, its window, the chosen metric and side, paused off screen. */
function mountDemo(box: HTMLElement, c: ChartSpec & { type: 'demo' }, s: PageState,
  dispose: Array<() => void>): { toggle(): boolean } {
  const chart = ecInit(box)!;
  const id = c.metrics.includes(s.metric ?? '') ? s.metric! : c.metrics[0];
  const m = metric(id);
  const side = m.sided ? s.side : 0;
  const stream = new DemoStream(c.motion, c.boxing);
  const data: Array<[number, number | null]> = [];
  const keep = DEMO_WINDOW_S * DEMO_FPS;
  const t = themeTokens();
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) {
      stream.step();
      data.push([Math.round(stream.t) / 1000, stream.value(id, side)]);
    }
    data.splice(0, Math.max(0, data.length - keep));
    box.dataset.points = String(Number(box.dataset.points) + frames);
  };
  chart.set({
    grid: { left: 48, right: 16, top: 24, bottom: 32 },
    tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${v?.toFixed?.(m.digits) ?? '–'} `
      + `${m.unit}` },
    xAxis: { type: 'value', name: 's', min: 'dataMin', max: 'dataMax',
      axisLabel: { color: t.muted }, splitLine: { lineStyle: { color: t.grid } } },
    yAxis: { type: 'value', name: m.unit, scale: true, axisLabel: { color: t.muted },
      splitLine: { lineStyle: { color: t.grid } } },
    series: [{
      type: 'line', name: m.label, showSymbol: false, data: [], connectNulls: false,
      lineStyle: { width: 2, color: t.palette[side] }, itemStyle: { color: t.palette[side] },
      markLine: { symbol: 'none', silent: true, lineStyle: { type: 'dashed', color: t.muted },
        label: { color: t.ink, formatter: '{b}' },
        data: (c.lines[id] ?? []).map((l) => ({ name: `${l.name} ${l.value}`, yAxis: l.value })) },
    }],
  });
  const draw = () => chart.live({ series: [{ data: [...data] }] });
  let running = false;
  let timer = 0;
  // What the reader wants (the pause button); the screen decides whether it may run.
  let wanted = !reduced();
  let visible = true;
  const step = () => {
    advance(Math.round(DEMO_FPS / 10));
    draw();
  };
  const sync = () => {
    const on = wanted && visible;
    if (on === running) return;
    running = on;
    if (on) timer = window.setInterval(step, 100);
    else clearInterval(timer);
  };
  // Under reduced motion the window is drawn once, still; the reader starts it.
  if (!wanted) {
    advance(keep);
    draw();
  }
  sync();
  const seen = new IntersectionObserver(([en]) => {
    visible = en.isIntersecting;
    sync();
  });
  seen.observe(box);
  dispose.push(() => {
    wanted = false;
    sync();
    seen.disconnect();
    chart.dispose();
  });
  return {
    toggle() {
      wanted = !wanted;
      sync();
      return wanted;
    },
  };
}

/** A journal chart: one bar per training (or block); a bar opens that training's page. */
function mountJournal(box: HTMLElement, c: ChartSpec & { type: 'journal' },
  dispose: Array<() => void>): void {
  const points = c.points(journal.list());
  box.dataset.points = String(points.length);
  if (!points.length) {
    box.hidden = true;
    box.parentElement!.querySelector<HTMLElement>('[data-testid="chart-empty"]')!.hidden = false;
    box.parentElement!.querySelector<HTMLElement>('[data-testid="chart-empty"]')!
      .classList.remove('hidden');
    return;
  }
  const chart = ecInit(box)!;
  const t = themeTokens();
  chart.set({
    grid: { left: 48, right: 16, top: 24, bottom: 48 },
    tooltip: { trigger: 'item', formatter: (p: { name: string; value: number }) =>
      `${p.name}: ${p.value} ${c.unit}` },
    xAxis: { type: 'category', data: points.map((p) => p.label),
      axisLabel: { color: t.muted, rotate: points.length > 6 ? 30 : 0 } },
    yAxis: { type: 'value', name: c.unit, axisLabel: { color: t.muted },
      splitLine: { lineStyle: { color: t.grid } } },
    series: [{ type: 'bar', data: points.map((p) => p.value), itemStyle: { color: t.accent },
      cursor: 'pointer' }],
  });
  chart.chart.on('click', (p) => {
    const session = points[(p as { dataIndex: number }).dataIndex]?.session;
    if (session) go(entityHref({ kind: 'session', id: session }).slice(1));
  });
  dispose.push(() => chart.dispose());
}

function stateOf(route: Route): PageState {
  const p = route.params;
  const open = p.get('open');
  return {
    open: open === null ? null : open.split(',').filter(Boolean),
    at: Math.min(1, Math.max(0, Number(p.get('t') ?? FIGURE_AT) || 0)),
    metric: p.get('m'),
    side: p.get('side') === '1' ? 1 : 0,
    max: p.get('max'),
  };
}

function renderPage(root: HTMLElement, w: World, e: Entity, route: Route): () => void {
  const k = w.kind(e.kind)!;
  const s = stateOf(route);
  let dispose: Array<() => void> = [];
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

  const charts: Array<{ toggle(): boolean } | null> = [];
  // The sections open as drawn: a <details> drawn open fires its toggle on insertion, which is no
  // choice of the reader's and must not write `open=` into the address.
  const openNow = () => [...root.querySelectorAll<HTMLDetailsElement>('details[data-section]')]
    .filter((x) => x.open).map((x) => x.dataset.section!).join(',');
  let drawn = '';
  const mount = () => {
    dispose.forEach((d) => d());
    dispose = [];
    stopFigure();
    root.innerHTML = pageHtml(w, e, s);
    drawn = openNow();
    setCrumbs([LIBRARY, [k.title, kindHref(k.id)], [e.title, entityHref(e)]]);
    charts.length = 0;
    e.charts.forEach((c, i) => {
      const box = root.querySelector<HTMLElement>(`[data-testid="entity-chart"][data-chart-index=`
        + `"${i}"] [data-chart]`)!;
      if (c.type === 'demo') charts.push(mountDemo(box, c, s, dispose));
      else {
        mountJournal(box, c, dispose);
        charts.push(null);
      }
    });
    root.dataset.charts = String(e.charts.length);
    root.querySelector<HTMLInputElement>('[data-testid="figure-at"]')?.addEventListener('input',
      (ev) => {
        stopFigure();
        s.at = Number((ev.target as HTMLInputElement).value) / 100;
        drawFigure();
        setParams({ t: s.at.toFixed(2) });
      });
    root.querySelectorAll<HTMLSelectElement>('[data-testid="chart-metric"]').forEach((sel) =>
      sel.addEventListener('change', () => {
        s.metric = sel.value;
        setParams({ m: sel.value });
        remount();
      }));
  };
  const remount = () => {
    const y = window.scrollY;
    mount();
    window.scrollTo(0, y);
  };

  const onToggle = (ev: Event) => {
    const d = ev.target as HTMLElement;
    const now = openNow();
    if (!d.matches('details[data-section]') || now === drawn) return;
    drawn = now;
    s.open = now ? now.split(',') : [];
    setParams({ open: now });
  };
  const setMax = (what: string | null) => {
    s.max = what;
    setParams({ max: what });
    remount();
    const target = what === 'figure' ? '[data-testid="figure-max"]'
      : what ? `[data-chart-index="${what.slice(6)}"] [data-testid="chart-max"]` : null;
    if (target) root.querySelector<HTMLElement>(target)?.focus();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && s.max) setMax(null);
  };

  mount();
  titled(root, e.title);
  if (e.figure && !route.params.has('t') && !reduced()) playFigure();
  root.addEventListener('toggle', onToggle, true);
  document.addEventListener('keydown', onKey);
  const unbind = onAction(root, {
    'figure-play': () => (playing ? stopFigure() : playFigure()),
    'figure-max': () => setMax(s.max === 'figure' ? null : 'figure'),
    'chart-max': (el) => {
      const i = el.closest<HTMLElement>('[data-chart-index]')!.dataset.chartIndex;
      setMax(s.max === `chart-${i}` ? null : `chart-${i}`);
    },
    'chart-side': (el) => {
      s.side = Number(el.dataset.side);
      setParams({ side: String(s.side) });
      remount();
    },
    'chart-pause': (el) => {
      const i = Number(el.closest<HTMLElement>('[data-chart-index]')!.dataset.chartIndex);
      const on = charts[i]!.toggle();
      el.setAttribute('aria-pressed', String(!on));
      el.setAttribute('aria-label', on ? 'Pozastavit graf' : 'Spustit graf');
    },
  });
  return () => {
    stopFigure();
    dispose.forEach((d) => d());
    unbind();
    root.removeEventListener('toggle', onToggle, true);
    document.removeEventListener('keydown', onKey);
    delete root.dataset.charts;
  };
}

/** #/k, #/k/<kind>, #/k/<kind>/<id>. */
export function renderEntities(root: HTMLElement, route: Route): () => void {
  const at = parseEntityPath(route.path) ?? {};
  const w = buildWorld({ sessions: journal.list() });
  if (!at.kind) return renderHub(root, w);
  const k = w.kind(at.kind);
  if (!k) return renderMissing(root, undefined, undefined);
  if (at.id === undefined) return renderIndex(root, w, k, route);
  const e = w.get({ kind: k.id, id: at.id });
  return e ? renderPage(root, w, e, route) : renderMissing(root, k, at.id);
}

