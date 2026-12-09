export const TRIES: number;
export function repoUrl(root?: string): string | null;
export const REPO_URL: string | null;
export function builtPages(root: string): string[];
export function externalLinks(html: string): string[];
export function collect(root: string): Map<string, string>;
export function ownLink(url: string, root: string, git?: (args: string[]) => number | null,
  repo?: string | null): string | null;
type Fetcher = (url: string, init: { method: string }) => Promise<{ status: number }>;
export interface AskOptions {
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<void>;
  tries?: number;
  git?: (args: string[]) => number | null;
}
export function ask(url: string, opts?: AskOptions): Promise<string>;
export function check(root: string, opts?: AskOptions): Promise<{
  dead: string[]; unknown: string[]; live: number; asked: number;
}>;
export function main(argv: string[], opts?: AskOptions & {
  log?: (s: string) => void; err?: (s: string) => void;
}): Promise<number>;
