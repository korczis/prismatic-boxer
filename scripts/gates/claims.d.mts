import type { Finding } from './types';
export const REACH: number;
export function units(path: string, text: string): Array<{ text: string; line: number }>;
export function claimOf(text: string, built?: boolean): string | null;
export function scan(path: string, text: string): Finding[];
export function files(root: string): string[];
export function check(root: string): Finding[];
export function main(argv: string[]): number;
