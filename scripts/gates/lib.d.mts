import type { Finding, Run } from './types';
export const ROOT: string;
export function shell(cwd?: string): Run;
export function walk(root: string, dir: string, keep: (rel: string) => boolean): string[];
export function read(root: string, rel: string): string;
export function rel(root: string, abs: string): string;
export function report(name: string, findings: Finding[], ok: string): number;
