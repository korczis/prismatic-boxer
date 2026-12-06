#!/usr/bin/env node
// Is this work done? Majordomus asks it when a task finishes (gate `published`, at-finish,
// .ai/repo/ci/gates.yaml; rules fleet.done-means-deployed-and-verified and
// project.production-verified). Done is three facts about the head, each read, never assumed:
//   merged     the head is on origin/main
//   served     https://korczis.github.io/prismatic-boxer/revision.txt names a commit that
//              contains the head (a later landing serves the earlier one too)
//   verified   the job "Verify production" of a Pages run for that served commit succeeded
//
// usage: node scripts/gates/published.mjs [--head <commit>]
//        exit 0 done, 10 not yet, 12 could not tell
import { pathToFileURL } from 'node:url';
import { shell } from './lib.mjs';

export const SITE = 'https://korczis.github.io/prismatic-boxer/revision.txt';
export const REPO = 'korczis/prismatic-boxer';
export const JOB = 'Verify production';
const SHA = /^[0-9a-f]{40}$/;

/** run(argv) answers { status, stdout }; the verdict is { code, line }. */
export function judge(run, head = 'HEAD') {
  const answer = (code, line) => ({ code, line });
  const contains = (older, newer) =>
    run(['git', 'merge-base', '--is-ancestor', older, newer]).status;
  if (run(['git', 'fetch', '--quiet', 'origin', 'main']).status !== 0) {
    return answer(12, 'could not tell: git fetch origin main failed');
  }
  const rev = run(['git', 'rev-parse', '--verify', `${head}^{commit}`]);
  if (rev.status !== 0) return answer(12, `could not tell: ${head} is no commit here`);
  const sha = rev.stdout.trim();
  const merged = contains(sha, 'origin/main');
  if (merged !== 0 && merged !== 1) return answer(12, 'could not tell: git could not compare');
  if (merged === 1) return answer(10, `not yet: ${sha.slice(0, 8)} is not on origin/main`);
  const page = run(['curl', '-fsS', '-m', '30', `${SITE}?nocache=${sha}`]);
  const served = page.stdout.trim();
  if (page.status !== 0 || !SHA.test(served)) {
    return answer(12, 'could not tell: revision.txt gave no commit');
  }
  const has = contains(sha, served);
  if (has !== 0 && has !== 1) {
    return answer(12, `could not tell: the served ${served.slice(0, 8)} is unknown here`);
  }
  if (has === 1) {
    return answer(10, `not yet: production serves ${served.slice(0, 8)}, `
      + `which does not contain ${sha.slice(0, 8)}`);
  }
  const list = `repos/${REPO}/actions/workflows/pages.yml/runs?head_sha=${served}`;
  const runs = run(['gh', 'api', list, '--jq', '.workflow_runs[].id']);
  if (runs.status !== 0) return answer(12, 'could not tell: GitHub did not list the Pages runs');
  const verdicts = [];
  for (const id of runs.stdout.split('\n').filter(Boolean)) {
    const jobs = run(['gh', 'api', `repos/${REPO}/actions/runs/${id}/jobs`, '--jq',
      `.jobs[] | select(.name == "${JOB}") | .conclusion // .status`]);
    if (jobs.status !== 0) return answer(12, `could not tell: no jobs listed for run ${id}`);
    verdicts.push(...jobs.stdout.split('\n').filter(Boolean));
  }
  if (!verdicts.includes('success')) {
    return answer(10, `not yet: ${JOB} of ${served.slice(0, 8)} is `
      + `${verdicts.join(', ') || 'missing'}`);
  }
  return answer(0, `done: ${sha.slice(0, 8)} is on main, served by ${served.slice(0, 8)} `
    + 'and verified there');
}

export function main(argv, run = shell()) {
  const at = argv.indexOf('--head');
  const { code, line } = judge(run, at >= 0 ? argv[at + 1] : 'HEAD');
  (code === 0 ? console.log : console.error)(`published: ${line}`);
  return code;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
