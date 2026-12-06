// What the .ai layer and the workflows declare, read from the files themselves: the rules in
// force (front matter of .ai/repo/rules/**/*.md), the policy's profile and completion
// requirements, and the CI jobs and steps that gate a change. No list here is typed by hand.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Top-level scalar keys of a Markdown file's YAML front matter. */
export function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split('\n')) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv && kv[2] !== '') out[kv[1]] = kv[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const walk = (root, dir) => {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).sort().flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(join(root, p)).isDirectory() ? walk(root, p) : [p];
  });
};

/** Every rule (front matter `kind: rule`), as {id, title, class, status, source, path}. */
export function rules(root) {
  return walk(root, '.ai/repo/rules')
    .filter((p) => p.endsWith('.md'))
    .map((path) => ({ path, fm: frontmatter(readFileSync(join(root, path), 'utf8')) }))
    .filter((x) => x.fm.id && x.fm.kind === 'rule')
    .map(({ path, fm }) => ({
      id: fm.id,
      title: fm.title ?? '',
      class: fm.class ?? '',
      status: fm.status ?? '',
      source: sourceOf(path),
      path,
    }))
    .sort((a, b) => a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
}

/** 'project', or the vendor pack a rule came from. */
export function sourceOf(path) {
  const m = /\.ai\/repo\/rules\/vendor\/([^/]+)\//.exec(path);
  return m ? `vendor/${m[1]}` : 'project';
}

/** The policy's default profile, completion requirements, UI kit and visibility. */
export function policySummary(text) {
  const block = (key) => {
    const m = new RegExp(`^${key}:\\n((?:[ #].*\\n|\\n)*)`, 'm').exec(text);
    return m ? m[1] : '';
  };
  const scalar = (body, key) => {
    const m = new RegExp(`^\\s+${key}:\\s*("?)([^"#\\n]*)\\1`, 'm').exec(body);
    return m ? m[2].trim() : '';
  };
  const verification = block('verification');
  const list = /finish_requires:\n((?:\s+- .*\n)+)/.exec(verification);
  return {
    profile: scalar(block('profiles'), 'default'),
    finishRequires: list ? [...list[1].matchAll(/- (\S+)/g)].map((m) => m[1]) : [],
    kit: scalar(block('ui'), 'kit'),
    visibility: scalar(block('ui'), 'visibility'),
  };
}

/** The jobs of a workflow file and the named steps of each, in order. */
export function workflowJobs(text) {
  const jobs = [];
  let inJobs = false;
  let job = null;
  for (const line of text.split('\n')) {
    if (/^jobs:\s*$/.test(line)) {
      inJobs = true;
      continue;
    }
    if (!inJobs) continue;
    const key = /^ {2}([\w-]+):\s*$/.exec(line);
    if (key) {
      job = { id: key[1], name: key[1], needs: [], steps: [] };
      jobs.push(job);
      continue;
    }
    if (!job) continue;
    const name = /^ {4}name:\s*(.+)$/.exec(line);
    if (name) job.name = name[1].trim();
    const needs = /^ {4}needs:\s*\[?([^\]]+)\]?\s*$/.exec(line);
    if (needs) job.needs = needs[1].split(',').map((s) => s.trim());
    const step = /^ {6}- name:\s*(.+)$/.exec(line);
    if (step) job.steps.push(step[1].trim());
  }
  return jobs;
}

/** Every workflow under .github/workflows with its jobs. */
export function workflows(root) {
  return walk(root, '.github/workflows')
    .filter((p) => /\.ya?ml$/.test(p))
    .map((path) => {
      const text = readFileSync(join(root, path), 'utf8');
      const name = /^name:\s*(.+)$/m.exec(text);
      return { path, name: name ? name[1].trim() : path, jobs: workflowJobs(text) };
    });
}
