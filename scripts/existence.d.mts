// Types of scripts/existence.mjs, for the project page (src/landing/existence.ts) and the tests.
export type Column = 'unit' | 'e2e' | 'docs' | 'deployed' | 'explained' | 'landing' | 'api'
  | 'mcp' | 'prod';
export type State = 'ok' | 'gap' | 'na' | 'unjudged';
export interface Evidence {
  /** repo: a repository path; site: an address under the site's base. */
  kind: 'repo' | 'site';
  label: string;
  ref: string;
}
export interface Cell {
  state: State;
  evidence: Evidence[];
  looked?: string;
  reason?: string;
  issue?: string;
}
export interface Row {
  id: string;
  title: string;
  headline: string;
  domain: string;
  status: string;
  path: string;
  opens: string | null;
  errors: string[];
  cells: Record<Column, Cell>;
}
export interface Matrix {
  columns: Column[];
  built: 'dist' | 'baseline' | 'none';
  rows: Row[];
}
export interface Opens {
  opens: string;
  page: string;
  route?: string;
  anchor?: string;
}
export const COLUMNS: Column[];
export const BUILT: Column[];
export const BASELINE: string;
export const API_CONTRACT: string;
export const MCP_TOOLS: string;
/** The API and its MCP tools as the contract's source declares them, each with its features. */
export interface ApiContract {
  paths: Array<{ path: string; href: string; features: string[] }>;
  tools: Array<{ name: string; features: string[] }>;
}
export function apiContract(root: string): ApiContract | null;
/** Every feature record of .ai/repo/features (the fields the tests read). */
export function features(root: string): Array<{ id: string; path: string; title: string;
  na: Record<string, string>; errors: string[] }>;
export const EXPLAINS: RegExp;
export function frontMatter(text: string): Record<string, string | string[]>;
export function block(body: string, heading: string): Array<[string, string]>;
export function parseOpens(opens: string | undefined): Opens | null;
export function notApplicable(body: string): { na: Record<string, string>; errors: string[] };
export function namedPaths(text: string): string[];
export function namedDirs(text: string): string[];
export function importsOf(src: string): string[];
export function viewModules(root: string): Record<string, string>;
export function issuesFor(root: string): Partial<Record<Column, string>>;
export function readBaseline(root: string): { gaps: Record<string, Column[]> };
export function matrix(root?: string, opts?: { built?: 'dist' | 'baseline' }): Matrix;
export function gapsOf(m: Matrix): Record<string, Column[]>;
export function counts(m: Matrix): Record<Column, Record<State, number>>;
export function text(m: Matrix): string;
export function main(argv: string[]): number;
