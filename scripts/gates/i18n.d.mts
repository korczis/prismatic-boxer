import type { Finding } from './types';

export const ALLOWLIST: string;
export function pageSources(root: string): string[];
export function checkCatalogue(root: string): Finding[];
export function checkPageKeys(root: string): Finding[];
export function checkBuilt(root: string, dist?: string): Finding[];
export function czechLines(text: string): number[];
export function czechHtmlLines(text: string): number[];
export const PAIRS: string;
export function pairLines(text: string, json?: boolean): number[];
export function czechCounts(root: string): Record<string, number>;
export function readAllowlist(root: string): Record<string, number>;
export function checkLiterals(root: string, counts?: Record<string, number>,
  allowed?: Record<string, number>): Finding[];
export function allowlistText(files: Record<string, number>): string;
export function shrink(root: string): { files: number; lines: number };
export function check(root: string): Finding[];
export function selfTest(): number;
export function main(argv: string[]): number;
