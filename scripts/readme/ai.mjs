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

/**
 * The jobs of a workflow file and the named steps of each, in order. A matrix job's name reads
 * its expressions: `${{ matrix.shard }}` as *shard*, `${{ strategy.job-total }}` as the number of
 * jobs its matrix lists (`shard: [1, 2, 3]`).
 */
export function workflowJobs(text) {
  const jobs = [];
  const totals = new Map();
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
    const axis = /^ {8}[\w-]+:\s*\[([^\]]*)\]\s*$/.exec(line);
    if (axis) totals.set(job, (totals.get(job) ?? 1) * inlineList(`[${axis[1]}]`).length);
  }
  for (const j of jobs) {
    j.name = j.name.replace(/\$\{\{\s*matrix\.([\w-]+)\s*\}\}/g, '*$1*')
      .replace(/\$\{\{\s*strategy\.job-total\s*\}\}/g, String(totals.get(j) ?? 'N'));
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

/** An inline YAML list (`[a, b]`) as an array; anything else as an empty one. */
export function inlineList(value) {
  const m = /^\[(.*)\]$/.exec((value ?? '').trim());
  return m ? m[1].split(',').map((s) => s.trim()).filter(Boolean) : [];
}

/** The Markdown records of one directory (README.md excluded), with their front matter. */
const records = (root, dir, name = /\.md$/) => walk(root, dir)
  .filter((p) => !p.slice(dir.length + 1).includes('/'))
  .filter((p) => name.test(p.split('/').pop()) && !p.endsWith('/README.md'))
  .map((path) => ({ path, fm: frontmatter(readFileSync(join(root, path), 'utf8')) }));

/** Every architecture decision under .ai/repo/adrs, in identity order. */
export function adrs(root) {
  return records(root, '.ai/repo/adrs', /^\d{4}-.*\.md$/)
    .filter((x) => x.fm.kind === 'adr' && x.fm.id)
    .map(({ path, fm }) => ({
      id: fm.id, title: fm.title ?? '', status: fm.status ?? '', date: fm.date ?? '', path,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Every curated knowledge note, newest first, then by identity. */
export function knowledgeNotes(root) {
  return records(root, '.ai/repo/knowledge/curated')
    .filter((x) => x.fm.kind === 'knowledge' && x.fm.id)
    .map(({ path, fm }) => ({
      id: fm.id, title: fm.title ?? '', class: fm.class ?? '', date: fm.date ?? '',
      when: fm.description ?? '', path,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** Every product feature, by weight, then by identity. */
export function productFeatures(root) {
  return records(root, '.ai/repo/features')
    .filter((x) => x.fm.kind === 'feature' && x.fm.id)
    .map(({ path, fm }) => ({
      id: fm.id,
      name: fm.short_title || fm.title || fm.id,
      headline: fm.headline ?? '',
      status: fm.status ?? '',
      domain: fm.domain ?? '',
      weight: Number(fm.weight ?? 100),
      adrs: inlineList(fm.adrs),
      path,
    }))
    .sort((a, b) => a.weight - b.weight || a.id.localeCompare(b.id));
}

/** The owner's decision records under docs/decisions: the first heading and the date line. */
export function ownerDecisions(root) {
  return walk(root, 'docs/decisions').filter((p) => p.endsWith('.md')).map((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    return {
      path,
      title: /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? path,
      date: /^Date:\s*(\d{4}-\d{2}-\d{2})/m.exec(text)?.[1] ?? '',
    };
  });
}
