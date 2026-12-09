import { voiceTag } from '../i18n/locale';
import type { Cue } from '../workout/types';
import type { CuePlayer } from './types';

/** One tone: frequency from `from` to `to` Hz, starting `at` s into the cue, lasting `dur` s. */
export interface Tone {
  at: number;
  dur: number;
  from: number;
  to: number;
}

/**
 * The sound of every cue, told apart by ear with gloves on and the phone across the room. The
 * settings preview and the live timer both play from this table, so what is previewed is what
 * the training sounds like.
 */
export const CUE_PATTERNS: Record<Cue, Tone[]> = {
  start: [{ at: 0, dur: 0.6, from: 1320, to: 1320 }],
  turn: [
    { at: 0, dur: 0.12, from: 880, to: 880 },
    { at: 0.2, dur: 0.12, from: 880, to: 880 },
  ],
  rest: [{ at: 0, dur: 0.7, from: 660, to: 330 }],
  ready: [
    { at: 0, dur: 0.15, from: 660, to: 660 },
    { at: 0.22, dur: 0.15, from: 990, to: 990 },
  ],
  countdown: [{ at: 0, dur: 0.06, from: 1000, to: 1000 }],
  // AR pads: short, so the next pad's call is not covered.
  padHit: [{ at: 0, dur: 0.1, from: 1400, to: 1900 }],
  padMiss: [{ at: 0, dur: 0.18, from: 240, to: 180 }],
  done: [
    { at: 0, dur: 0.18, from: 660, to: 660 },
    { at: 0.24, dur: 0.18, from: 880, to: 880 },
    { at: 0.48, dur: 0.4, from: 1320, to: 1320 },
  ],
};

/** The same cue played again within this window (ms) is the same cue: it does not stack. */
export const CUE_DEBOUNCE = 250;
/** At most one spoken correction per this many ms. */
export const SPEECH_GAP = 2500;

/**
 * A Czech voice the browser says runs on this device. An online voice would be sent the text it
 * speaks, so without a local one the corrections stay on the screen.
 */
export function localCzechVoice(speech: SpeechSynthesis | null): SpeechSynthesisVoice | null {
  // Android writes cs_CZ.
  return speech?.getVoices().find((v) => v.localService && /^cs([-_]|$)/i.test(v.lang)) ?? null;
}

export interface CuePlayerOptions {
  /** Creates the AudioContext on first use; defaults to window.AudioContext. */
  context?: () => AudioContext;
  speech?: SpeechSynthesis | null;
  now?: () => number;
}

export function createCuePlayer(opts: CuePlayerOptions = {}): CuePlayer {
  const now = opts.now ?? (() => performance.now());
  const speech = opts.speech === undefined ? (globalThis.speechSynthesis ?? null) : opts.speech;
  const make = opts.context ?? (() => new AudioContext());
  let ctx: AudioContext | null = null;
  const lastPlayed = new Map<Cue, number>();
  let lastSpoken = -Infinity;
  // The first call only starts loading the list in some browsers: ask long before a correction.
  localCzechVoice(speech);

  const context = (): AudioContext | null => {
    try {
      ctx ??= make();
    } catch {
      return null;
    }
    return ctx;
  };

  const player: CuePlayer = {
    muted: false,
    async unlock() {
      const c = context();
      if (c && c.state !== 'running') await c.resume();
    },
    play(cue) {
      if (player.muted) return;
      const t = now();
      if (t - (lastPlayed.get(cue) ?? -Infinity) < CUE_DEBOUNCE) return;
      lastPlayed.set(cue, t);
      const c = context();
      if (!c) return;
      const start = c.currentTime + 0.02;
      for (const tone of CUE_PATTERNS[cue]) {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'square';
        const t0 = start + tone.at;
        const t1 = t0 + tone.dur;
        osc.frequency.setValueAtTime(tone.from, t0);
        osc.frequency.linearRampToValueAtTime(tone.to, t1);
        // A short attack and release: no clicks, still sharp enough to hear across a gym.
        gain.gain.setValueAtTime(0, t0);
        gain.gain.linearRampToValueAtTime(0.25, t0 + 0.01);
        gain.gain.setValueAtTime(0.25, t1 - 0.02);
        gain.gain.linearRampToValueAtTime(0, t1);
        osc.connect(gain).connect(c.destination);
        osc.start(t0);
        osc.stop(t1 + 0.01);
      }
    },
    say(text) {
      if (player.muted || !speech) return;
      const t = now();
      if (t - lastSpoken < SPEECH_GAP) return;
      const voice = localCzechVoice(speech);
      if (!voice) return;
      lastSpoken = t;
      speech.cancel();
      const u = new SpeechSynthesisUtterance(text);
      // The language the cues are spoken in (src/i18n/locale.ts): Czech until they are extracted.
      u.lang = voiceTag();
      u.voice = voice;
      u.rate = 1.1;
      speech.speak(u);
    },
  };
  return player;
}
