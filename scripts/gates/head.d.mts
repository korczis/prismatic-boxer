import type { Finding } from './types';

export const STATIC: Array<[string, RegExp]>;
export const RENDERED: Array<[string, RegExp]>;
export function checkHead(html: string, rules: Array<[string, RegExp]>, path?: string): Finding[];
export function pngSize(buf: Buffer): { width: number; height: number } | null;
export function checkFiles(root: string): Finding[];
export function locs(xml: string): string[];
export function checkSharePage(root: string, path: string, site: string): Finding[];
export function checkShare(root: string): Finding[];
export function check(root: string): Finding[];
export type FixturePage = [path: string, html: string, svg: string];
export function fixturePage(path: string): FixturePage;
export function fixtureSite(pages: FixturePage[], site?: string): string;
export interface SelfTestPages {
  site: string;
  from: string | null;
  pages: string[] | FixturePage[];
}
export function selfTestPages(root?: string): SelfTestPages;
export const BREAKAGES: Array<[string, (root: string, cs: string, en: string) => void]>;
export function selfTest(t?: SelfTestPages, log?: (s: string) => void): string[];
export function main(argv: string[]): number;
