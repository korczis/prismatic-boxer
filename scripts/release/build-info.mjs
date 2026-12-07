// What a build is, read when it is built and never typed (ADR 0013): the version package.json
// declares, the commit (GITHUB_SHA in CI, the same one dist/revision.txt carries, else git's
// HEAD) and that commit's date, so two builds of one commit match. vite.config.ts injects it as
// __BUILD__ for src/ui/version.ts. Without git (a ZIP download) the commit and date are empty.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, ROOT } from './lib.mjs';

export function buildInfo(root = ROOT, env = process.env, run = git(root)) {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const sha = env.GITHUB_SHA || (run(['rev-parse', 'HEAD']) ?? '').trim();
  if (sha && !/^[0-9a-f]{40}$/.test(sha)) throw new Error(`build-info: not a commit sha: "${sha}"`);
  const when = sha ? (run(['show', '-s', '--format=%cI', sha]) ?? '').trim() : '';
  return { version, sha, date: when && new Date(when).toISOString() };
}
