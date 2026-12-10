import { setPoseRate } from '../biomech/evidence';
import { mountBiomech } from '../biomech/view';
import { Coach, type CoachEvent, type Fault } from '../analysis/coach';
import { SignalMeter } from '../analysis/quality';
import { PUNCH_KINDS } from '../analysis/techniques';
import { isFullscreen, toggleFullscreen } from '../device/fullscreen';
import { keepAwake } from '../device/wakelock';
import { scriptFailure, scriptsLoading, watchScripts } from '../kernel/scripts';
import { sessionFromRun, type NewSession } from '../store/journal';
import type { Session } from '../store/types';
import type { CameraSource } from '../vision/camera';
import { coverFit, FULL } from '../vision/fit';
import { FrameSourceError, type FrameSource } from '../vision/source';
import { countsReps, EXERCISES, type Exercise, type PoseFrame } from '../vision/types';
import { clearDraft, loadDraft, saveDraft } from '../workout/draft';
import { fullBody, parsePlanRoutineId, planById, planRoutine } from '../workout/plans';
import type { Runner } from '../workout/runner';
import { Runner as RunnerClass, restoreState } from '../workout/runner';
import { COUNTS_REPS, type Cue, type Phase } from '../workout/types';
import {
  cameraSource, clearMeta, cues, currentRoutine, demoSource, journal, loadMeta, newRunner,
  poseKernel, saveMeta, sessionFromSummary, soundPrefs, type UiMeta,
} from './adapters';
import { createFrameClock } from './clock';
import { $, BTN, esc, icon, onAction } from './dom';
import { clock, countdown, duration } from './format';
import { framingOverlay } from './framing';
import { pauseNote, pauseText } from './pause';
import {
  countOf, countWord, DIRECTION_TEXT, EXERCISE_NAME, FAULT_TEXT, KERNEL_FAILED, PHASE_TEXT,
} from './labels';
import { go, href, setParams, type Route } from './router';
import { dismissToast, toast } from './stores';
import { liveExerciseChart } from './exerciseChart';
import { footworkTimeline } from './footwork-timeline';
import { setSummary } from './summary';
import { detailChips, techniquePanel } from './technique';
import { maximisable } from './viz-frame';
import { livePanel } from '../viz3d/live';

type Mode = 'auto' | 'routine' | 'single';

/** Czech guidance for each way the camera can fail. */
export const CAMERA_HELP: Record<string, { title: string; text: string }> = {
  denied: {
    title: 'Kamera není povolená',
    text: 'Povol přístup ke kameře v adresním řádku (ikona kamery nebo zámku) '
      + 'a zkus to znovu.',
  },
  'no-camera': {
    title: 'Žádná kamera',
    text: 'Zařízení nemá kameru, nebo je odpojená. Připoj ji, nebo si pusť ukázku.',
  },
  'in-use': {
    title: 'Kameru používá jiná aplikace',
    text: 'Zavři videohovor nebo jinou aplikaci, která kameru drží, a zkus to znovu.',
  },
  lost: {
    title: 'Kamera se odpojila',
    text: 'Připoj ji znovu, nebo jí vrať povolení v adresním řádku, a zkus to znovu.',
  },
  unsupported: {
    title: 'Prohlížeč kameru nepodporuje',
    text: 'Otevři BoxER v aktuálním Chromu, Edgi, Firefoxu nebo Safari přes HTTPS.',
  },
  'model-failed': {
    title: 'Model pro rozpoznání se nenačetl',
    text: 'Zkontroluj připojení a obnov stránku. Trénink s časomírou funguje i bez kamery.',
  },
};

const ACCENT = '#d9f63f';
const ALERT_MS = 5000;

/** A phase in a few words: what is coming. */
export function describePhase(p: Phase | undefined): string {
  if (!p) return 'Konec — zápis do deníku';
  const name = EXERCISE_NAME[p.exercise];
  if (p.kind === 'ready') {
    return p.exercise === 'shadowbox' ? 'Nasaď rukavice' : `Připrav se: ${name}`;
  }
  if (p.kind === 'rest') return `Pauza ${clock((p.durationS ?? 0) * 1000)}`;
  if (p.kind === 'countdown') return `Odpočet ${p.durationS} s`;
  if (countsReps(p.exercise)) return `${name}: ${countOf(p.exercise, p.targetReps ?? 0)}`;
  if (p.exercise === 'armCircles') {
    return `${name} ${DIRECTION_TEXT[p.direction ?? 'forward']} · ${p.durationS} s`;
  }
  const unit = p.exercise === 'shadowbox' ? 'kolo' : 'série';
  return `${name}: ${unit} ${p.set} · ${clock((p.durationS ?? 0) * 1000)}`;
}

/** How many sets (or rounds) an exercise has in a programme. */
const setsOf = (phases: Phase[], ex: Exercise) =>
  Math.max(0, ...phases.filter((p) => p.exercise === ex && p.kind === 'work').map((p) => p.set));

export function renderTraining(root: HTMLElement, route: Route): () => void {
  const params = route.params;
  const mode = (['auto', 'routine', 'single'].includes(params.get('mode') ?? '')
    ? params.get('mode') : 'auto') as Mode;
  const exParam = params.get('ex') as Exercise | null;
  const speed = Number(params.get('speed') ?? '1') || 1;
  /** `?fps=` makes the demo athlete a camera of that many poses a second (a slow phone). */
  const demoFps = Number(params.get('fps')) || undefined;
  /** `?record=1` keeps every pose the source delivers (landmarks only, never a picture) on
   *  `window.boxerFrames`, so a recording can be replayed through the analysers offline. */
  const recorded: PoseFrame[] | null = params.get('record') === '1' ? [] : null;
  if (recorded) (globalThis as { boxerFrames?: PoseFrame[] }).boxerFrames = recorded;

  let source: FrameSource | null = null;
  let srcKind: UiMeta['src'] = 'none';
  let demoName = params.get('demo') ?? 'demo';
  let coach: Coach | null = null;
  let coachFor: Exercise | null = null;
  /** Whether the signal is good enough to grade punches (src/analysis/quality.ts). */
  let scoring = false;
  let runner: Runner | null = null;
  let shownStatus = '';
  let lastSecond = -1;
  /** The one screen wake lock of this view, taken once whoever asks first. */
  let awake: Promise<() => void> | null = null;
  /** Bumped by every start and stop of a source: a start that finds it changed gives up. */
  let startGen = 0;
  let persistedAt = 0;
  /** Loaded once per training view, the first time the camera starts. */
  let kernel: ReturnType<typeof poseKernel> | null = null;
  let disposed = false;
  let frameT = 0;
  const frames = createFrameClock();
  let sessionCount = 0;
  /** The work phase the plank's unbroken hold is measured in. */
  let heldIn = -1;
  let endArmed: ReturnType<typeof setTimeout> | null = null;
  const detail: Partial<Record<Exercise, Record<string, number>>> = {};
  const faults: Partial<Record<Exercise, Record<string, number>>> = {};
  const alerts = new Map<string, { text: string; at: number; tone: 'warn' | 'info' }>();
  const savedAuto: Session[] = [];

  root.innerHTML = skeleton(mode, exParam);
  const stage = $('#stage', root);
  const video = $<HTMLVideoElement>('video', stage);
  const canvas = $<HTMLCanvasElement>('canvas', stage);
  const bind = (k: string) => $(`[data-bind="${k}"]`, stage);
  const biomech = mountBiomech({ canvas, host: bind('biomech'), accent: ACCENT, params,
    setParams });
  /** The live 3D skeleton under the picture; off unless `?3d=1`. */
  const body3d = livePanel(bind('live-3d'), params.get('3d') === '1');
  bind('live-3d-toggle').setAttribute('aria-pressed', String(params.get('3d') === '1'));
  const technique = techniquePanel(bind('technique'));
  const exerciseLive = liveExerciseChart(bind('exercise-live'));
  const footwork = footworkTimeline(bind('footwork'));
  const unframe = maximisable(stage);
  const recap = setSummary(bind('summary'));
  const meter = new SignalMeter();
  const pause = pauseNote(bind('counting-paused'));
  /** `?lag=` says how late (ms) the demo athlete's poses pretend to come. */
  const lag = Number(params.get('lag') ?? '0') || 0;
  /** The framing guide over the picture; `?overlay=0` keeps it off. */
  let overlayOn = params.get('overlay') !== '0';
  const framing = framingOverlay(bind('framing'));
  bind('framing-toggle').setAttribute('aria-pressed', String(overlayOn));
  /** The camera's own picture shape; the demo athlete is framed in 4:3. */
  const aspect = () => (srcKind === 'camera' && video.videoWidth && video.videoHeight
    ? video.videoWidth / video.videoHeight : 4 / 3);
  /** How the box crops that picture: both overlays follow it. */
  const fit = () => (srcKind === 'camera'
    ? coverFit(video.videoWidth, video.videoHeight, canvas.width, canvas.height) : FULL);

  let cueCount = 0;
  let controlsAt = 0;
  /** Plays a cue and leaves a trace on the page (tests read it; it costs nothing). */
  function play(c: Cue) {
    cues().play(c);
    cueCount++;
    document.documentElement.dataset.cues = String(cueCount);
    document.documentElement.dataset.lastCue = c;
  }
  /** A tap that lands right after the buttons changed was meant for the old ones. */
  const stale = () => performance.now() - controlsAt < 400;

  void cues().unlock().catch(() => undefined);
  cues().muted = soundPrefs().muted;

  // The stage says it too: in full screen the page's own alert is out of sight.
  const unwatchScripts = watchScripts(() => {
    const el = bind('scripts');
    el.hidden = !scriptsLoading() && !scriptFailure();
    el.textContent = scriptFailure() ? KERNEL_FAILED.title : KERNEL_FAILED.loading;
    el.className = `absolute inset-x-3 top-3 w-fit ${badge(scriptFailure() ? 'red' : 'gray')}`;
  });

  // ---- frames -------------------------------------------------------------------------------

  function setModel(state: 'idle' | 'loading' | 'ready' | 'error', text: string) {
    const el = bind('model');
    el.dataset.state = state;
    el.hidden = state === 'idle';
    el.textContent = text;
  }

  function setPresence(present: boolean | null) {
    const el = bind('presence');
    el.dataset.present = present === null ? '' : String(present);
    el.hidden = present === null;
    el.textContent = present ? 'V záběru' : 'Nikdo v záběru';
    el.className = badge(present ? 'green' : 'gray');
  }

  function setDetected(ex: Exercise | null) {
    const el = bind('detected');
    el.dataset.exercise = ex ?? '';
    el.textContent = ex ? `Poznáno: ${EXERCISE_NAME[ex]}` : 'Čekám na cvik';
    el.className = badge(ex ? 'lime' : 'gray');
  }

  /** Nothing has started: a phone shows the start buttons first, above the picture. */
  function setIdle(on: boolean) {
    stage.dataset.idle = String(on && mode === 'auto');
  }

  function showError(code: string) {
    const help = CAMERA_HELP[code] ?? CAMERA_HELP.unsupported;
    // Automatic mode's own start buttons are right above the message.
    const ways = mode === 'auto' ? '' : `<div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="${BTN.secondary}" data-action="camera"
            >Zkusit znovu</button>
          <button type="button" class="${BTN.secondary}" data-action="demo"
            data-testid="fallback-demo">Pustit ukázku</button>
        </div>`;
    bind('error').innerHTML = `<div class="flex items-start gap-3 rounded-lg border
      border-red-300 bg-red-50 p-3 text-sm text-red-800 sm:p-4 dark:border-red-800 dark:bg-gray-800
      dark:text-red-400" role="alert" data-testid="camera-error" data-code="${esc(code)}">
      ${icon('alert', 'h-5 w-5 shrink-0')}
      <div class="flex-1"><p class="font-semibold">${esc(help.title)}</p>
        <p class="mt-1">${esc(help.text)}</p>${ways}</div></div>`;
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
  }

  /** What the journal has so far of the session, the set or all the rounds; null outside of work. */
  function tally(): number | null {
    if (mode === 'auto') return sessionCount;
    if (!runner || runner.done) return null;
    const { phase } = runner.current();
    if (phase.kind !== 'work') return null;
    // A set's reps or a plank's seconds in line; else the circles or punches of the exercise.
    return timedCount(phase) ?? sumDetail(detail[phase.exercise]);
  }

  function onFrame(frame: PoseFrame | null, t: number, raw = frame) {
    if (disposed) return;
    const began = performance.now();
    frameT = frames.seen(frame?.t ?? t);
    if (frame && recorded) recorded.push(frame);
    // The camera stamps a frame before the pose model runs, so its age now is the latency.
    const camera = srcKind === 'camera' ? source as CameraSource | null : null;
    const signal = meter.push(frameT, camera ? camera.age?.() ?? 0 : lag);
    scoring = signal.scoreable === true;
    // The rate every number is judged at (src/biomech/evidence.ts): 0 while it warms up.
    setPoseRate(signal.fps);
    technique.signal(signal.scoreable);
    footwork.tick(frameT);
    if (srcKind !== 'none') framing.update(frame, aspect(), srcKind === 'camera', fit());
    if (mode === 'auto') feedAuto(frame, raw);
    else feedRun(frame, raw);
    const shown = mode === 'auto' ? coach?.exercise ?? coach?.detectedExercise ?? null
      : runner && !runner.done ? runner.current().phase.exercise : null;
    exerciseLive.update(coach, shown, frameT);
    // Before the overlay, whose frame time counts everything a frame costs.
    body3d.push(frame, frame?.t ?? t, raw);
    const working = runner && !runner.done && runner.state.status === 'running'
      && runner.current().phase.kind === 'work';
    pause((mode === 'auto' || working) && coach ? coach.paused : null);
    biomech.frame(frame, {
      t: frame?.t ?? t,
      began,
      mirror: srcKind === 'camera',
      fit: fit(),
      guide: overlayOn,
      badge: framing.badge,
      count: tally(),
      detectMs: srcKind === 'camera' ? (source as CameraSource).detectMs : null,
      fps: srcKind === 'camera' ? (source as CameraSource).fps : undefined,
      delegate: srcKind === 'camera' ? (source as CameraSource).delegate : null,
      videoWidth: srcKind === 'camera' ? (source as CameraSource).videoWidth : undefined,
      videoHeight: srcKind === 'camera' ? (source as CameraSource).videoHeight : undefined,
      captureFps: srcKind === 'camera' ? (source as CameraSource).videoFrameRate : undefined,
      raw,
      coach,
      explain: mode === 'auto' || !!working,
    });
  }

  async function startSource(kind: 'camera' | 'demo') {
    stopSource();
    // A newer start (a double tap with gloves on) or a stop makes this one give up after its
    // next await, closing whatever it opened.
    const gen = ++startGen;
    const current = () => !disposed && gen === startGen;
    srcKind = kind;
    setIdle(false);
    bind('error').innerHTML = '';
    bind('placeholder').hidden = true;
    bind('framing').hidden = !overlayOn;
    video.hidden = kind !== 'camera';
    if (mode === 'auto') {
      coach = new Coach();
      sessionCount = 0;
    }
    setDetected(null);
    setPresence(null);
    technique.reset();
    footwork.reset();
    meter.reset();
    frames.reset();
    frameT = 0;
    resize();
    kernel ??= poseKernel();
    body3d.start(kind === 'demo');
    if (kind === 'camera') {
      setModel('loading', 'Načítám model…');
      const k = await kernel;
      if (!current()) return;
      k.kernel.reset();
      biomech.use(k.kernel);
      bind('model').dataset.kernel = k.kernel.kind;
      const smooth = (f: PoseFrame) => biomech.timed('smooth', () => k.kernel.smooth(f));
      source = cameraSource(video, smooth, (e) => {
        if (current()) failSource(e.code);
      }, speed);
    } else {
      setModel('ready', 'Ukázka bez kamery');
      source = demoSource(demoName, speed, params.get('hide')?.split(','), demoFps);
      // The demo needs no filter, so it starts at once; the overlay joins when the kernel is in.
      void kernel.then((k) => {
        if (current()) biomech.use(k.kernel);
      });
    }
    setParams({ src: kind, demo: kind === 'demo' ? demoName : null, go: null });
    if (runner) saveMeta(meta());
    const s = source;
    try {
      await s.start((f, _v, t, raw) => onFrame(f, t, raw));
      if (!current()) {
        s.stop();
        return;
      }
      if (kind === 'camera') {
        const cam = s as FrameSource & { delegate?: string | null };
        setModel('ready', `Model připraven${cam.delegate ? ` · ${cam.delegate}` : ''}`);
        // Until the model sees someone, nobody is in view.
        if (bind('presence').dataset.present === '') setPresence(false);
      }
      ensureAwake();
      resize();
    } catch (e) {
      if (!current()) return;
      failSource(e instanceof FrameSourceError ? e.code : 'unsupported');
      return;
    }
    paint();
  }

  /** The source failed (or never started): say why and offer the way out. */
  function failSource(code: string) {
    closeAuto();
    stopSource();
    srcKind = 'none';
    setModel('error', 'Kamera neběží');
    setPresence(null);
    setDetected(null);
    bind('placeholder').hidden = false;
    setIdle(true);
    showError(code);
    paint();
  }

  function ensureAwake() {
    awake ??= keepAwake().then((rel) => {
      // The view closed while the lock was being taken: give it back at once.
      if (disposed) rel();
      return rel;
    });
  }

  function stopSource() {
    startGen++;
    source?.stop();
    source = null;
    setPoseRate(0);
    biomech.reset();
    pause(null);
    // The chart belongs to the source's own clock: the next one starts it afresh.
    exerciseLive.update(null, null, frameT);
    framing.clear();
    bind('framing').hidden = true;
    const stream = video.srcObject as MediaStream | null;
    stream?.getTracks?.().forEach((t) => t.stop());
    video.srcObject = null;
  }

  // ---- automatic mode -----------------------------------------------------------------------

  function feedAuto(frame: PoseFrame | null, raw: PoseFrame | null) {
    if (!coach) return;
    coach.shadowbox.scoring = scoring;
    coach.shadowbox.aspect = srcKind === 'camera' ? aspect() : 1;
    recap.frame(frame, scoring);
    for (const e of coach.update(frame, frameT, raw)) handleAuto(e);
    // The open session's own count: the reps that proved the exercise are already in it.
    if (coach.exercise) sessionCount = coach.count;
    paint();
  }

  function handleAuto(e: CoachEvent) {
    recap.note(e);
    technique.note(e);
    footwork.note(e);
    if (e.type === 'presence') setPresence(e.present);
    else if (e.type === 'detected') setDetected(e.exercise);
    else if (e.type === 'start') play('start');
    else if (e.type === 'fault') warn(e.fault);
    else if (e.type === 'prompt') speak(pauseText(e.pause));
    else if (e.type === 'end') {
      sessionCount = e.summary.count;
      saveAuto(e);
    }
  }

  /** Ends automatic mode's open session, if any, and saves it. */
  function closeAuto() {
    if (coach && mode === 'auto') for (const e of coach.stop(frameT)) handleAuto(e);
  }

  function saveAuto(e: Extract<CoachEvent, { type: 'end' }>) {
    if (e.summary.count === 0 && e.summary.durationMs < 3000) return;
    const startedAt = frames.wallOf(e.summary.startT);
    const s = sessionFromSummary(e.summary, {
      source: srcKind === 'camera' ? 'camera' : 'demo',
      startedAt,
    });
    const saved = writeAuto(s, `${EXERCISE_NAME[e.summary.exercise]} · ${countText(
      e.summary.exercise, e.summary.count)}`);
    // Only at once: after a later retry the camera has gone on to another set.
    if (saved) recap.auto(saved, e.summary.count);
  }

  /** The sessions the journal refused, all on one toast: a phone has no room for a pile. */
  let refused: Array<{ s: NewSession; what: string }> = [];
  let refusedToast = 0;
  function offerRefused(s: NewSession, what: string) {
    refused.push({ s, what });
    dismissToast(refusedToast);
    refusedToast = toast(`Zápis do deníku se nepodařil: ${refused.map((x) => x.what).join(', ')}. `
      + 'Nejspíš je plné úložiště prohlížeče.', {
      action: 'Zkusit znovu',
      run: () => {
        const again = refused;
        refused = [];
        for (const x of again) writeAuto(x.s, x.what);
      },
      ms: 0,
    });
  }

  /** Writes a session to the journal; a refused write (full storage) stays on offer. */
  function writeAuto(s: NewSession, what: string): Session | null {
    let r;
    try {
      r = journal.save(s);
    } catch {
      offerRefused(s, what);
      return null;
    }
    if (r.status === 'conflict') return null;
    const { session } = r;
    savedAuto.unshift(session);
    play('done');
    toast(`Uloženo do deníku: ${what}`, {
      action: 'Vrátit',
      run: () => {
        journal.remove(session.id);
        recap.forget(session.id);
        const i = savedAuto.findIndex((x) => x.id === session.id);
        if (i >= 0) savedAuto.splice(i, 1);
        paint();
      },
    });
    paint();
    return session;
  }

  // ---- routine and single exercise ----------------------------------------------------------

  function meta(): UiMeta {
    return {
      mode: mode === 'routine' ? 'routine' : 'single',
      ...(exParam ? { ex: exParam } : {}),
      src: srcKind,
      ...(srcKind === 'demo' ? { demo: demoName } : {}),
    };
  }

  function persist() {
    if (!runner) return;
    saveDraft(runner.state);
    saveMeta(meta());
  }

  function feedRun(frame: PoseFrame | null, raw: PoseFrame | null) {
    if (!runner || runner.done) return;
    const { phase } = runner.current();
    if (coachFor !== phase.exercise) {
      coach = new Coach(phase.exercise, {}, coach?.gate);
      coach.begin(frameT);
      coachFor = phase.exercise;
    }
    const working = phase.kind === 'work' && runner.state.status === 'running';
    // A plank's longest hold is measured within its set, not from the countdown before it.
    if (working && phase.index !== heldIn) {
      heldIn = phase.index;
      coach!.plank.restart();
    }
    coach!.shadowbox.scoring = scoring;
    coach!.shadowbox.aspect = srcKind === 'camera' ? aspect() : 1;
    coach!.prompting = working;
    if (working) recap.frame(frame, scoring, phase);
    for (const e of coach!.update(frame, frameT, raw)) {
      if (e.type === 'presence') setPresence(e.present);
      else if (e.type === 'detected') setDetected(e.exercise);
      technique.note(e);
      footwork.note(e);
      if (!working) continue;
      recap.note(e, phase);
      if (e.type === 'action') onRunAction(phase, e.label);
      else if (e.type === 'prompt') speak(pauseText(e.pause));
      else if (e.type === 'technique') {
        bump(detail, phase.exercise, e.label);
        runner.annotate(phase.exercise, note(phase.exercise));
      } else if (e.type === 'grade') {
        const d = (detail[phase.exercise] ??= {});
        d.formPoints = (d.formPoints ?? 0) + e.score;
        d.graded = (d.graded ?? 0) + 1;
        runner.annotate(phase.exercise, note(phase.exercise));
      }
      else if (e.type === 'fault') {
        bump(faults, phase.exercise, e.fault);
        runner.annotate(phase.exercise, note(phase.exercise));
        warn(e.fault);
      }
    }
  }

  function onRunAction(phase: Phase, label: string) {
    if (!runner) return;
    const ex = phase.exercise;
    // The reps the camera counted, as the automatic records keep them: they tell a set it
    // watched from one tapped by hand.
    if (label === 'rep') {
      bump(detail, ex, 'reps');
      runner.annotate(ex, note(ex));
    }
    if (countsReps(ex)) {
      runner.addRep(1);
      const reps = runner.state.reps[phase.index] ?? 0;
      if (phase.targetReps && reps >= phase.targetReps) confirmPhase(phase.index);
      else persist();
      paint();
      return;
    }
    // Lunges and jumping jacks are reps of a timed set: the camera counts them into the set.
    if (COUNTS_REPS.includes(ex)) runner.addRep(1);
    // A lunge says its front leg; a jack is a plain rep, already in the set's count.
    if (label !== 'rep') bump(detail, ex, label);
    if (ex === 'plank') {
      const run = Math.floor(coach!.plank.snapshot().runMs / 1000);
      detail.plank!.bestS = Math.max(detail.plank!.bestS ?? 0, run);
    }
    runner.annotate(ex, note(ex));
    if (ex === 'armCircles' && phase.direction && label !== phase.direction) {
      say('direction', `Teď ${DIRECTION_TEXT[phase.direction]}`, 'info');
    }
  }

  const note = (ex: Exercise) => ({
    ...(detail[ex] ? { detail: { ...detail[ex] } } : {}),
    ...(faults[ex] ? { faults: { ...faults[ex] } } : {}),
  });

  function confirmPhase(index: number) {
    if (!runner) return;
    const cue = runner.confirm(undefined, index);
    if (cue) play(cue);
    persist();
    paint();
  }

  function tick() {
    if (disposed) return;
    if (runner && !runner.done) {
      // The runner keeps its own monotonic session clock: a wall clock set back mid-run
      // neither freezes the timer nor credits time twice.
      const cue = runner.tick();
      if (cue) play(cue);
      // Every few seconds the draft records that this page is alive (restoreState reads it).
      const t = performance.now();
      if (cue || t - persistedAt > 5000) {
        persistedAt = t;
        persist();
      }
      const { phase, remainingMs } = runner.current();
      // Three short beeps before a timed phase ends: work, rest and the countdown alike.
      if (remainingMs !== null && runner.state.status === 'running') {
        const sec = Math.ceil(remainingMs / 1000);
        if (sec !== lastSecond && sec >= 1 && sec <= 3 && phase.kind !== 'work') {
          play('countdown');
        }
        lastSecond = sec;
      }
    }
    paint();
  }

  function startRun(r: Runner) {
    runner = r;
    // A plan's training says which plan and which day, also when it comes back from a draft.
    const ref = parsePlanRoutineId(r.state.routineId);
    if (ref) bind('title').textContent = `${ref.plan.name} · trénink ${ref.day + 1}`;
    // A reload of this address continues the run instead of asking.
    setParams({ resume: '1' });
    for (const ex of EXERCISES) {
      const n = r.state.notes?.[ex];
      if (n?.detail) detail[ex] = { ...n.detail };
      if (n?.faults) faults[ex] = { ...n.faults };
    }
    persist();
    ensureAwake();
    paint();
  }

  // ---- alerts and speech --------------------------------------------------------------------

  function warn(f: Fault) {
    say(f, FAULT_TEXT[f], 'warn');
  }

  function say(key: string, text: string, tone: 'warn' | 'info') {
    const now = Date.now();
    const prev = alerts.get(key);
    alerts.set(key, { text, at: now, tone });
    if (!prev || now - prev.at > ALERT_MS) {
      speak(text);
    }
    paintAlerts();
  }

  function speak(text: string) {
    if (soundPrefs().speech) cues().say(text);
  }

  function paintAlerts() {
    const now = Date.now();
    for (const [k, a] of alerts) if (now - a.at > ALERT_MS) alerts.delete(k);
    const box = stage.querySelector<HTMLElement>('[data-bind="alerts"]');
    if (!box) return;
    box.innerHTML = [...alerts.entries()].map(([k, a]) => `
      <div class="flex items-center gap-2 rounded-lg p-3 text-base font-semibold
        ${a.tone === 'warn'
          ? 'bg-yellow-50 text-yellow-800 dark:bg-gray-900 dark:text-yellow-300'
          : 'bg-blue-50 text-blue-800 dark:bg-gray-900 dark:text-blue-300'}"
        role="alert" data-testid="form-alert" data-fault="${esc(k)}">
        ${icon('alert', 'h-5 w-5 shrink-0')}<span>${esc(a.text)}</span></div>`).join('');
  }

  // ---- painting -----------------------------------------------------------------------------

  function paint() {
    if (disposed) return;
    paintAlerts();
    if (mode === 'auto') paintAuto();
    else paintRun();
  }

  function paintAuto() {
    const ex = coach?.exercise ?? coach?.detectedExercise ?? null;
    bind('eyebrow').textContent = srcKind === 'none' ? 'Automatický režim'
      : ex ? 'Cvičíš' : 'Čekám, až začneš';
    bind('exercise').textContent = ex ? EXERCISE_NAME[ex] : 'Kterýkoli cvik';
    setBig(String(sessionCount), ex ? countWord(ex, sessionCount) : 'opakování', sessionCount);
    bind('set').textContent = '';
    bind('next').textContent = srcKind === 'none'
      ? 'Zapni kameru nebo pusť ukázku.'
      : 'Stačí začít cvičit. Po chvíli klidu se série uloží sama.';
    const list = savedAuto.slice(0, 5).map((s) => `<li class="flex justify-between gap-2 py-1
      text-sm text-gray-700 dark:text-gray-300" data-testid="auto-saved-item">
      <span>${esc(s.blocks.map((b) => EXERCISE_NAME[b.exercise]).join(', '))}</span>
      <span class="digits">${esc(s.blocks.map((b) => countText(b.exercise,
        b.reps ?? sumDetail(b.detail))).join(', '))}</span></li>`).join('');
    bind('extra').innerHTML = list
      ? `<p class="mb-1 text-xs font-semibold tracking-wide text-gray-500 uppercase
          dark:text-gray-400">Uloženo v tomto tréninku</p><ul class="divide-y divide-gray-200
          dark:divide-gray-700">${list}</ul>`
      : '';
    const controls = srcKind === 'none' ? 'idle' : 'running';
    if (shownStatus !== controls) {
      shownStatus = controls;
      bind('controls').innerHTML = srcKind === 'none'
        ? `<button type="button" class="${BTN.primary} w-full" data-action="camera"
            data-testid="stage-camera">${icon('camera', 'mr-2 h-5 w-5')}Zapnout kameru</button>
           <button type="button" class="${BTN.secondary} w-full" data-action="demo"
            data-testid="stage-demo">${icon('user', 'mr-2 h-5 w-5')}Ukázka bez kamery</button>`
        : `<button type="button" class="${BTN.secondary} w-full" data-action="stop"
            data-testid="stop">${icon('stop', 'mr-2 h-5 w-5')}Ukončit a uložit</button>`;
    }
  }

  function setBig(text: string, label: string, count: number | null) {
    const big = bind('big');
    big.textContent = text;
    bind('big-label').textContent = label;
    const rc = bind('rep-count');
    rc.dataset.count = count === null ? '' : String(count);
  }

  /** What the camera has counted in a timed set: its reps, or the plank's seconds in line. */
  function timedCount(phase: Phase): number | null {
    if (phase.exercise === 'plank') return detail.plank?.heldS ?? 0;
    return COUNTS_REPS.includes(phase.exercise) ? runner?.state.reps[phase.index] ?? 0 : null;
  }

  function paintRun() {
    if (!runner) return;
    recap.run(runner, srcKind === 'demo');
    const st = runner.state;
    if (runner.done) {
      if (shownStatus !== 'final') {
        shownStatus = 'final';
        persist();
        paintFinal();
      }
      return;
    }
    const { phase, remainingMs, elapsedMs } = runner.current();
    const next = st.phases[phase.index + 1];
    const total = setsOf(st.phases, phase.exercise);
    bind('eyebrow').textContent = st.status === 'paused'
      ? 'Pozastaveno'
      : phase.kind === 'work' && total
        ? `${PHASE_TEXT.work} · ${phase.exercise === 'shadowbox' ? 'kolo' : 'série'} `
          + `${phase.set}/${total}`
        : PHASE_TEXT[phase.kind];
    bind('exercise').textContent = phase.kind === 'ready'
      ? describePhase(phase)
      : phase.exercise === 'armCircles' && phase.kind === 'work'
        ? `${EXERCISE_NAME.armCircles} ${DIRECTION_TEXT[phase.direction ?? 'forward']}`
        : EXERCISE_NAME[phase.exercise];
    const counted = phase.kind === 'work' ? timedCount(phase) : null;
    bind('set').textContent = phase.kind === 'work' && countsReps(phase.exercise)
      ? `Cíl ${countOf(phase.exercise, phase.targetReps ?? 0)}`
      : counted === null ? '' : `Napočítáno ${countOf(phase.exercise, counted)}`;
    if (phase.kind === 'work' && countsReps(phase.exercise)) {
      const reps = st.reps[phase.index] ?? 0;
      setBig(String(reps), `z ${phase.targetReps ?? '–'} · ${clock(elapsedMs)}`, reps);
    } else if (phase.kind === 'ready') {
      setBig('—', 'až budeš připraven, potvrď', null);
    } else {
      setBig(countdown(remainingMs ?? 0), phase.kind === 'work' ? 'zbývá' : 'do konce', counted);
    }
    bind('next').textContent = `Další: ${describePhase(next)}`;
    const done = st.log.length;
    const pct = Math.round((done / st.phases.length) * 100);
    bind('extra').innerHTML = `<div class="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700"
      role="progressbar" aria-label="Průběh tréninku" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${pct}"><div class="h-2 rounded-full bg-primary-400"
      style="width:${pct}%"></div></div>
      <p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Odměřená práce
      ${esc(duration(runner.totals().workMs))}</p>`;

    const key = `${phase.index}:${st.status}`;
    if (key !== shownStatus) {
      shownStatus = key;
      bind('controls').innerHTML = runControls(phase, st.status === 'paused');
      controlsAt = performance.now();
      bind('controls').dataset.phase = String(phase.index);
      bind('controls').dataset.kind = phase.kind;
      persist();
    }
  }

  function runControls(phase: Phase, paused: boolean): string {
    const pause = paused
      ? `<button type="button" class="${BTN.primary} w-full" data-action="resume"
          data-testid="resume-run">${icon('play', 'mr-2 h-5 w-5')}Pokračovat</button>`
      : `<button type="button" class="${BTN.secondary} w-full" data-action="pause"
          data-testid="pause">${icon('pause', 'mr-2 h-5 w-5')}Pauza</button>`;
    if (phase.kind === 'ready') {
      return `<button type="button" class="${BTN.primary} min-h-24 w-full text-xl"
        data-action="confirm" data-index="${phase.index}" data-testid="confirm">
        ${icon('check', 'mr-2 h-7 w-7')}Jsem připraven</button>`;
    }
    if (phase.kind === 'work' && countsReps(phase.exercise)) {
      const one = countWord(phase.exercise, 1);
      return `<button type="button" class="${BTN.primary} min-h-28 w-full text-3xl"
          data-action="rep" data-testid="add-rep" aria-label="Přičíst 1 ${one}">
          ${icon('plus', 'mr-2 h-8 w-8')}1</button>
        <div class="grid grid-cols-2 gap-3">
          <button type="button" class="${BTN.secondary}" data-action="unrep"
            data-testid="remove-rep" aria-label="−1 ${one}">−1</button>
          <button type="button" class="${BTN.secondary}" data-action="confirm"
            data-index="${phase.index}" data-testid="confirm">
            ${icon('check', 'mr-2 h-5 w-5')}Hotovo</button>
        </div>${pause}`;
    }
    return pause;
  }

  function paintFinal() {
    if (!runner) return;
    const t = runner.totals();
    const blocks = runner.blocks();
    const empty = t.sets === 0 && t.reps === 0 && t.workMs === 0;
    bind('end-wrap').hidden = true;
    bind('panel').innerHTML = `<div data-testid="final">
      <p class="text-xs font-semibold tracking-widest text-primary-800 uppercase
        dark:text-primary-400">Uzávěrka tréninku</p>
      <h2 class="mt-1 text-2xl font-bold text-gray-900 dark:text-white">${empty
        ? 'Nic k zápisu' : 'Hotovo. Sedí čísla?'}</h2>
      ${empty ? `<p class="mt-2 text-sm text-gray-500 dark:text-gray-400">Trénink skončil dřív,
        než začala práce. Do deníku se nic nezapíše.</p>` : finalTable(blocks, t)}
      <div class="mt-4 flex flex-col gap-3" data-bind="save-area">
        ${empty
          ? `<a href="#/" class="${BTN.primary} w-full" data-action="leave-empty"
              data-testid="leave-empty">Zpět na přehled</a>`
          : `<button type="button" class="${BTN.primary} w-full" data-action="save"
              data-testid="save">${icon('check', 'mr-2 h-5 w-5')}Uložit do deníku</button>
             <button type="button" class="${BTN.secondary} w-full" data-action="discard"
              data-testid="discard">Zahodit trénink</button>`}
      </div></div>`;
  }

  function save() {
    if (!runner) return;
    // The run says what it was, not the address it was resumed from.
    // What the demo athlete did is a demo, also in a routine: it is nobody's past session.
    const own = runner.state.routineId ? 'routine' : 'single';
    const s = sessionFromRun(runner, { source: srcKind === 'demo' ? 'demo' : own });
    let r;
    try {
      r = journal.save(s);
    } catch (e) {
      $('[data-bind="save-area"]', stage).insertAdjacentHTML('afterbegin', `<p role="alert"
        class="text-sm text-red-700 dark:text-red-400" data-testid="save-error">Zápis se
        nepodařil (${esc((e as Error).message)}). Trénink zůstává rozdělaný v tomto
        prohlížeči; zkus to znovu.</p>`);
      return;
    }
    if (r.status === 'conflict') return showConflict(s);
    saved(r.session);
  }

  function saved(s: Session) {
    clearDraft();
    clearMeta();
    play('done');
    // A reload of this screen shows the record again, it does not start a new training.
    setParams({ resume: null, src: null, go: null, saved: s.id });
    showSaved(s);
  }

  function showSaved(s: Session) {
    $('[data-bind="save-area"]', stage).innerHTML = `<div class="rounded-lg bg-green-50 p-4
      text-sm text-green-800 dark:bg-gray-900 dark:text-green-400" role="status"
      data-testid="saved-ok">Uloženo do deníku jako jeden zápis.</div>
      <a href="${href('/historie', { day: s.day, session: s.id })}" class="${BTN.primary}
      w-full" data-testid="open-entry">Otevřít v historii</a>
      ${planLink(s)}
      <a href="#/" class="${BTN.secondary} w-full">Přehled</a>`;
  }

  function showConflict(incoming: NewSession) {
    $('[data-bind="save-area"]', stage).innerHTML = `<div class="rounded-lg border
      border-yellow-300 bg-yellow-50 p-4 text-sm text-yellow-800 dark:border-yellow-800
      dark:bg-gray-900 dark:text-yellow-300" role="alert" data-testid="conflict">
      V deníku už je zápis tohoto tréninku, ale s jinými čísly (nejspíš z jiného okna).
      Dokončená práce je v bezpečí: vyber, který zápis platí.</div>
      <button type="button" class="${BTN.primary} w-full" data-action="replace"
        data-testid="replace-existing">Nahradit tímto tréninkem</button>
      <button type="button" class="${BTN.secondary} w-full" data-action="keep"
        data-testid="keep-existing">Ponechat původní zápis</button>`;
    pendingConflict = incoming;
  }
  let pendingConflict: NewSession | null = null;

  // ---- actions ------------------------------------------------------------------------------

  const unbind = onAction(stage, {
    camera: () => void startSource('camera'),
    demo: () => void startSource('demo'),
    stop: () => {
      closeAuto();
      stopSource();
      srcKind = 'none';
      setModel('idle', '');
      setPresence(null);
      setDetected(null);
      bind('placeholder').hidden = false;
      setParams({ src: null, go: null });
      shownStatus = '';
      paint();
    },
    rep: () => {
      if (stale()) return;
      runner?.addRep(1);
      persist();
      paint();
    },
    unrep: () => {
      if (stale()) return;
      runner?.addRep(-1);
      persist();
      paint();
    },
    confirm: (el) => {
      if (!stale()) confirmPhase(Number(el.dataset.index));
    },
    pause: () => {
      runner?.pause();
      persist();
      paint();
    },
    resume: () => {
      runner?.resume();
      persist();
      paint();
    },
    end: (el) => {
      if (!runner || runner.done) return;
      if (!endArmed) {
        el.textContent = 'Klepni znovu: ukončit';
        el.dataset.armed = 'true';
        endArmed = setTimeout(() => {
          endArmed = null;
          el.textContent = 'Ukončit';
          el.dataset.armed = 'false';
        }, 3000);
        return;
      }
      clearTimeout(endArmed);
      endArmed = null;
      el.hidden = true;
      runner.finish();
      persist();
      play('done');
      paint();
    },
    save: () => save(),
    discard: (el) => {
      if (el.dataset.armed !== 'true') {
        el.dataset.armed = 'true';
        el.textContent = 'Opravdu zahodit? Klepni znovu';
        return;
      }
      runner?.abandon();
      clearDraft();
      clearMeta();
      setParams({ resume: null });
      toast('Trénink zahozen. Do deníku se nic nezapsalo.');
      go('/');
    },
    'leave-empty': () => {
      runner?.abandon();
      clearDraft();
      clearMeta();
      setParams({ resume: null });
      go('/');
    },
    replace: () => {
      if (!pendingConflict) return;
      saved(journal.replace(pendingConflict));
    },
    keep: () => {
      const s = pendingConflict && journal.get(pendingConflict.id);
      if (s) saved(s);
    },
    framing: (el) => {
      overlayOn = !overlayOn;
      el.setAttribute('aria-pressed', String(overlayOn));
      setParams({ overlay: overlayOn ? null : '0' });
      bind('framing').hidden = !overlayOn || srcKind === 'none';
      if (!overlayOn) framing.clear();
    },
    'live-3d': (el) => {
      const on = body3d.toggle();
      el.setAttribute('aria-pressed', String(on));
      setParams({ '3d': on ? '1' : null });
    },
    fullscreen: async () => {
      const on = await toggleFullscreen(stage).catch(() => false);
      if (!on && !isFullscreen()) stage.classList.toggle('stage-max');
      setTimeout(resize, 100);
    },
    mute: (el) => {
      const p = soundPrefs();
      const muted = !p.muted;
      localStorage.setItem('boxer.sound.v1', JSON.stringify({ ...p, muted }));
      cues().muted = muted;
      el.setAttribute('aria-pressed', String(muted));
      el.title = muted ? 'Zvuk vypnutý' : 'Zvuk zapnutý';
    },
    'draft-resume': () => {
      // The draft's own mode and exercise, not the page's that offered it.
      const m = loadMeta();
      go('/trenink', { mode: m?.mode ?? mode, resume: '1', ex: m?.ex ?? exParam ?? undefined });
    },
    'draft-discard': () => {
      const d = loadDraft();
      if (d) new RunnerClass(d.phases, { state: d }).abandon();
      clearDraft();
      clearMeta();
      begin();
    },
  });

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape' && stage.classList.contains('stage-max')) {
      stage.classList.remove('stage-max');
      setTimeout(resize, 50);
    }
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', resize);
  /**
   * The page is going away (closing the tab, a reload, another view): automatic mode's set in
   * progress is saved, as stopping would, and a run's draft keeps the moment it was left, so a
   * long absence is not counted as work.
   */
  function leaving() {
    closeAuto();
    if (!runner || runner.done) return;
    runner.tick();
    persist();
  }
  window.addEventListener('pagehide', leaving);
  const timer = setInterval(tick, 250);

  // ---- start --------------------------------------------------------------------------------

  function begin() {
    shownStatus = '';
    if (mode === 'auto') {
      bind('end-wrap').hidden = true;
      paint();
      const src = params.get('src');
      if (src === 'demo' || (src === 'camera' && params.get('go') === '1')) {
        void startSource(src);
      }
      return;
    }
    const draft = loadDraft();
    const live = draft && draft.status !== 'abandoned';
    const savedId = params.get('saved');
    // A live draft wins: its save may have been the one whose answer was lost.
    const done = savedId && !live ? journal.get(savedId) : null;
    if (done) {
      // The saved screen, reloaded: the record again, never a new training.
      bind('end-wrap').hidden = true;
      bind('eyebrow').textContent = 'Uzávěrka tréninku';
      bind('exercise').textContent = 'Uloženo';
      bind('panel').innerHTML = `<div data-testid="final">
        <div class="mt-4 flex flex-col gap-3" data-bind="save-area"></div></div>`;
      showSaved(done);
      return;
    }
    if (live && (params.get('resume') === '1' || savedId)) {
      const m = loadMeta();
      // A draft left for long comes back paused where it was left (restoreState).
      startRun(new RunnerClass(draft.phases, { state: restoreState(draft, Date.now()) }));
      if (m?.demo) demoName = m.demo;
      if (m?.src === 'camera' || m?.src === 'demo') void startSource(m.src);
      return;
    }
    if (live) {
      bind('eyebrow').textContent = 'Rozdělaný trénink';
      bind('exercise').textContent = 'Máš rozdělaný trénink';
      bind('next').textContent = 'Nový trénink by ho nahradil. Rozdělaná práce se neztratí, '
        + 'dokud ji nezahodíš.';
      bind('controls').innerHTML = `<div class="flex flex-col gap-3" data-testid="draft-choice">
          <button type="button" class="${BTN.primary}" data-action="draft-resume"
            data-testid="draft-resume">Pokračovat v rozdělaném</button>
          <button type="button" class="${BTN.secondary}" data-action="draft-discard"
            data-testid="draft-discard">Zahodit a začít nový</button></div>`;
      return;
    }
    // A plan's day (?plan=<id>&day=<n>, 1-based), else the person's own routine.
    const plan = planById(params.get('plan'));
    const day = Number(params.get('day') ?? '1') - 1;
    const r = mode === 'routine'
      ? newRunner({ routine: plan?.days[day] ? planRoutine(plan, day) : currentRoutine() })
      : newRunner({ exercise: exParam && EXERCISES.includes(exParam) ? exParam : 'pushups' });
    startRun(r);
    play('countdown');
    const src = params.get('src');
    if (src === 'camera' || src === 'demo') void startSource(src);
  }

  begin();

  return () => {
    leaving();
    disposed = true;
    setPoseRate(0);
    window.removeEventListener('pagehide', leaving);
    clearInterval(timer);
    if (endArmed) clearTimeout(endArmed);
    unbind();
    unwatchScripts();
    stopSource();
    biomech.dispose();
    body3d.dispose();
    exerciseLive.dispose();
    footwork.dispose();
    unframe();
    void awake?.then((rel) => rel());
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', resize);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
}

function bump(m: Partial<Record<Exercise, Record<string, number>>>, ex: Exercise, k: string) {
  const d = (m[ex] ??= {});
  d[k] = (d[k] ?? 0) + 1;
}

const sumDetail = (d?: Record<string, number>) =>
  d ? [...PUNCH_KINDS, 'forward', 'backward', 'heldS'].reduce((n, k) => n + (d[k] ?? 0), 0) : 0;

function countText(ex: Exercise, n: number): string {
  return `${n} ${countWord(ex, n)}`;
}

function badge(tone: 'green' | 'gray' | 'lime' | 'red'): string {
  const c = {
    green: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    gray: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
    lime: 'bg-primary-100 text-primary-900 dark:bg-primary-400 dark:text-gray-900',
    red: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300',
  }[tone];
  return `rounded-md px-2.5 py-1 text-xs font-semibold ${c}`;
}

function finalTable(blocks: ReturnType<Runner['blocks']>, t: ReturnType<Runner['totals']>) {
  const rows = blocks.map((b) => {
    const chips = detailChips(b.detail);
    return `<tr class="border-b border-gray-200 dark:border-gray-700">
      <th scope="row" class="py-2 pr-2 text-left font-medium text-gray-900 dark:text-white">
        ${esc(EXERCISE_NAME[b.exercise])}${chips ? `<span class="mt-1 flex flex-wrap
        gap-1 font-normal">${chips}</span>` : ''}</th>
      <td class="digits px-2 py-2 text-right">${b.workMs === null ? 'neměřeno'
        : esc(clock(b.workMs))}</td>
      <td class="digits px-2 py-2 text-right">${esc(clock(b.restMs))}</td>
      <td class="digits px-2 py-2 text-right">${b.reps ?? '—'}</td>
      <td class="digits py-2 pl-2 text-right">${b.sets}</td></tr>`;
  }).join('');
  return `<div class="mt-3 overflow-x-auto"><table class="w-full text-sm text-gray-500
    dark:text-gray-400" data-testid="final-table">
    <thead class="text-xs text-gray-500 uppercase dark:text-gray-400"><tr>
      <th scope="col" class="py-2 pr-2 text-left">Úsek</th>
      <th scope="col" class="px-2 py-2 text-right">Práce</th>
      <th scope="col" class="px-2 py-2 text-right">Pauza</th>
      <th scope="col" class="px-2 py-2 text-right">Opak.</th>
      <th scope="col" class="py-2 pl-2 text-right">Série</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr class="font-semibold text-gray-900 dark:text-white">
      <th scope="row" class="py-2 pr-2 text-left">Celkem</th>
      <td class="digits px-2 py-2 text-right" data-testid="total-work"
        data-ms="${t.workMs}">${esc(clock(t.workMs))}${t.workIncomplete ? '*' : ''}</td>
      <td class="digits px-2 py-2 text-right" data-testid="total-rest"
        data-ms="${t.restMs}">${esc(clock(t.restMs))}</td>
      <td class="digits px-2 py-2 text-right" data-testid="total-reps">${t.reps}</td>
      <td class="digits py-2 pl-2 text-right" data-testid="total-sets">${t.sets}</td>
    </tr></tfoot></table></div>
    ${t.workIncomplete ? `<p class="mt-2 text-xs text-gray-500 dark:text-gray-400">* Délka
      práce u kliků se neměří; čas práce je součet odměřených úseků.</p>` : ''}`;
}

/** The way back to a plan from the saved record of one of its trainings. */
function planLink(s: Session): string {
  const ref = parsePlanRoutineId(s.routineId);
  return ref
    ? `<a href="${href('/plany', { plan: ref.plan.id })}" class="${BTN.secondary} w-full"
        data-testid="back-to-plan">${icon('routine', 'mr-2 h-5 w-5')}Zpět na plán
        ${esc(ref.plan.name)}</a>`
    : '';
}

/** Which exercises a desk camera suffices for and which need the whole body, from the tables. */
export function cameraHint(): string {
  const names = (full: boolean) => EXERCISES.filter((ex) => fullBody(ex) === full)
    .map((ex) => EXERCISE_NAME[ex].toLowerCase()).join(', ');
  return `Horní polovina těla stačí na: ${names(false)}. Celé tělo potřebují: ${names(true)}.`;
}

/** What a phone leaves out until something runs, so that the start buttons need no scrolling. */
const BUSY = 'group-data-[idle=true]/stage:hidden lg:group-data-[idle=true]/stage:block';

function skeleton(mode: Mode, ex: Exercise | null): string {
  const title = mode === 'auto' ? 'Kamera' : mode === 'routine' ? 'Sestava' : 'Cvik';
  const guide = href('/navody', ex && EXERCISES.includes(ex) ? { ex } : {});
  // A run keeps its picture first, so its camera error lies over it; automatic mode says it under
  // the start buttons, where it moves nothing.
  const auto = mode === 'auto';
  const error = (cls: string) => `<div data-bind="error" class="${cls}"></div>`;
  return `
  <h1 class="sr-only">Trénink: ${esc(title)}</h1>
  <div id="stage" class="group/stage overflow-hidden rounded-lg border border-gray-200 bg-white
    dark:border-gray-700 dark:bg-gray-800" data-testid="stage" data-mode="${mode}"
    data-idle="${auto}">
    <div class="flex flex-wrap items-center gap-2 border-b border-gray-200 p-3
      dark:border-gray-700">
      <span class="text-sm font-semibold text-gray-900 dark:text-white" data-bind="title"
        data-testid="stage-title">${esc(title)}</span>
      <span class="contents group-data-[idle=true]/stage:hidden">
      <span data-bind="detected" data-testid="detected-exercise" data-exercise=""
        class="${badge('gray')}">Čekám na cvik</span>
      <span data-bind="presence" data-testid="presence" data-present="" hidden></span>
      <span data-bind="model" data-testid="model-status" data-state="idle" hidden
        class="${badge('gray')}"></span></span>
      <span class="ms-auto flex items-center gap-1">
        <button type="button" class="glove inline-flex items-center justify-center rounded-lg
          text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
          data-action="mute" data-testid="mute" aria-pressed="false" title="Zvuk zapnutý"
          aria-label="Ztlumit zvuk">${icon('sound', 'h-6 w-6')}</button>
        <button type="button" class="glove inline-flex items-center justify-center rounded-lg
          text-gray-500 hover:bg-gray-100 aria-pressed:text-primary-800 dark:text-gray-400
          dark:hover:bg-gray-700 dark:aria-pressed:text-primary-400" data-action="framing"
          data-bind="framing-toggle" data-testid="framing-toggle" aria-pressed="true"
          aria-label="Rámeček záběru" title="Rámeček záběru: kam se postavit a co kamera vidí"
          >${icon('target', 'h-6 w-6')}</button>
        <button type="button" class="glove inline-flex items-center justify-center rounded-lg
          text-gray-500 hover:bg-gray-100 aria-pressed:text-primary-800 dark:text-gray-400
          dark:hover:bg-gray-700 dark:aria-pressed:text-primary-400" data-action="live-3d"
          data-bind="live-3d-toggle" data-testid="live-3d-toggle" aria-pressed="false"
          aria-label="Živá 3D kostra" title="Živá 3D kostra: tvoje tělo ze všech stran"
          >${icon('cube', 'h-6 w-6')}</button>
        <button type="button" class="glove inline-flex items-center justify-center rounded-lg
          text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
          data-action="fullscreen" data-testid="fullscreen" aria-label="Celá obrazovka"
          title="Celá obrazovka (Esc zavře)">${icon('expand', 'h-6 w-6')}</button>
        <span data-bind="end-wrap">
          <button type="button" class="glove inline-flex items-center rounded-lg border
            border-red-300 px-3 text-sm font-semibold text-red-700 hover:bg-red-50
            dark:border-red-800 dark:text-red-400 dark:hover:bg-gray-700" data-action="end"
            data-testid="end" data-armed="false">Ukončit</button></span>
      </span>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-5">
      <div class="relative aspect-[4/3] w-full overflow-hidden bg-gray-950 lg:col-span-3
        landscape:max-h-[80vh]">
        <video class="absolute inset-0 h-full w-full -scale-x-100 object-cover" playsinline muted
          autoplay hidden data-testid="video"></video>
        <canvas class="absolute inset-0 h-full w-full" data-testid="overlay"
          aria-label="Kostra rozpoznané postavy" role="img"></canvas>
        <div data-bind="framing" data-testid="framing" class="pointer-events-none absolute
          inset-0" hidden></div>
        <div data-bind="placeholder" class="absolute inset-0 flex flex-col items-center
          justify-center gap-3 p-6 text-center text-gray-300">
          ${icon('camera', 'h-10 w-10 text-primary-400')}
          <p class="max-w-xs text-sm">${esc(cameraHint())} Obraz zůstává v tomto zařízení.</p>
          <a href="${guide}" class="glove inline-flex items-center justify-center rounded-lg
            px-3 text-sm font-semibold text-primary-400 underline hover:bg-gray-800"
            data-testid="stage-guide">Kam s kamerou: návod</a>
        </div>
        <p data-bind="scripts" data-testid="stage-scripts" hidden></p>
        <div data-bind="summary" data-testid="set-summary" role="status" tabindex="0" hidden
          aria-label="Souhrn série" class="absolute inset-x-0 bottom-0 max-h-full min-h-full
          scroll-mt-32 overflow-y-auto sm:min-h-0 border-t border-gray-200 bg-white px-4 py-1
          sm:py-2 dark:border-gray-700 dark:bg-gray-800"></div>
        ${auto ? '' : error('absolute inset-x-3 bottom-3')}
      </div>
      <div class="flex flex-col gap-4 p-4 group-data-[idle=true]/stage:order-first sm:p-6
        lg:col-span-2 lg:group-data-[idle=true]/stage:order-none" data-bind="panel">
        <div>
          <p data-bind="eyebrow" class="text-xs font-semibold tracking-widest text-primary-800
            uppercase dark:text-primary-400"></p>
          <h2 data-bind="exercise" data-testid="current-exercise" class="mt-1 text-2xl
            font-bold text-gray-900 sm:text-3xl dark:text-white"></h2>
          <p data-bind="set" class="text-sm text-gray-500 dark:text-gray-400"></p>
        </div>
        <div data-bind="rep-count" data-testid="rep-count" data-count="" class="${BUSY}">
          <span data-bind="big" data-testid="big" class="digits block text-7xl leading-none
            font-extrabold text-gray-900 sm:text-8xl dark:text-white"></span>
          <span data-bind="big-label" class="text-base text-gray-500 dark:text-gray-400"></span>
        </div>
        <div data-bind="counting-paused" data-testid="counting-paused" role="status" hidden
          class="flex items-center gap-2 rounded-lg p-3 text-base font-semibold
          dark:bg-gray-900"></div>
        <p data-bind="next" data-testid="next" class="${BUSY} text-base font-medium
          text-gray-700 dark:text-gray-300"></p>
        <div data-bind="alerts" class="flex flex-col gap-2" aria-live="assertive"></div>
        <div data-bind="technique" data-testid="technique" class="flex flex-wrap gap-2" hidden>
        </div>
        <div data-bind="controls" class="mt-auto flex flex-col gap-3"></div>
        ${auto ? error('empty:hidden') : ''}
        <div data-bind="extra"></div>
        <div data-bind="exercise-live" data-frame="exercise-live" data-testid="exercise-live"
          class="rounded-lg bg-white dark:bg-gray-800" hidden></div>
        <div data-bind="footwork" data-frame="footwork" data-testid="footwork-timeline"
          class="rounded-lg bg-white dark:bg-gray-800" hidden></div>
      </div>
    </div>
    <div data-bind="live-3d" data-frame="live-3d" data-testid="live-3d" class="border-t
      border-gray-200 bg-white p-3 sm:p-4 dark:border-gray-700 dark:bg-gray-800" hidden></div>
    <div data-bind="biomech" class="border-t border-gray-200 p-3 sm:p-4 dark:border-gray-700"></div>
  </div>`;
}
