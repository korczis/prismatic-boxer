import type { Bump, Run } from './lib.mjs';
export interface Plan {
  action: 'publish' | 'due' | 'none';
  version: string;
  next: string;
  declared: string;
  last: string | null;
  range: string;
  bump: Bump;
  commits: number;
}
export interface Opts { root?: string; run?: Run; gh?: Run; tar?: Run; date?: string;
  say?: (s: string) => void; pause?: (ms: number) => void }
export const REPO: string;
export function asset(tag: string): string;
export function plan(root?: string, run?: Run): Plan;
export function notes(version: string, changelog: string): string | null;
export function prepend(changelog: string, text: string): string;
export function dropTop(changelog: string, version: string): string;
export function unmention(text: string): string;
export function settle(changelog: string, last: string, run: Run): string;
export function recordYaml(r: { version: string; tag: string; commit: string;
  publishedAt: string; url: string; file: string; sha256: string; size: number }): string;
export function record(tag: string, opts?: Opts): string | null;
export function prepare(opts?: Opts): Plan & { wrote: string[]; unrecorded?: string | null };
export function ci(opts: Opts & { sha: string; site: string }): Plan;
export function main(argv: string[], opts?: Opts): number;
