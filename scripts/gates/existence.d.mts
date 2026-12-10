import type { Column, Matrix } from '../existence.mjs';
import type { Finding, Run } from './types';
type Gaps = Record<string, Column[]>;
export function baseBaseline(run: Run, env?: Record<string, string | undefined>): Gaps | null;
export function judge(m: Matrix, baseline: Gaps, before: Gaps | null): Finding[];
export function shrunk(m: Pick<Matrix, 'built' | 'rows'>, baseline: Gaps): Gaps;
export function writeBaseline(root: string, gaps: Gaps): void;
export function declarations(m: Matrix): string[];
export function check(root: string, run?: Run, env?: Record<string, string | undefined>): {
  m: Matrix; findings: Finding[];
};
export function fixture(change?: Record<string, string | null>): string;
export const BREAKAGES: Array<[string, Record<string, string | null>, string]>;
export function selfTest(log?: (s: string) => void): string[];
export function main(argv: string[], env?: Record<string, string | undefined>): number;
