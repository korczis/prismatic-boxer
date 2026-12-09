import type { Finding, Run } from './types';
export const LIST: string;
export function names(text: string): string[];
export function range(run: Run): string | null;
export function patches(list: string[], span: string, run: Run): Finding[];
export function check(root: string, list: string[], run?: Run, span?: string | null): Finding[];
export function main(argv: string[], env?: Record<string, string | undefined>): number;
