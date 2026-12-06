// Every relative link and image of the README and the docs must lead to a file that exists:
// `node scripts/readme.mjs --check` refuses one that does not. Absolute links (https:, mailto:)
// and in-page anchors are not followed here; the landing's e2e spec follows its own.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const MD_LINK = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_LINK = /\b(?:src|href|srcset)="([^"]+)"/g;

/** The relative targets a Markdown text links to, without anchors or queries. */
export function targets(text) {
  const body = text.replace(/```[\s\S]*?```/g, '');
  const out = [];
  for (const re of [MD_LINK, HTML_LINK]) {
    for (const m of body.matchAll(re)) {
      const t = m[1].trim();
      if (/^([a-z]+:|#|\/\/)/i.test(t)) continue;
      const path = t.split('#')[0].split('?')[0];
      if (path) out.push(path);
    }
  }
  return [...new Set(out)];
}

/** Every Markdown page the check covers: README.md and docs/*.md. */
export function pages(root) {
  const docs = existsSync(join(root, 'docs'))
    ? readdirSync(join(root, 'docs')).filter((n) => n.endsWith('.md')).map((n) => `docs/${n}`)
    : [];
  return ['README.md', ...docs.sort()];
}

/** [{page, target}] for every relative link that leads nowhere. */
export function checkLinks(root, files = pages(root)) {
  const broken = [];
  for (const page of files) {
    const text = readFileSync(join(root, page), 'utf8');
    for (const t of targets(text)) {
      if (!existsSync(join(root, normalize(join(dirname(page), t))))) broken.push({ page, target: t });
    }
  }
  return broken;
}
