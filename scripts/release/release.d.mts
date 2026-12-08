import type { Derived, Run } from './lib.mjs';
export interface Plan extends Derived {
  action: 'publish' | 'none';
}
export interface Opts { root?: string; run?: Run; gh?: Run; tar?: Run;
  say?: (s: string) => void; pause?: (ms: number) => void }
export const REPO: string;
export function asset(tag: string): string;
export function plan(root?: string, run?: Run): Plan;
export function notes(version: string, changelog: string): string | null;
export function unmention(text: string): string;
export function recordYaml(r: { version: string; tag: string; commit: string;
  publishedAt: string; url: string; file: string; sha256: string; size: number }): string;
export function record(tag: string, opts?: Opts): string | null;
export function sync(opts?: Opts): { wrote: string[]; unrecorded: string[] };
export function ci(opts: Opts & { sha: string; site: string }): Plan;
export function main(argv: string[], opts?: Opts): number;
