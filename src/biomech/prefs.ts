import { DEFAULT_MASS_KG, MAX_MASS_KG, MIN_MASS_KG } from '../kernel/biomech';

/** The overlay's preferences, next to the journal in this browser. */
export const HUD_KEY = 'boxer.hud.v1';

export interface HudPrefs {
  /** The sci-fi overlay over the camera. */
  hud: boolean;
  /** The live charts under the camera. */
  charts: boolean;
  /** The developer panel: every metric, detection and kernel timings. */
  dev: boolean;
  /** The person's body mass, kg; null until they set it (the estimate is then used). */
  massKg: number | null;
}

export const DEFAULT_PREFS: HudPrefs = { hud: true, charts: true, dev: false, massKg: null };

export function loadPrefs(): HudPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(HUD_KEY) ?? '{}') as Partial<HudPrefs>;
    return {
      hud: p.hud !== false,
      charts: p.charts !== false,
      dev: p.dev === true,
      massKg: validMass(p.massKg) ? p.massKg : null,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(change: Partial<HudPrefs>): HudPrefs {
  const p = { ...loadPrefs(), ...change };
  localStorage.setItem(HUD_KEY, JSON.stringify(p));
  return p;
}

export const validMass = (kg: unknown): kg is number =>
  typeof kg === 'number' && Number.isFinite(kg) && kg >= MIN_MASS_KG && kg <= MAX_MASS_KG;

/** The mass the kernel uses: the person's, or the labelled default. */
export const massOf = (p: HudPrefs): number => p.massKg ?? DEFAULT_MASS_KG;
