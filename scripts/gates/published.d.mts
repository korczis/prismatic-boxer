import type { Run } from './types';
export const SITE: string;
export const REPO: string;
export const JOB: string;
export function judge(run: Run, head?: string): { code: number; line: string };
export function main(argv: string[], run?: Run): number;
