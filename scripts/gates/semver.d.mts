import type { Finding } from './types';
export interface Fault extends Finding { fault: string; notice?: boolean }
export interface Repo { commits: { subject: string; body?: string | ((shas: string[]) => string); tag?: string | string[] }[];
  version: string; changelog?: string }
export const HEADING: RegExp;
export const CASES: { name: string; faults: string[]; repo: Repo }[];
export function topSection(text: string): { line: string; version: string | null } | null;
export function check(root: string, run?: (args: string[]) => string | null,
  release?: boolean): Fault[];
export function fixture(repo: Repo): string;
export function fixtureGit(root: string): (...args: string[]) => string;
export function selfTest(cases?: { name: string; faults: string[]; repo: Repo }[]): string[];
export function main(argv: string[]): number;
