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
/** An API contract (src/api/schema.ts): a resource per [id, features, item?]. */
export function SCHEMA(resources: Array<[string, string[], string?]>, catalogue?: string[]): string;
/** The MCP tools (src/api/tools.ts) with the replay's features. */
export function TOOLS(replay?: string[]): string;
export function fixture(change?: Record<string, string | null>): string;
export const BREAKAGES: Array<[string, Record<string, string | null>, string]>;
export function selfTest(log?: (s: string) => void): string[];
export function main(argv: string[], env?: Record<string, string | undefined>): number;
