import { DEFAULT_MASS_KG, MAX_MASS_KG, MIN_MASS_KG } from '../kernel/biomech';

/** The overlay's preferences, next to the journal in this browser. */
export const HUD_KEY = 'boxer.hud.v1';

/** The panels under the camera, one open at a time. */
export const PANELS = ['charts', 'metrics', 'help'] as const;
export type PanelId = (typeof PANELS)[number];

export interface HudPrefs {
  /** The sci-fi overlay over the camera; off leaves the plain skeleton. */
  hud: boolean;
  /** The open panel; 'none' when the person closed them all, null until they chose. */
  panel: PanelId | 'none' | null;
  /** The person's body mass, kg; null until they set it (the estimate is then used). */
  massKg: number | null;
}

export const isPanel = (v: unknown): v is PanelId => PANELS.includes(v as PanelId);
export const validMass = (kg: unknown): kg is number =>
  typeof kg === 'number' && Number.isFinite(kg) && kg >= MIN_MASS_KG && kg <= MAX_MASS_KG;

export function loadPrefs(): HudPrefs {
  let p: Partial<HudPrefs> | null = null;
  try {
    p = JSON.parse(localStorage.getItem(HUD_KEY) ?? 'null') as Partial<HudPrefs> | null;
  } catch {
    p = null;
  }
  return {
    hud: p?.hud !== false,
    panel: isPanel(p?.panel) || p?.panel === 'none' ? p.panel : null,
    massKg: validMass(p?.massKg) ? p.massKg : null,
  };
}

export function savePrefs(change: Partial<HudPrefs>): void {
  localStorage.setItem(HUD_KEY, JSON.stringify({ ...loadPrefs(), ...change }));
}

/** The mass the kernel uses: the person's, or the labelled default. */
export const massOf = (p: HudPrefs): number => p.massKg ?? DEFAULT_MASS_KG;
