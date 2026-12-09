// What a build is, derived when it is built and never typed (ADR 0013, amended 2026-12-08): the
// version its commit is released as (the last tag HEAD contains, raised by the commits since it:
// lib.mjs derive()), the commit (GITHUB_SHA in CI, the same one dist/revision.txt carries, else
// git's HEAD) and that commit's date, so two builds of one commit match. vite.config.ts injects
// it as __BUILD__ for src/ui/version.ts. Without git (a ZIP download) there is nothing to derive
// from: the version is 0.0.0 and the commit and date are empty. A shallow clone is refused.
import { derive, git, ROOT } from './lib.mjs';

export function buildInfo(root = ROOT, env = process.env, run = git(root)) {
  const head = (run(['rev-parse', 'HEAD']) ?? '').trim();
  const sha = env.GITHUB_SHA || head;
  if (sha && !/^[0-9a-f]{40}$/.test(sha)) throw new Error(`build-info: not a commit sha: "${sha}"`);
  const when = sha ? (run(['show', '-s', '--format=%cI', sha]) ?? '').trim() : '';
  const version = head ? derive(run).version : '0.0.0';
  return { version, sha, date: when && new Date(when).toISOString() };
}
