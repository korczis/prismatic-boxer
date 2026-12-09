// Shared plumbing of the repository's gates (scripts/gates/*.mjs, .ai/repo/ci/gates.yaml).
// Exit codes are the Majordomus at-finish contract: 0 holds, 1 refused, 10 not yet, 12 could
// not tell, 2 bad input.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** Runs a command; every fact a gate reads goes through a runner, so tests replay answers. */
export const shell = (cwd = ROOT) => ([cmd, ...args]) => {
  // A branch's patches (the nda gate reads `git log -p`) outgrow spawnSync's 1 MiB default.
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
  return { status: r.status, stdout: r.stdout ?? '' };
};

/** Every file under `dir` (relative to `root`) whose path passes `keep`, skipping heavy dirs. */
export function walk(root, dir, keep) {
  const out = [];
  const skip = new Set(['node_modules', '.git', 'dist', 'coverage', '.claude', 'test-results',
    'playwright-report']);
  const visit = (d) => {
    let entries;
    try {
      entries = readdirSync(join(root, d));
    } catch {
      return;
    }
    for (const name of entries) {
      if (skip.has(name)) continue;
      const rel = d ? `${d}/${name}` : name;
      if (statSync(join(root, rel)).isDirectory()) visit(rel);
      else if (keep(rel)) out.push(rel);
    }
  };
  visit(dir);
  return out.sort();
}

export const read = (root, rel) => readFileSync(join(root, rel), 'utf8');
export const rel = (root, abs) => relative(root, abs);

/** Prints findings as `path:line: message` and returns the exit code for them. */
export function report(name, findings, ok) {
  for (const f of findings) console.error(`${f.path}${f.line ? `:${f.line}` : ''}: ${f.message}`);
  if (findings.length) {
    console.error(`${name}: REFUSED, ${findings.length} finding(s)`);
    return 1;
  }
  console.log(`${name}: ${ok}`);
  return 0;
}
