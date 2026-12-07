// What a build is, read at build time and never typed (ADR 0013): the version package.json
// declares, the commit (GITHUB_SHA in CI, the same one dist/revision.txt carries, else git's
// HEAD) and the time of the build. vite.config.ts injects it as __BUILD__ for src/ui/version.ts.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, ROOT } from './lib.mjs';

export function buildInfo(root = ROOT, env = process.env, run = git(root), now = new Date()) {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const sha = env.GITHUB_SHA || (run(['rev-parse', 'HEAD']) ?? '').trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`build-info: not a commit sha: "${sha}"`);
  return { version, sha, date: now.toISOString() };
}
