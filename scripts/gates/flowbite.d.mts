import type { Finding, Run } from './types';
export const VERIFIER: string;
export function check(root: string): Finding[];
export function full(root: string, verifier?: string, run?: Run): Finding[] | null;
export function main(argv: string[]): number;
