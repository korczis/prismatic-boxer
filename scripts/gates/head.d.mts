import type { Finding } from './types';

export const STATIC: Array<[string, RegExp]>;
export const RENDERED: Array<[string, RegExp]>;
export function checkHead(html: string, rules: Array<[string, RegExp]>, path?: string): Finding[];
export function pngSize(buf: Buffer): { width: number; height: number } | null;
export function checkFiles(root: string): Finding[];
export function check(root: string): Finding[];
export function main(argv: string[]): number;
