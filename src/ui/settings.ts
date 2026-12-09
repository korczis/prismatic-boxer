import Alpine from 'alpinejs';
import { ambientSettings, bindAmbientSettings } from '../ambient/settings';
import { CUE_PATTERNS, localCzechVoice } from '../device/audio';
import { boxerKeys, deleteAll, traffic } from '../privacy/local';
import { loadPrefs, savePrefs, validMass } from '../biomech/prefs';
import { DEFAULT_MASS_KG, MAX_MASS_KG, MIN_MASS_KG } from '../kernel/biomech';
import { EXERCISES, type Exercise } from '../vision/types';
import type { Cue, ExerciseSettings } from '../workout/types';
import { cues, currentRoutine, journal, setSoundPrefs, soundPrefs } from './adapters';
import { GOAL_DAYS } from '../store/journal';
import { BTN, CARD, esc, icon, INPUT, LABEL, onAction, pageHeader } from './dom';
import { explainer } from './explain';
import { settingsExplanation } from './settings-explain';
import { plural } from './format';
import { CUE_TEXT, EXERCISE_NAME } from './labels';
import { toast, type theme as themeStore } from './stores';
import { localized } from '../i18n/t';
import { DEFAULT_THEME, SYSTEM, SYSTEM_LABEL, THEMES } from '../theme/themes';

const CUES = Object.keys(CUE_PATTERNS) as Cue[];

/** The exercises of timed sets and the prefix of their form fields. */
const TIMED = [['lunges', 'lu'], ['jumpingJacks', 'jj'], ['plank', 'pl']] as const;

/** Reads the form back into settings; returns the first problem in Czech, if any. */
export function readSettings(form: HTMLFormElement): { settings?: ExerciseSettings;
  order?: Exercise[]; confirmBetween?: boolean; goal?: number;
  massKg?: number | null; error?: string } {
  const f = new FormData(form);
  const n = (k: string, min: number, max: number, label: string): number | string => {
    const v = Number(f.get(k));
    return Number.isInteger(v) && v >= min && v <= max ? v
      : `${label}: zadej celé číslo od ${min} do ${max}.`;
  };
  const fields = {
    acSets: n('acSets', 1, 10, 'Točení rukama, série'),
    acFwd: n('acFwd', 5, 600, 'Točení rukama, dopředu'),
    acBwd: n('acBwd', 5, 600, 'Točení rukama, dozadu'),
    acRest: n('acRest', 0, 600, 'Točení rukama, pauza'),
    puRest: n('puRest', 0, 600, 'Kliky, pauza'),
    sqRest: n('sqRest', 0, 600, 'Dřepy, pauza'),
    sbRounds: n('sbRounds', 1, 12, 'Shadowboxing, kola'),
    sbRound: n('sbRound', 5, 600, 'Shadowboxing, délka kola'),
    sbRest: n('sbRest', 0, 600, 'Shadowboxing, pauza'),
    goal: n('goal', GOAL_DAYS.min, GOAL_DAYS.max, 'Týdenní cíl'),
  };
  const timed = TIMED.map(([ex, p]) => ({
    ex,
    sets: n(`${p}Sets`, 1, 10, `${EXERCISE_NAME[ex]}, série`),
    workS: n(`${p}Work`, 5, 600, `${EXERCISE_NAME[ex]}, délka série`),
    restS: n(`${p}Rest`, 0, 600, `${EXERCISE_NAME[ex]}, pauza`),
  }));
  for (const t of timed) {
    for (const v of [t.sets, t.workS, t.restS]) if (typeof v === 'string') return { error: v };
  }
  for (const v of Object.values(fields)) if (typeof v === 'string') return { error: v };
  const timedSettings = Object.fromEntries(timed.map((t) => [t.ex,
    { sets: t.sets, workS: t.workS, restS: t.restS }])) as Pick<ExerciseSettings,
    (typeof TIMED)[number][0]>;
  const repSets = (name: string) => String(f.get(name) ?? '').split(/[,;\s+]+/)
    .filter(Boolean).map(Number);
  const badSets = (x: number[]) => !x.length || x.length > 10
    || x.some((r) => !Number.isInteger(r) || r < 1 || r > 200);
  const sets = repSets('puSets');
  if (badSets(sets)) {
    return { error: 'Kliky, série: napiš počty kliků oddělené čárkou, třeba 12, 8.' };
  }
  const sqSets = repSets('sqSets');
  if (badSets(sqSets)) {
    return { error: 'Dřepy, série: napiš počty dřepů oddělené čárkou, třeba 15, 12.' };
  }
  const order = EXERCISES.map((_, i) => f.get(`order${i}`))
    .filter((x): x is Exercise => EXERCISES.includes(x as Exercise));
  if (new Set(order).size !== order.length || order.length === 0) {
    return { error: 'Pořadí sestavy: každý cvik nejvýš jednou.' };
  }
  const mass = String(f.get('bodyMass') ?? '').trim().replace(',', '.');
  const massKg = mass === '' ? null : Number(mass);
  if (massKg !== null && !validMass(massKg)) {
    return { error: `Hmotnost: zadej ${MIN_MASS_KG} až ${MAX_MASS_KG} kg, nebo nech prázdné.` };
  }
  const v = fields as Record<keyof typeof fields, number>;
  return {
    settings: {
      armCircles: { sets: v.acSets, forwardS: v.acFwd, backwardS: v.acBwd, restS: v.acRest },
      pushups: { sets, restS: v.puRest },
      squats: { sets: sqSets, restS: v.sqRest },
      shadowbox: { rounds: v.sbRounds, roundS: v.sbRound, restS: v.sbRest },
      ...timedSettings,
    },
    order,
    confirmBetween: f.get('confirmBetween') === 'on',
    goal: v.goal,
    massKg,
  };
}

/** The settings page; deleting everything draws it again, so no deleted value stays in the form. */
export function renderSettings(root: HTMLElement): () => void {
  let leave = () => {};
  const draw = () => {
    leave();
    leave = renderForm(root, draw);
  };
  draw();
  return () => leave();
}

function renderForm(root: HTMLElement, redraw: () => void): () => void {
  const s = journal.settings;
  const routine = currentRoutine();
  const sound = soundPrefs();
  const goal = journal.goal.daysPerWeek;
  const theme = Alpine.store('theme') as typeof themeStore;

  const num = (name: string, label: string, value: number, unit = '') => `
    <div><label for="f-${name}" class="${LABEL}">${esc(label)}</label>
      <div class="flex items-center gap-2"><input id="f-${name}" name="${name}" type="number"
        inputmode="numeric" value="${value}" class="${INPUT} glove" data-testid="f-${name}" />
        ${unit ? `<span class="text-sm text-gray-500 dark:text-gray-400">${unit}</span>` : ''}
      </div></div>`;
  const select = (i: number) => `
    <div><label for="f-order${i}" class="${LABEL}">${i + 1}. cvik</label>
      <select id="f-order${i}" name="order${i}" class="${INPUT} glove"
        data-testid="f-order${i}">
        ${i > 0 ? '<option value="">— nic —</option>' : ''}
        ${EXERCISES.map((ex) => `<option value="${ex}" ${routine.order[i] === ex
          ? 'selected' : ''}>${esc(EXERCISE_NAME[ex])}</option>`).join('')}
      </select></div>`;

  root.innerHTML = `
    ${pageHeader('Nastavení', [['Nastavení', '']])}
    ${explainer(settingsExplanation(CUES.length))}
    <form class="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="settings-form" novalidate>
      <section class="${CARD}">
        <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Cviky</h2>
        <h3 class="mb-2 font-semibold text-gray-900 dark:text-white">Točení rukama</h3>
        <div class="grid grid-cols-2 gap-4">
          ${num('acSets', 'Série', s.armCircles.sets)}
          ${num('acRest', 'Pauza mezi sériemi', s.armCircles.restS, 's')}
          ${num('acFwd', 'Dopředu', s.armCircles.forwardS, 's')}
          ${num('acBwd', 'Dozadu', s.armCircles.backwardS, 's')}
        </div>
        <h3 class="mt-6 mb-2 font-semibold text-gray-900 dark:text-white">Kliky</h3>
        <div class="grid grid-cols-2 gap-4">
          <div><label for="f-puSets" class="${LABEL}">Série (počty kliků)</label>
            <input id="f-puSets" name="puSets" type="text" inputmode="numeric"
              value="${esc(s.pushups.sets.join(', '))}" class="${INPUT} glove"
              data-testid="f-puSets" /></div>
          ${num('puRest', 'Pauza mezi sériemi', s.pushups.restS, 's')}
        </div>
        <h3 class="mt-6 mb-2 font-semibold text-gray-900 dark:text-white">Dřepy</h3>
        <div class="grid grid-cols-2 gap-4">
          <div><label for="f-sqSets" class="${LABEL}">Série (počty dřepů)</label>
            <input id="f-sqSets" name="sqSets" type="text" inputmode="numeric"
              value="${esc(s.squats.sets.join(', '))}" class="${INPUT} glove"
              data-testid="f-sqSets" /></div>
          ${num('sqRest', 'Pauza mezi sériemi', s.squats.restS, 's')}
        </div>
        <h3 class="mt-6 mb-2 font-semibold text-gray-900 dark:text-white">Shadowboxing</h3>
        <div class="grid grid-cols-2 gap-4">
          ${num('sbRounds', 'Kola', s.shadowbox.rounds)}
          ${num('sbRound', 'Délka kola', s.shadowbox.roundS, 's')}
          ${num('sbRest', 'Pauza mezi koly', s.shadowbox.restS, 's')}
        </div>
        ${TIMED.map(([ex, p]) => `
        <h3 class="mt-6 mb-2 font-semibold text-gray-900 dark:text-white"
          >${esc(EXERCISE_NAME[ex])}</h3>
        <div class="grid grid-cols-2 gap-4">
          ${num(`${p}Sets`, 'Série', s[ex].sets)}
          ${num(`${p}Work`, ex === 'plank' ? 'Výdrž' : 'Délka série', s[ex].workS, 's')}
          ${num(`${p}Rest`, 'Pauza mezi sériemi', s[ex].restS, 's')}
        </div>`).join('')}
      </section>
      <div class="flex flex-col gap-4">
        <section class="${CARD}">
          <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Sestava</h2>
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">${EXERCISES.map((_, i) => select(i)).join('')}
          </div>
          <label class="mt-4 flex min-h-12 items-center gap-3">
            <input type="checkbox" name="confirmBetween" ${routine.confirmBetween
              ? 'checked' : ''} class="h-6 w-6 rounded border-gray-300 bg-gray-100
              text-primary-600 focus:ring-2 focus:ring-primary-500 dark:border-gray-600
              dark:bg-gray-700" data-testid="f-confirmBetween" />
            <span class="text-sm text-gray-900 dark:text-white">Mezi cviky počkat na potvrzení
              (nasazení rukavic). Čekání se nepočítá do práce.</span></label>
        </section>
        <section class="${CARD}">
          <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Týdenní cíl</h2>
          ${num('goal', 'Tréninkových dnů v týdnu', goal)}
        </section>
        <section class="${CARD}">
          <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Tělo</h2>
          <label for="f-bodyMass" class="${LABEL}">Hmotnost (kg)</label>
          <input id="f-bodyMass" name="bodyMass" type="text" inputmode="decimal"
            value="${loadPrefs().massKg ?? ''}" placeholder="${DEFAULT_MASS_KG}"
            aria-describedby="f-bodyMass-help" class="${INPUT} glove" data-testid="f-bodyMass" />
          <p id="f-bodyMass-help" class="mt-2 text-sm text-gray-500 dark:text-gray-400">Podle ní se
            odhaduje síla, práce a energie. Prázdné pole počítá s ${DEFAULT_MASS_KG} kg. Zůstává
            v tomto prohlížeči.</p>
        </section>
        <section class="${CARD}">
          <h2 class="mb-2 text-xl font-bold text-gray-900 dark:text-white">Zvuk</h2>
          <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">Stejné signály jako při
            tréninku. Poslechni si je předem.</p>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            ${CUES.map((c) => `<button type="button" class="${BTN.secondary}"
              data-action="preview" data-cue="${c}" data-testid="preview-${c}">
              ${icon('sound', 'mr-2 h-5 w-5')}${esc(CUE_TEXT[c])}</button>`).join('')}
          </div>
          <label class="mt-4 flex min-h-12 items-center gap-3"><input type="checkbox" name="muted"
            ${sound.muted ? 'checked' : ''} class="h-6 w-6 rounded" data-testid="f-muted" />
            <span class="text-sm text-gray-900 dark:text-white">Ztlumit zvuk</span></label>
          <label class="mt-2 flex min-h-12 items-center gap-3"><input type="checkbox" name="speech"
            ${sound.speech ? 'checked' : ''} class="h-6 w-6 rounded" data-testid="f-speech" />
            <span class="text-sm text-gray-900 dark:text-white">Opravy techniky říkat
              nahlas</span></label>
        </section>
        <section class="${CARD}">
          <h2 class="mb-4 text-xl font-bold text-gray-900 dark:text-white">Vzhled</h2>
          <label for="f-theme" class="${LABEL}">Motiv</label>
          <select id="f-theme" class="${INPUT} glove" data-testid="f-theme">
            ${[...THEMES.map((t) => [t.id, localized(t.label)]), [SYSTEM, localized(SYSTEM_LABEL)]]
              .map(([v, l]) => `<option value="${v}" ${theme.choice === v ? 'selected' : ''}
              >${esc(l)}</option>`).join('')}
          </select>
        </section>
        ${ambientSettings()}
        <section class="${CARD}" data-testid="privacy-card">
          <h2 class="mb-2 text-xl font-bold text-gray-900 dark:text-white">Soukromí</h2>
          <p class="text-sm text-gray-900 dark:text-white" data-bind="sent"></p>
          <p class="mt-2 text-sm text-gray-500 dark:text-gray-400" data-bind="voice"></p>
          <p class="mt-2 text-sm text-gray-500 dark:text-gray-400" data-bind="kept"></p>
          <div class="mt-4 flex flex-wrap gap-2" data-bind="delete"></div>
        </section>
      </div>
      <div class="xl:col-span-2">
        <div data-bind="error"></div>
        <button type="submit" class="${BTN.primary} w-full sm:w-auto"
          data-testid="save-settings">${icon('check', 'mr-2 h-5 w-5')}Uložit nastavení</button>
      </div>
    </form>`;

  const form = root.querySelector<HTMLFormElement>('form')!;
  const onSubmit = (ev: Event) => {
    ev.preventDefault();
    const r = readSettings(form);
    const err = form.querySelector<HTMLElement>('[data-bind="error"]')!;
    if (r.error) {
      err.innerHTML = `<p role="alert" class="mb-3 rounded-lg bg-red-50 p-3 text-sm
        text-red-800 dark:bg-gray-900 dark:text-red-400" data-testid="settings-error">${esc(
        r.error)}</p>`;
      return;
    }
    err.innerHTML = '';
    journal.setSettings(r.settings!);
    journal.saveRoutine({ ...routine, order: r.order!, settings: r.settings!,
      confirmBetween: r.confirmBetween! });
    journal.setGoal({ daysPerWeek: r.goal! });
    savePrefs({ massKg: r.massKg! });
    const f = new FormData(form);
    setSoundPrefs({ muted: f.get('muted') === 'on', speech: f.get('speech') === 'on' });
    toast('Nastavení uloženo.');
  };
  form.addEventListener('submit', onSubmit);
  const themeSel = form.querySelector<HTMLSelectElement>('#f-theme')!;
  const onTheme = () => theme.set(themeSel.value);
  themeSel.addEventListener('change', onTheme);

  const card = root.querySelector<HTMLElement>('[data-testid="privacy-card"]')!;
  const bind = (k: string) => card.querySelector<HTMLElement>(`[data-bind="${k}"]`)!;
  const showPrivacy = (confirming = false) => {
    const t = traffic(performance.getEntriesByType('resource'), location.origin);
    const files = plural(t.requests, 'načtený soubor', 'načtené soubory', 'načtených souborů');
    bind('sent').innerHTML = `<span data-testid="privacy-sent" data-off-device="${t.offDevice}"
      data-requests="${t.requests}">${t.offDevice === 0
        ? `Od otevření stránky prohlížeč eviduje ${files}, <strong>všechno z tohoto
          webu</strong>, žádný požadavek jinam.`
        : `<strong>${plural(t.offDevice, 'požadavek mířil', 'požadavky mířily',
          'požadavků mířilo')}</strong> jinam než na tento web (z ${files}).`}</span>`;
    const keys = boxerKeys(localStorage);
    bind('kept').innerHTML = `<span data-testid="privacy-kept" data-count="${keys.length}">V tomto
      prohlížeči BoxER drží ${plural(keys.length, 'záznam', 'záznamy', 'záznamů')}:
      deník, nastavení a rozpracovaný trénink. BoxER nic z toho neposílá. Smazání odstraní
      všechny, i zvolený motiv; zůstane jen prázdná pomocná položka úvodní stránky.</span>`;
    bind('delete').innerHTML = confirming
      ? `<button type="button" class="${BTN.danger}" data-action="delete-all"
          data-testid="delete-all-confirm">${icon('trash', 'mr-2 h-5 w-5')}Opravdu smazat
          všechno</button>
        <button type="button" class="${BTN.secondary}" data-action="delete-all-cancel"
          data-testid="delete-all-cancel">Ponechat</button>`
      : `<button type="button" class="${BTN.secondary}" data-action="delete-all-ask"
          data-testid="delete-all">${icon('trash', 'mr-2 h-5 w-5')}Smazat všechna data</button>`;
  };
  showPrivacy();
  // The list of voices may arrive after the page.
  const speech = globalThis.speechSynthesis ?? null;
  const showVoice = () => {
    const local = localCzechVoice(speech) !== null;
    bind('voice').innerHTML = `<span data-testid="privacy-voice" data-local="${local}">${local
      ? 'Opravy nahlas říká český hlas uložený v tomto zařízení.'
      : `Tento prohlížeč nenabízí český hlas uložený v zařízení, proto BoxER opravy jen ukazuje.
        Online hlasu by musel jejich text poslat.`}</span>`;
  };
  showVoice();
  speech?.addEventListener?.('voiceschanged', showVoice);

  const unbind = onAction(root, {
    'delete-all-ask': () => showPrivacy(true),
    'delete-all-cancel': () => showPrivacy(),
    'delete-all': () => {
      const gone = deleteAll(localStorage);
      // The remembered theme is gone too: the page shows the default again, without storing it.
      theme.set(DEFAULT_THEME, false);
      cues().muted = soundPrefs().muted;
      redraw();
      root.querySelector<HTMLElement>('[data-testid="delete-all"]')!.focus();
      toast(`Smazáno: ${plural(gone.length, 'záznam', 'záznamy', 'záznamů')}.`);
    },
    preview: async (el) => {
      const c = cues();
      await c.unlock().catch(() => undefined);
      const muted = c.muted;
      c.muted = false;
      c.play(el.dataset.cue as Cue);
      c.muted = muted;
      el.dataset.played = String(Number(el.dataset.played ?? '0') + 1);
    },
  });
  const offAmbient = bindAmbientSettings(root);
  return () => {
    offAmbient();
    unbind();
    speech?.removeEventListener?.('voiceschanged', showVoice);
    form.removeEventListener('submit', onSubmit);
    themeSel.removeEventListener('change', onTheme);
  };
}
