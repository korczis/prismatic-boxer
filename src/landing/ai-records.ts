// The records of the .ai layer (features, decisions, rules, knowledge) as the landing and the
// "under the hood" page read them at build time: front matter, path and first paragraph. Node
// only (node:fs): the Vite plugin in src/landing/html.ts and the unit tests import it, never a
// browser bundle.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** A record of the .ai layer: its front matter, its path and its first paragraph. */
export interface AiRecord {
  path: string;
  meta: Record<string, string | string[]>;
  first: string;
  /** The Markdown after the front matter. */
  body: string;
}

/** Top-level scalars and inline lists ([a, b]) of a Markdown file's YAML front matter. */
export function frontMatter(text: string): Record<string, string | string[]> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out: Record<string, string | string[]> = {};
  if (!m) return out;
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.+)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    out[kv[1]] = v.startsWith('[') && v.endsWith(']')
      ? v.slice(1, -1).split(',').map((x) => x.trim()).filter(Boolean)
      : v.replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

/** The first paragraph of prose after the front matter and the first heading. */
export function firstParagraph(text: string): string {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '');
  const para = body.split(/\n\s*\n/).map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('```')
      && !p.startsWith('-'));
  return (para ?? '').replace(/\s+/g, ' ').replace(/`/g, '');
}

/** Every Markdown record under `dir` (recursively) whose front matter has `kind`. */
export function records(root: string, dir: string, kind: string): AiRecord[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  const walk = (d: string): string[] => readdirSync(join(root, d)).sort().flatMap((n) => {
    const p = `${d}/${n}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
  return walk(dir).filter((p) => p.endsWith('.md')).map((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    return { path, meta: frontMatter(text), first: firstParagraph(text),
      body: text.replace(/^---\n[\s\S]*?\n---\n/, '') };
  }).filter((r) => r.meta.kind === kind);
}
