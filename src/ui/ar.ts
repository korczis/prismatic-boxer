import {
  ArSession, kindRates, toPadHitEvent, type ArEvent, type ArSummary, type Pad, type PadHitEvent,
} from '../ar/judge';
import { detectionOf, drawPads } from '../ar/overlay';
import {
  FLAT, LEVELS, LIMITS, PADS, padName, parseConfig, type DrillConfig, type Lens, type Level,
  type PadKind,
} from '../ar/pads';
import { sessionFromPads } from '../ar/record';
import { sparringAt } from '../ar/sparring';
import { browserXr, startXr, xrMode, type XrHandle, type XrMode } from '../ar/xr';
import { HYPOTHETICAL_DEPTH } from '../biomech/evidence';
import { mountBiomech } from '../biomech/view';
import { isFullscreen, toggleFullscreen } from '../device/fullscreen';
import { keepAwake } from '../device/wakelock';
import type { NewSession } from '../store/journal';
import type { Session } from '../store/types';
import type { CameraSource } from '../vision/camera';
import { DemoSource } from '../vision/demo';
import { drawDetection } from '../vision/draw';
import { containFit } from '../vision/fit';
import { FrameSourceError, type FrameSource } from '../vision/source';
import type { PoseFrame } from '../vision/types';
import { cameraSource, cues, journal, poseKernel } from './adapters';
import { arGuide } from './ar-guide';
import { createFrameClock } from './clock';
import { $, BTN, esc, icon, onAction, PANEL } from './dom';
import { framingOverlay } from './framing';
import { href, setParams, type Route } from './router';
import { toast } from './stores';
import { CAMERA_HELP } from './train';
import { maxButton, maximisable } from './viz-frame';

const ACCENT = '#d9f63f';

export const LEVEL_TEXT: Record<Level, string> = { easy: 'Lehká', normal: 'Střední',
  hard: 'Těžká' };

const STANCE_TEXT: Record<DrillConfig['stance'], string> = { auto: 'Poznat z kamery',
  orthodox: 'Klasický (levá vpředu)', southpaw: 'Obrácený (pravá vpředu)' };

/** What the drill waits for, said over the picture. */
const WAIT_TEXT: Record<ArSession['waiting'], string> = {
  nobody: 'Stoupni si před kameru',
  framing: 'Uprav záběr podle rady nahoře',
  guard: 'Zvedni gardu a vydrž vteřinu',
};

/** Writes a text only when it changed: a live region then speaks only news, and a button being
 *  pressed or focused is never replaced under the finger. */
function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

type State = 'idle' | 'running' | 'done';
type Charts = ReturnType<typeof import('./ar-chart').mountArCharts>;

/** A flat tile: one button that opens a detail here, or (with `data-card`) one link to a page. */
const TILE = 'block min-h-11 w-full rounded-lg border border-gray-200 bg-gray-50 p-3 text-left '
  + 'hover:bg-gray-100 focus:ring-4 focus:ring-primary-300 focus:outline-none '
  + 'active:bg-gray-200 dark:border-gray-700 dark:bg-gray-700 dark:hover:bg-gray-600 '
  + 'dark:focus:ring-primary-800 dark:active:bg-gray-600';

/**
 * AR lapy: virtual focus mitts over the mirrored camera picture (or over the demo athlete), put
 * where the athlete's own body says each punch lands, and judged by the camera training's own
 * punch recognition. The drill (difficulty, tempo, combination length, rounds), the open detail
 * and the maximised picture live in the address; Escape brings the picture back.
 */
export function renderAr(root: HTMLElement, route: Route): () => void {
  const params = route.params;
  let config = parseConfig(params);
  const speed = Number(params.get('speed') ?? '1') || 1;
  root.innerHTML = skeleton(config);
  const stage = $('#ar-stage', root);
  const results = $('[data-testid="ar-results"]', root);
  const video = $<HTMLVideoElement>('video', stage);
  const canvas = $<HTMLCanvasElement>('canvas', stage);
  const ctx = canvas.getContext('2d');
  const bind = (k: string) => $(`[data-bind="${k}"]`, root);
  const biomech = mountBiomech({ canvas, host: bind('biomech'), accent: ACCENT, params,
    setParams });
  const frames = createFrameClock();
  const picture = $('[data-picture]', stage);
  const framing = framingOverlay(bind('framing'));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let awake: Promise<() => void> | null = null;
  let unsaved: { record: NewSession; summary: ArSummary } | null = null;
  let source: FrameSource | null = null;
  let srcKind: 'camera' | 'demo' | 'none' = 'none';
  let lastKind: 'camera' | 'demo' = 'demo';
  let session: ArSession | null = null;
  let hits: PadHitEvent[] = [];
  let runId = '';
  let gen = 0;
  let disposed = false;
  let xr: XrHandle | null = null;
  let xrOpening = false;
  let xrTimer: ReturnType<typeof setTimeout> | undefined;
  let charts: Charts | null = null;
  let chartsLoading = false;
  let kernel: ReturnType<typeof poseKernel> | null = null;
  let detail: { pad?: number; round?: number } = {
    ...(params.has('pad') ? { pad: Number(params.get('pad')) } : {}),
    ...(params.has('round') ? { round: Number(params.get('round')) } : {}),
  };

  /** The source's picture: the camera's own shape, or the demo athlete's flat square. */
  const lens = (): Lens => (srcKind === 'camera' && video.videoWidth && video.videoHeight
    ? { aspect: video.videoWidth / video.videoHeight, perspective: true } : FLAT);
  /** The whole picture is always shown: a pad is never cropped away. */
  const fit = () => containFit(lens().aspect, 1, canvas.width, canvas.height);
  const shape = () => {
    picture.style.aspectRatio = String(lens().aspect);
  };

  function setState(s: State) {
    stage.dataset.state = s;
    bind('controls').innerHTML = s === 'running'
      ? `<button type="button" class="${BTN.secondary} w-full" data-action="stop"
          data-testid="ar-stop">${icon('stop', 'mr-2 h-5 w-5')}Ukončit a uložit</button>`
      : `<button type="button" class="${BTN.primary} w-full" data-action="camera"
          data-testid="ar-camera">${icon('camera', 'mr-2 h-5 w-5')}Zapnout kameru</button>
        <button type="button" class="${BTN.secondary} w-full" data-action="demo"
          data-testid="ar-demo">${icon('user', 'mr-2 h-5 w-5')}Ukázka bez kamery</button>`;
    bind('placeholder').hidden = s === 'running';
    if (s !== 'running') say('');
    // The XR preview runs on the demo: it never interrupts a drill on the camera.
    $<HTMLButtonElement>('[data-bind="xr"]', stage).disabled = s === 'running'
      && srcKind === 'camera';
  }

  /** The line over the picture: what the drill waits for, the countdown. */
  function say(text: string) {
    const el = bind('status');
    setText(el, text);
    el.hidden = text === '';
  }

  function setModel(state: 'idle' | 'loading' | 'ready' | 'error', text: string) {
    const el = bind('model');
    el.dataset.state = state;
    el.hidden = state === 'idle';
    el.textContent = text;
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
  }

  /** The score tiles: each opens the explanation of what it counts. */
  function score() {
    const s = session?.summary() ?? null;
    const el = bind('score');
    const live = session?.pads.filter((p) => p.state === 'live').length ?? 0;
    const total = session?.pads.length ?? 0;
    Object.assign(el.dataset, {
      hits: String(s?.hits ?? 0), misses: String(s?.misses ?? 0), targets: String(s?.targets ?? 0),
      stray: String(s?.stray ?? 0), live: String(live),
    });
    const show = (id: string, text: string) => setText($(`[data-testid="ar-${id}"]`, el), text);
    show('hits', String(s?.hits ?? 0));
    show('misses', String(s?.misses ?? 0));
    show('accuracy', s?.punches ? `${Math.round(s.accuracy * 100)} %` : '–');
    show('reaction', s?.meanReactionMs != null ? `${s.meanReactionMs} ms` : '–');
    show('progress', total ? `Lapa ${Math.min(total, (s?.targets ?? 0) + live)} z ${total}`
      : 'Dril ještě neběží: zapni kameru nebo ukázku.');
  }

  // ---- results: live charts, combinations, pad types, detail --------------------------------

  /** The cards of a new drill; while it runs only their texts change (paintResults). */
  function buildResults(pads: readonly Pad[]) {
    const name = 'font-semibold text-gray-900 dark:text-white';
    const value = 'digits text-sm text-gray-600 dark:text-gray-300';
    bind('rounds').innerHTML = [...new Set(pads.map((p) => p.combo))].map((c) => `<li><button
      type="button" class="${TILE}" data-action="round" data-round="${c}" data-testid="ar-round"
      aria-pressed="false"><span class="flex items-center justify-between gap-2"><span
      class="${name}">${c + 1}. ${pads.filter((p) => p.combo === c).map((p) =>
      PADS[p.kind].number).join('-')}</span> <span class="${value}" data-value></span></span>
      </button></li>`).join('');
    bind('kinds').innerHTML = kindRates(pads).map((r) => `<li><a data-card class="${TILE}"
      href="${esc(href('/slovnik', { term: PADS[r.kind].technique }))}" data-testid="ar-kind"
      data-kind="${r.kind}"><span class="block ${name}">${PADS[r.kind].number} · ${esc(
      padName(r.kind))}</span><span class="block ${value}" data-value></span></a></li>`).join('');
    buildDetail();
  }

  function paintResults() {
    if (!session) return;
    results.hidden = false;
    const pads = session.pads;
    const ttl = LEVELS[session.config.level].ttl;
    if (!charts && !chartsLoading) {
      chartsLoading = true;
      // ECharts is large: it loads with the first drill, not with the page.
      void import('./ar-chart').then(({ mountArCharts }) => {
        if (disposed) return;
        charts = mountArCharts(bind('chart-reaction'), bind('chart-accuracy'), {
          pad: (i) => openDetail({ pad: i }),
          kind: (k) => {
            location.hash = href('/slovnik', { term: PADS[k].technique });
          },
        });
        charts.update(session?.pads ?? [], ttl);
      });
    }
    charts?.update(pads, ttl);
    for (const b of results.querySelectorAll<HTMLElement>('[data-action="round"]')) {
      const c = Number(b.dataset.round);
      const mine = pads.filter((p) => p.combo === c);
      const done = mine.filter((p) => p.state === 'hit' || p.state === 'miss').length;
      const hit = mine.filter((p) => p.state === 'hit').length;
      b.setAttribute('aria-pressed', String(detail.round === c));
      setText($('[data-value]', b), done ? `${hit} z ${done}` : 'čeká');
    }
    for (const r of kindRates(pads)) {
      setText($(`[data-kind="${r.kind}"] [data-value]`, results), `${r.hits} z ${r.shown} trefeno${
        r.rate === null ? '' : ` · ${r.rate} %`} · v drilu ${r.total}×`);
    }
    for (const b of results.querySelectorAll<HTMLElement>('[data-action="pad"]')) {
      const p = pads[Number(b.dataset.pad)];
      b.dataset.state = p.state;
      setText($('[data-value]', b), padText(p));
    }
    // The hook of a 3D replay: the round's hits as plain data, for the generic skeleton component.
    const slot = bind('replay3d');
    slot.dataset.events = JSON.stringify(hits);
    slot.dataset.count = String(hits.length);
  }

  function openDetail(d: { pad?: number; round?: number }) {
    detail = d;
    setParams({ pad: d.pad === undefined ? null : String(d.pad),
      round: d.round === undefined ? null : String(d.round) });
    buildDetail();
    paintResults();
    bind('detail').scrollIntoView({ block: 'nearest' });
  }

  function padText(p: Pad): string {
    if (p.state === 'miss') return 'minuto';
    if (p.state !== 'hit') return p.state === 'live' ? 'právě nahoře' : 'teprve přijde';
    const when = p.early ? 'zásah dřív, než se dá reagovat' : `zásah za ${p.reactionMs} ms`;
    // The fist's speed rests on monocular depth: it is never shown as a number.
    return `${when}; rychlost pěsti: ${HYPOTHETICAL_DEPTH.cs}`;
  }

  const padLine = (p: Pad) => `<button type="button" class="${TILE}" data-action="pad"
    data-pad="${p.index}" data-testid="ar-pad" data-state="${p.state}"><span class="block
    font-semibold text-gray-900 dark:text-white">Lapa ${p.index + 1}: ${PADS[p.kind].number} · ${
    esc(padName(p.kind))}</span><span class="block text-sm text-gray-600 dark:text-gray-300"
    data-value></span></button>`;

  function buildDetail() {
    const el = bind('detail');
    const pads = session?.pads ?? [];
    const pad = detail.pad === undefined ? undefined : pads[detail.pad];
    const round = detail.round === undefined ? [] : pads.filter((p) => p.combo === detail.round);
    if (pad) {
      el.innerHTML = `<h3 class="text-base font-semibold text-gray-900 dark:text-white">Detail
        lapy ${pad.index + 1}</h3><div class="mt-2">${padLine(pad)}</div>
        <p class="mt-2 text-sm text-gray-600 dark:text-gray-300">Rychlost je nejvyšší
        rychlost pěsti cestou z gardy (u direktů směrem ke kameře). Když paže míří přímo do
        objektivu, kamera ji nezměří. <a class="font-medium text-primary-800 underline dark:text-primary-400"
        href="${esc(href('/slovnik', { term: PADS[pad.kind].technique }))}">Jak se ${esc(
        padName(pad.kind).toLowerCase())} pozná</a>.</p>`;
    } else if (round.length) {
      el.innerHTML = `<h3 class="text-base font-semibold text-gray-900 dark:text-white">Kombinace
        ${detail.round! + 1}</h3><ul class="mt-2 flex flex-col gap-2">${round.map((p) =>
        `<li>${padLine(p)}</li>`).join('')}</ul>`;
    } else {
      el.innerHTML = `<p class="text-sm text-gray-600 dark:text-gray-300">Klepni na kombinaci,
        na sloupec grafu nebo na lapu a uvidíš její detail: reakci a rychlost pěsti.</p>`;
    }
    el.dataset.pad = pad ? String(pad.index) : '';
    el.dataset.round = round.length ? String(detail.round) : '';
  }

  // ---- frames -------------------------------------------------------------------------------

  function onFrame(frame: PoseFrame | null, t: number, raw = frame) {
    if (disposed || !session) return;
    // A hidden tab stops the drill; inside an XR session the page itself may count as hidden.
    if (document.hidden && !xr) return;
    const began = performance.now();
    const ft = frames.seen(frame?.t ?? t);
    session.lens = lens();
    const events = session.update(frame, ft, raw);
    const mirror = srcKind === 'camera';
    const waiting = session.phase === 'wait';
    say(waiting ? WAIT_TEXT[session.waiting]
      : session.phase === 'count' ? String(session.left) : '');
    if (bind('framing').hidden === waiting) {
      bind('framing').hidden = !waiting;
      framing.clear();
    }
    framing.update(frame, lens().aspect, mirror, fit());
    biomech.frame(frame, { t: ft, began, mirror, fit: fit(), guide: false,
      badge: framing.badge, count: null,
      detectMs: srcKind === 'camera' ? (source as CameraSource).detectMs : null, coach: null,
      fps: srcKind === 'camera' ? (source as CameraSource).fps : undefined,
      delegate: srcKind === 'camera' ? (source as CameraSource).delegate : null,
      videoWidth: srcKind === 'camera' ? (source as CameraSource).videoWidth : undefined,
      videoHeight: srcKind === 'camera' ? (source as CameraSource).videoHeight : undefined,
      captureFps: srcKind === 'camera' ? (source as CameraSource).videoFrameRate : undefined,
      raw,
      explain: false });
    if (ctx) {
      const view = { width: canvas.width, height: canvas.height, mirror, fit: fit(),
        still: calm.matches };
      drawDetection(ctx, detectionOf(session, frame, ft), view);
      drawPads(ctx, session, view);
    }
    bind('presence').dataset.present = String(frame !== null);
    for (const e of events) handle(e);
  }

  function handle(e: ArEvent) {
    const h = toPadHitEvent(e, session!);
    if (h) {
      hits.push(h);
      stage.dispatchEvent(new CustomEvent('boxer:pad-hit', { detail: h, bubbles: true }));
    }
    if (e.type === 'count') cues().play('countdown');
    if (e.type === 'pause') cues().play('rest');
    if (e.type === 'spawn') cues().play('turn');
    if (e.type === 'hit') cues().play('padHit');
    if (e.type === 'miss') cues().play('padMiss');
    if (e.type === 'end') {
      cues().play('done');
      finish(e.summary);
      return;
    }
    score();
    if (e.type !== 'start') paintResults();
  }

  function finish(s: ArSummary) {
    score();
    paintResults();
    const startedAt = frames.wallOf(session!.start ?? 0);
    stopSource();
    void xr?.end();
    srcKind = 'none';
    setModel('idle', '');
    setState('done');
    // A reload shows the page, it does not run the drill (or open the camera) again.
    setParams({ src: null, go: null });
    bind('result').hidden = false;
    if (s.punches === 0) {
      bind('result').innerHTML = nothing(s.targets === 0
        ? 'Dril skončil dřív, než přišla první lapa.'
        : 'Během drilu nepadl žádný rozpoznaný úder.');
      return;
    }
    unsaved = { record: sessionFromPads(s, { id: runId, source: lastKind, startedAt }),
      summary: s };
    save();
  }

  function save() {
    if (!unsaved) return;
    const { record, summary } = unsaved;
    let saved: Session;
    try {
      // The same run saved again is the same record (ADR 0002): never a second one.
      const r = journal.save(record);
      saved = r.status === 'conflict' ? r.existing : r.session;
    } catch (e) {
      bind('result').innerHTML = saveFailed((e as Error).message);
      return;
    }
    unsaved = null;
    bind('result').innerHTML = result(summary, saved);
    toast(`Uloženo do deníku: AR lapy · ${summary.hits} z ${summary.targets}`, {
      action: 'Vrátit',
      run: () => {
        journal.remove(saved.id);
        if (!disposed && saved.id === runId) {
          bind('result').innerHTML = nothing('Zápis jsi vrátil.');
        }
      },
    });
  }

  async function startSource(kind: 'camera' | 'demo') {
    stopSource();
    const mine = ++gen;
    const current = () => !disposed && mine === gen;
    srcKind = lastKind = kind;
    session = new ArSession(config);
    hits = [];
    unsaved = null;
    runId = crypto.randomUUID();
    frames.reset();
    bind('error').innerHTML = '';
    bind('result').hidden = true;
    video.hidden = kind !== 'camera';
    shape();
    setState('running');
    score();
    buildResults(session.pads);
    paintResults();
    resize();
    void cues().unlock().catch(() => undefined);
    awake = keepAwake();
    kernel ??= poseKernel();
    if (kind === 'camera') {
      setModel('loading', 'Načítám model…');
      const k = await kernel;
      if (!current()) return;
      k.kernel.reset();
      biomech.use(k.kernel);
      source = cameraSource(video, (f) => k.kernel.smooth(f), (e) => {
        if (current()) fail(e.code);
      });
    } else {
      setModel('ready', 'Ukázka bez kamery');
      const s = session;
      source = new DemoSource(sparringAt(s.pads, (t) => s.clockAt(t)), { speed });
      void kernel.then((k) => {
        if (current()) biomech.use(k.kernel);
      });
    }
    setParams({ src: kind, go: null });
    const s = source;
    try {
      await s.start((f, _v, t, raw) => onFrame(f, t, raw));
      if (!current()) return s.stop();
      if (kind === 'camera') {
        setModel('ready', 'Model připraven');
        shape();
      }
    } catch (e) {
      if (current()) fail(e instanceof FrameSourceError ? e.code : 'unsupported');
    }
  }

  function fail(code: string) {
    // What was already played is kept: the drill ends here and is saved like any other.
    if (session?.summary().punches) {
      for (const e of session.stop(frames.t)) handle(e);
    } else {
      stopSource();
      void xr?.end();
      srcKind = 'none';
      session = null;
      results.hidden = true;
    }
    setModel('error', 'Kamera neběží');
    if (!session) setState('idle');
    score();
    const help = CAMERA_HELP[code] ?? CAMERA_HELP.unsupported;
    bind('error').innerHTML = `<div class="rounded-lg border border-red-300 bg-red-50 p-4
      text-sm text-red-800 dark:border-red-800 dark:bg-gray-800 dark:text-red-400" role="alert"
      data-testid="ar-error" data-code="${esc(code)}"><p class="font-semibold">${esc(help.title)}
      </p><p class="mt-1">${esc(help.text)}</p><button type="button" class="${BTN.secondary}
      mt-3" data-action="demo" data-testid="ar-fallback-demo">Pustit ukázku</button></div>`;
  }

  function stopSource() {
    gen++;
    source?.stop();
    source = null;
    biomech.reset();
    framing.clear();
    bind('framing').hidden = true;
    // The screen may sleep again; a lock still being taken is given back once it is.
    void awake?.then((release) => release());
    awake = null;
    const stream = video.srcObject as MediaStream | null;
    stream?.getTracks?.().forEach((t) => t.stop());
    video.srcObject = null;
  }

  // ---- the drill's settings ------------------------------------------------------------------

  const form = $<HTMLFormElement>('form', stage);
  const onInput = () => {
    const f = new FormData(form);
    const next = parseConfig(new URLSearchParams([...f.entries()].map(([k, v]) => [k,
      String(v)])));
    config = { ...next, seed: config.seed };
    setParams({ level: config.level, tempo: String(config.tempo), combo: String(config.combo),
      rounds: String(config.rounds), stance: config.stance });
    bind('tempo-out').textContent = `${config.tempo} / min`;
    bind('rounds-out').textContent = String(config.rounds);
    bind('rules').innerHTML = rules(config);
    // A drill in progress starts again with the new settings.
    if (stage.dataset.state === 'running') void startSource(lastKind);
  };
  form.addEventListener('change', onInput);

  // ---- actions --------------------------------------------------------------------------------

  function setMax(on: boolean) {
    stage.classList.toggle('stage-max', on);
    setParams({ max: on ? '1' : null });
  }

  const unbind = onAction(root, {
    camera: () => void startSource('camera'),
    demo: () => void startSource('demo'),
    again: () => void startSource(lastKind),
    save,
    stop: () => {
      if (session) for (const e of session.stop(frames.t)) handle(e);
    },
    round: (el) => openDetail({ round: Number(el.dataset.round) }),
    pad: (el) => openDetail({ pad: Number(el.dataset.pad) }),
    explain: () => {
      const legend = $<HTMLDetailsElement>('[data-testid="ar-guide-legend"]', root);
      legend.open = true;
      legend.scrollIntoView({ block: 'start' });
      $('summary', legend).focus();
    },
    fullscreen: async () => {
      const on = await toggleFullscreen(stage).catch(() => false);
      if (!on && !isFullscreen()) setMax(!stage.classList.contains('stage-max'));
    },
    xr: async (el) => {
      if (xr) return void xr.end();
      if (xrOpening) return;
      xrOpening = true;
      try {
        const h = await startXr(browserXr()!, el.dataset.mode as XrMode, () => {
          const s = session;
          return (s?.pads ?? []).filter((p) => p.state === 'live').map((p) => ({
            kind: p.kind, left: s!.timeLeft(p), stance: s!.stance }));
        }, () => {
          xr = null;
          clearTimeout(xrTimer);
          el.setAttribute('aria-pressed', 'false');
        });
        // The page was left while the session opened: close it at once.
        if (disposed) return void h.end();
        xr = h;
        el.setAttribute('aria-pressed', 'true');
        const count = () => {
          el.dataset.frames = String(h.frames);
          xrTimer = setTimeout(count, 250);
        };
        count();
        if (srcKind !== 'demo') void startSource('demo');
      } catch {
        toast('Režim XR se nepodařilo spustit.');
      } finally {
        xrOpening = false;
      }
    },
  });

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && stage.classList.contains('stage-max')) setMax(false);
  };
  document.addEventListener('keydown', onKey);
  const unframe = maximisable(results);
  const boxes = new ResizeObserver(resize);
  boxes.observe(canvas);
  video.addEventListener('resize', shape);

  // ---- start ----------------------------------------------------------------------------------

  shape();
  setState('idle');
  score();
  if (params.get('max') === '1') stage.classList.add('stage-max');
  void xrMode().then((mode: XrMode | null) => {
    const b = bind('xr');
    b.hidden = disposed || mode === null;
    b.dataset.mode = mode ?? '';
  });
  const src = params.get('src');
  if (src === 'demo' || (src === 'camera' && params.get('go') === '1')) void startSource(src);

  return () => {
    disposed = true;
    stopSource();
    unbind();
    form.removeEventListener('change', onInput);
    biomech.dispose();
    charts?.dispose();
    unframe();
    void xr?.end();
    document.removeEventListener('keydown', onKey);
    clearTimeout(xrTimer);
    boxes.disconnect();
    video.removeEventListener('resize', shape);
  };
}

/** The drill's rules in a sentence, with the thresholds the judge uses. */
function rules(c: DrillConfig): string {
  const l = LEVELS[c.level];
  return `${LEVEL_TEXT[c.level]} obtížnost: lapa drží ${(l.ttl / 1000).toLocaleString('cs-CZ')} s
    a platí jen úder, který rozpoznání pozná, správnou rukou, když pěst dopadne na lapu a cestou
    podle modelu jede aspoň ${l.speed.toLocaleString('cs-CZ')} m/s (${HYPOTHETICAL_DEPTH.cs}; je to
    jen práh soudce, rychlost se jako číslo neukazuje). U direktu přímo do objektivu kamera
    rychlost nezměří, tam stačí rozpoznaný úder a místo dopadu.`;
}

const AGAIN = `<button type="button" class="${BTN.primary} mt-3 w-full" data-action="again"
  data-testid="ar-again">${icon('play', 'mr-2 h-5 w-5')}Znovu stejný dril</button>`;

const nothing = (why: string) => `<div class="rounded-lg bg-gray-100 p-4 text-sm text-gray-800
  dark:bg-gray-900 dark:text-gray-300" role="status" data-testid="ar-nothing">${why} V deníku
  z něj nic není.</div>${AGAIN}`;

const saveFailed = (message: string) => `<p class="text-sm text-red-700 dark:text-red-400"
  role="alert" data-testid="ar-save-error">Zápis se nepodařil (${esc(message)}). Výsledek tu
  zůstává, dokud neodejdeš; zkus to znovu.</p><button type="button" class="${BTN.primary} mt-3
  w-full" data-action="save" data-testid="ar-save-again">Uložit znovu</button>`;

function result(s: ArSummary, saved: Session): string {
  return `<div class="rounded-lg bg-green-50 p-4 text-sm text-green-800 dark:bg-gray-900
    dark:text-green-400" role="status" data-testid="ar-saved" data-session="${esc(saved.id)}">
    Uloženo do deníku: ${s.hits} z ${s.targets} lap trefeno, ${s.punches} úderů, z toho
    ${s.stray} mimo lapy.</div>
    <a href="${href('/historie', { day: saved.day, session: saved.id })}" class="${BTN.secondary}
    mt-3 w-full" data-testid="ar-open-entry">Otevřít v historii</a>
    ${AGAIN}`;
}

/** A score tile: its number is written in place, and a tap opens what it counts. */
const tile = (label: string, id: string, what: string) => `<button type="button" class="${TILE}"
  data-action="explain" data-testid="ar-tile-${id}"><span class="block text-sm text-gray-500
  dark:text-gray-400">${label}</span> <span class="digits block text-2xl font-bold text-gray-900
  dark:text-white" data-testid="ar-${id}"></span> <span class="sr-only">${what}</span></button>`;

function select(name: string, label: string, options: Array<[string, string]>, value: string) {
  return `<div><label for="ar-${name}" class="mb-1 block text-sm font-medium text-gray-900
    dark:text-white">${label}</label><select id="ar-${name}" name="${name}"
    data-testid="ar-${name}" class="block min-h-11 w-full rounded-lg border border-gray-300
    bg-gray-50 p-2.5 text-sm text-gray-900 focus:border-primary-500 focus:ring-primary-500
    dark:border-gray-600 dark:bg-gray-700 dark:text-white">${options.map(([v, t]) => `<option
    value="${v}" ${v === value ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
}

function range(name: string, label: string, [lo, hi]: readonly [number, number], value: number,
  out: string) {
  return `<div><label for="ar-${name}" class="mb-1 flex justify-between text-sm font-medium
    text-gray-900 dark:text-white"><span>${label}</span><output data-bind="${name}-out"
    class="digits">${out}</output></label><input id="ar-${name}" name="${name}" type="range"
    min="${lo}" max="${hi}" value="${value}" data-testid="ar-${name}" class="h-11 w-full
    cursor-pointer accent-primary-600"></div>`;
}

function skeleton(c: DrillConfig): string {
  const headerBtn = 'glove inline-flex items-center justify-center rounded-lg text-gray-500 '
    + 'hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700';
  const kinds = (Object.keys(PADS) as PadKind[]);
  return `<h1 class="sr-only">AR lapy</h1>
  <p class="mb-3 text-sm text-gray-600 dark:text-gray-300">Virtuální lapy nad obrazem z kamery:
    objeví se u tvého těla s číslem úderu (${kinds.map((k) => `${PADS[k].number} ${esc(
    padName(k).toLowerCase())}`).join(', ')}) a ty je trefuješ. Návod, význam barev a jak se
    zásah pozná najdeš pod obrazem.</p>
  <div id="ar-stage" class="overflow-hidden rounded-lg border border-gray-200 bg-white
    dark:border-gray-700 dark:bg-gray-800" data-testid="ar-stage" data-state="idle">
    <div class="flex flex-wrap items-center gap-2 border-b border-gray-200 p-3
      dark:border-gray-700">
      <span class="text-sm font-semibold text-gray-900 dark:text-white">AR lapy</span>
      <span data-bind="model" data-testid="ar-model" data-state="idle" hidden
        class="rounded-md bg-gray-100 px-2.5 py-1 text-sm font-semibold text-gray-800
        dark:bg-gray-700 dark:text-gray-300"></span>
      <span data-bind="presence" data-testid="ar-presence" data-present="" hidden></span>
      <span class="ms-auto flex items-center gap-1">
        <button type="button" class="${headerBtn} px-3 text-sm font-semibold" data-action="xr"
          data-bind="xr" data-testid="ar-xr" aria-pressed="false" hidden
          aria-label="XR náhled: ukázkový dril v brýlích nebo v rozšířené realitě (WebXR)"
          title="Náhled ukázkového drilu v brýlích nebo v rozšířené realitě (WebXR); tvoje údery
          neposuzuje">XR náhled</button>
        <button type="button" class="${headerBtn}" data-action="fullscreen"
          data-testid="ar-fullscreen" aria-label="Celá obrazovka"
          title="Celá obrazovka (Esc zavře)">${icon('expand', 'h-6 w-6')}</button>
      </span>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-5" data-layout>
      <div class="relative w-full overflow-hidden bg-gray-950 lg:col-span-3" data-picture
        data-testid="ar-picture">
        <video class="absolute inset-0 h-full w-full -scale-x-100 object-contain" playsinline muted
          autoplay hidden data-testid="ar-video"></video>
        <canvas class="absolute inset-0 h-full w-full" data-testid="ar-overlay" role="img"
          aria-label="Lapy, stopy zápěstí, kužely zásahu a garda nad obrazem"></canvas>
        <div data-bind="framing" data-testid="ar-framing" class="pointer-events-none absolute
          inset-0" hidden></div>
        <p data-bind="status" data-testid="ar-status" role="status" class="pointer-events-none
          absolute inset-x-4 top-1/2 mx-auto w-fit -translate-y-1/2 rounded-lg bg-gray-900/80
          px-4 py-2 text-center text-2xl font-bold text-white" hidden></p>
        <div data-bind="placeholder" class="absolute inset-0 flex flex-col items-center
          justify-center gap-3 p-6 text-center text-gray-300">
          ${icon('target', 'h-10 w-10 text-primary-400')}
          <p class="max-w-xs text-sm">Postav se čelem ke kameře, ať vidí hlavu, ramena a obě
            ruce. Obraz zůstává v tomto zařízení.</p>
        </div>
        <div data-bind="error" class="absolute inset-x-3 bottom-3"></div>
      </div>
      <div class="flex flex-col gap-4 p-4 sm:p-6 lg:col-span-2">
        <div data-bind="score" data-testid="ar-score"><div class="grid grid-cols-2 gap-2">
          ${tile('Zásahy', 'hits', 'Lapy, na které dopadl rozpoznaný úder.')}
          ${tile('Minuté', 'misses', 'Lapy, které spadly bez zásahu.')}
          ${tile('Přesnost', 'accuracy', 'Podíl rozpoznaných úderů, které dopadly na lapu.')}
          ${tile('Reakce', 'reaction', 'Průměr od objevení lapy do dopadu úderu.')}
          </div><p class="mt-2 text-sm text-gray-600 dark:text-gray-400"
          data-testid="ar-progress"></p></div>
        <div data-bind="controls" class="flex flex-col gap-3"></div>
        <div data-bind="result" data-testid="ar-result" hidden></div>
        <form class="flex flex-col gap-3" data-testid="ar-settings" aria-label="Nastavení drilu">
          ${select('level', 'Obtížnost', (Object.keys(LEVELS) as Level[]).map((l) =>
            [l, LEVEL_TEXT[l]]), c.level)}
          ${range('tempo', 'Tempo (lap za minutu)', LIMITS.tempo, c.tempo, `${c.tempo} / min`)}
          ${select('combo', 'Délka kombinace', [1, 2, 3, 4].map((n) => [String(n),
            `${n} ${n === 1 ? 'úder' : 'údery'}`]), String(c.combo))}
          ${range('rounds', 'Počet kombinací', LIMITS.rounds, c.rounds, String(c.rounds))}
          ${select('stance', 'Postoj', (Object.keys(STANCE_TEXT) as Array<keyof typeof
            STANCE_TEXT>).map((k) => [k, STANCE_TEXT[k]]), c.stance)}
        </form>
        <p class="text-sm text-gray-600 dark:text-gray-400" data-bind="rules">${rules(c)}</p>
      </div>
    </div>
    <div data-bind="biomech" class="border-t border-gray-200 p-3 sm:p-4 dark:border-gray-700">
    </div>
  </div>
  <section class="${PANEL} mt-4" data-testid="ar-results" hidden
    aria-labelledby="ar-results-h">
    <h2 id="ar-results-h" class="text-xl font-semibold text-gray-900 dark:text-white">Výsledky
      drilu, živě</h2>
    <p class="mt-1 text-sm text-gray-600 dark:text-gray-300">Grafy a karty se mění s každou
      lapou. Sloupec, kombinace i typ lapy jdou rozkliknout.</p>
    <div class="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-2">
      <figure data-frame="ar-reaction" class="rounded-lg bg-white dark:bg-gray-800">
        <div class="flex items-center justify-between gap-2"><h3 class="text-base font-semibold
          text-gray-900 dark:text-white">Reakce</h3>${maxButton('ar-reaction', 'Reakce')}</div>
        <div class="h-56 w-full" data-chart="ar-reaction" data-bind="chart-reaction" role="img"
        data-testid="ar-chart-reaction"
        aria-label="Reakce na každou lapu v milisekundách"></div><figcaption class="mt-1 text-sm
        text-gray-600 dark:text-gray-300">Reakce na každou lapu (ms): limetkový sloupec je
        zásah, šedý minutá lapa po celou dobu, čárkovaná čára doba, po kterou lapa drží.
        Popisek je pořadí lapy a číslo úderu.</figcaption></figure>
      <figure data-frame="ar-accuracy" class="rounded-lg bg-white dark:bg-gray-800">
        <div class="flex items-center justify-between gap-2"><h3 class="text-base font-semibold
          text-gray-900 dark:text-white">Úspěšnost</h3>${maxButton('ar-accuracy', 'Úspěšnost')}</div>
        <div class="h-56 w-full" data-chart="ar-accuracy" data-bind="chart-accuracy" role="img"
        data-testid="ar-chart-accuracy"
        aria-label="Úspěšnost podle typu lapy v procentech"></div><figcaption class="mt-1
        text-sm text-gray-600 dark:text-gray-300">Úspěšnost podle typu lapy (%): kolik lap
        daného úderu jsi trefil z těch, které už spadly. Klepnutí otevře úder ve Slovníku.
        </figcaption></figure>
    </div>
    <div class="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div><h3 class="text-base font-semibold text-gray-900 dark:text-white">Kombinace</h3>
        <ul class="mt-2 flex flex-col gap-2" data-bind="rounds"></ul></div>
      <div><h3 class="text-base font-semibold text-gray-900 dark:text-white">Typy lap</h3>
        <ul class="mt-2 flex flex-col gap-2" data-bind="kinds"></ul></div>
      <div data-bind="detail" data-testid="ar-detail" aria-live="polite"></div>
    </div>
    <div data-bind="replay3d" data-testid="ar-replay-3d" data-slot="boxer-skeleton"
      data-events="[]" data-count="0" hidden></div>
  </section>
  ${arGuide()}`;
}
