import type { Finding } from './types';

export const SPECS: string;
export function builtPages(root: string): string[];
export function regionsOf(html: string): {
  sections: Array<{ id: string; testid?: string }>;
  testids: string[];
};
export function literals(src: string): { strings: string[]; templates: string[][] };
export function namer(sources: string[]): {
  testid(t: string): boolean;
  section(s: { id: string; testid?: string }): boolean;
};
export function specSources(root: string): string[];
export function check(root: string, sources?: string[]): Finding[];
export function fixture(specs: Record<string, string>): string;
export const BREAKAGES: Array<[name: string, spec: string, finding: string]>;
export function selfTest(log?: (s: string) => void): string[];
export function main(argv: string[]): number;
