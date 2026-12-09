// Types of scripts/release/lib.mjs, for the tests that import it (tests/unit/release.test.ts).
export type Run = ((args: string[]) => string | null) & { stderr?: string };
export type Bump = 'none' | 'patch' | 'minor' | 'major';
export interface Version { major: number; minor: number; patch: number; pre: string | null }
export interface Commit { sha?: string; subject: string; body?: string; files?: string[] }
export const ROOT: string;
export const SEMVER: RegExp;
export const TAG: RegExp;
export const HEADER: RegExp;
export const BUMPS: Bump[];
export function rank(bump: Bump): number;
export function parse(text: string): Version | null;
export function format(v: Version): string;
export function compare(a: string | Version, b: string | Version): -1 | 0 | 1;
export function raise(from: string | Version, bump: Bump): string;
export function bumpBetween(from: string, to: string): Bump | null;
export interface Change { type: string | null; scope: string | null; description: string;
  breaking: boolean; release: boolean }
export function classify(c: Commit): Change;
export function changes(c: Commit): Change[];
export const SHIPS: Record<string, Bump>;
export function bumpOf(c: Commit): Bump;
export function releasable(commits: Commit[]): Commit[];
export function required(commits: Commit[]): Bump;
export function runner(cmd: string, root?: string): Run;
export function git(root?: string): Run;
export function commitsIn(range: string, run?: Run): Required<Commit>[];
export function failed(message: string, run: Run): Error;
export function standing(commits: Required<Commit>[], run: Run): Required<Commit>[];
export function remoteTags(run?: Run): Map<string, string>;
export function tags(run?: Run): string[];
export function merged(run?: Run): string[];
export function releaseTags(all: string[]): string[];
export function lastTag(all: string[]): string | null;
export interface Derived { version: string; last: string | null; range: string; bump: Bump;
  commits: number }
export function derive(run?: Run): Derived;
