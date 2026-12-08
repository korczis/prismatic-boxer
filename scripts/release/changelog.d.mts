import type { Commit, Run } from './lib.mjs';
export const SECTIONS: [string, string][];
export const BREAKING: string;
export function section(version: string, date: string, range: string, commits: Commit[]): string;
export function generate(version: string, date: string, range: string, run?: Run): string;
export function main(argv: string[], run?: Run, write?: (s: string) => void): number;
