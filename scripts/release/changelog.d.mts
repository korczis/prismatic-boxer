import type { Commit, Run } from './lib.mjs';
export const SECTIONS: [string, string][];
export const BREAKING: string;
export function section(version: string, date: string, range: string, commits: Commit[]): string;
export function generate(version: string, date: string, range: string, run?: Run): string;
export function main(argv: string[], run?: Run, write?: (s: string) => void,
  root?: string): number;
export interface Released { tag: string; text: string }
export function releases(run?: Run): Released[];
export function compose(sections: Released[]): string;
export function derived(run?: Run): string;
export function pending(run?: Run): string;
export function tagged(version: string, ref?: string, run?: Run): string[];
export function judge(text: string | null, run?: Run): { wrong: string | null; trails: string[] };
