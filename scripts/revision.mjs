// Writes dist/revision.txt: the commit this build was made from, so production can be asked
// which commit it serves (Pages verify job, scripts in CI).
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
if (!existsSync(dist)) {
  console.error('revision: dist/ does not exist; run vite build first');
  process.exit(2);
}
const sha = process.env.GITHUB_SHA
  || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
if (!/^[0-9a-f]{40}$/.test(sha)) {
  console.error(`revision: not a commit sha: ${sha}`);
  process.exit(2);
}
writeFileSync(join(dist, 'revision.txt'), `${sha}\n`);
console.log(`revision: dist/revision.txt = ${sha}`);
