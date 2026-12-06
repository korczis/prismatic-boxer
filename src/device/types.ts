import type { Cue } from '../workout/types';

/** Sound cues: the same pattern in the settings preview and the live timer. */
export interface CuePlayer {
  /** Must be called from a user gesture once; later cues play without one. */
  unlock(): Promise<void>;
  play(cue: Cue): void;
  /** Speaks a short Czech phrase (a form correction) when speech is available and not muted. */
  say(text: string): void;
  muted: boolean;
}
