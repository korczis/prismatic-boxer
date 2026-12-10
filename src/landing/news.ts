// What landed lately, derived (plan I069): the feature records of .ai/repo/features named by the
// feat changes of CHANGELOG.md, newest release first. A change's scope names a feature when it
// is the record's id, else when it is one of the record's tags (the lightest record by weight
// when several tag it, then the first id). A feature is news once, at the newest release whose
// feat changes name it. Its words are the record's card copy (content/i18n/showcase.json), its
// place in the app the record's `Opens` line, and what its live card plays on the landing's
// carousel (src/landing/live-cards.ts) the record's `Plays` line: a record that gains a Plays
// line and a feat change is a card more, with no edit of the landing.
//
// deriveNews and parsePlays are pure; news() reads the repository (Node only: the Vite config
// renders the landing, scripts/readme.mjs and the tests import it, never a browser bundle).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pending } from '../../scripts/release/changelog.mjs';
import { parseChangelog, type Release } from '../changelog/parse';
import type { JointGroup } from '../vision/framing';
import type { Exercise } from '../vision/types';
import type { CameraPreset } from '../viz3d/spec';
import { records } from './ai-records';
import { landingBlock, recordAnchor, SHOWN } from './showcase';

/**
 * What a live card plays (src/landing/live-cards.ts): one exercise of EXERCISES, one technique
 * of TECHNIQUES, or the exercises of a plan's first day (src/workout/plans.json), seen from a
 * camera preset, with the joint groups a camera would not see hidden and the joints coloured by
 * speed if asked. Written in a record as `- Plays: `exercise=shadowbox camera=front``.
 */
export interface LivePreview {
  exercise?: Exercise;
  technique?: string;
  plan?: string;
  camera?: CameraPreset;
  hidden?: JointGroup[];
  colorBy?: 'speed';
}

/** What a feature record says that the news needs. */
export interface FeatureFacts {
  id: string;
  tags: readonly string[];
  weight: number;
  /** Under the site's base: `app/#/…`, or another page of the site. */
  opens: string;
  /** The record's `Plays` line, unparsed. */
  plays?: string;
  /** Its first document (`docs/<name>.md`). */
  doc?: string;
  path: string;
}

/** One feature that landed: the release that made it news and what it plays. */
export interface NewsEntry {
  id: string;
  version: string;
  /** YYYY-MM-DD, the release's day. */
  date: string;
  /** The scopes of that release's feat changes that name it, in the changelog's order. */
  scopes: string[];
  /** Those changes' words (the commit subjects, English). */
  changes: string[];
  opens: string;
  doc?: string;
  plays?: LivePreview;
  path: string;
}

/** The feature a changelog scope names, or none. */
export function featureOfScope(scope: string, features: readonly FeatureFacts[]):
  FeatureFacts | undefined {
  return features.find((f) => f.id === scope) ?? features.filter((f) => f.tags.includes(scope))
    .sort((a, b) => a.weight - b.weight || a.id.localeCompare(b.id))[0];
}

const PLAY_KEYS = ['exercise', 'technique', 'plan', 'camera', 'hidden', 'colorBy'] as const;

/**
 * A `Plays` line (`exercise=shadowbox camera=front hidden=hips,knees,ankles`) as a preview;
 * refuses a key it does not know and a key without a value. Whether the exercise, technique,
 * plan, camera or joint group exists is for the card to judge against its registries.
 */
export function parsePlays(spec: string, where: string): LivePreview {
  const out: Record<string, unknown> = {};
  for (const pair of spec.trim().split(/\s+/)) {
    const [key, value] = pair.split('=');
    if (!(PLAY_KEYS as readonly string[]).includes(key) || !value) {
      throw new Error(`${where}: Plays "${pair}" is not one of ${PLAY_KEYS.join(', ')}=<value>`);
    }
    out[key] = key === 'hidden' ? value.split(',') : value;
  }
  return out as LivePreview;
}

/**
 * The news of a changelog: every feature its feat changes name, once, at the newest release
 * that names it, newest first; within a release in the order its changes are listed.
 */
export function deriveNews(releases: readonly Release[], features: readonly FeatureFacts[]):
  NewsEntry[] {
  const out = new Map<string, NewsEntry>();
  for (const r of releases) {
    const seen = new Set<string>();
    for (const c of r.changes) {
      const f = c.kind === 'feat' && c.scope ? featureOfScope(c.scope, features) : undefined;
      if (!f || (out.has(f.id) && !seen.has(f.id))) continue;
      seen.add(f.id);
      const e = out.get(f.id) ?? {
        id: f.id, version: r.version, date: r.date, scopes: [], changes: [], opens: f.opens,
        ...(f.doc ? { doc: f.doc } : {}),
        ...(f.plays ? { plays: parsePlays(f.plays, f.path) } : {}), path: f.path,
      };
      if (!e.scopes.includes(c.scope)) e.scopes.push(c.scope);
      e.changes.push(c.text);
      out.set(f.id, e);
    }
  }
  return [...out.values()];
}

const one = (v: string | string[] | undefined): string =>
  (Array.isArray(v) ? v.join(', ') : v ?? '');
const list = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []);

/** The facts of every stable or draft feature record under `root`. */
export function featureFacts(root = process.cwd()): FeatureFacts[] {
  return records(root, '.ai/repo/features', 'feature')
    .filter((r) => (SHOWN as readonly string[]).includes(one(r.meta.status)))
    .map((r) => {
      const id = one(r.meta.id);
      const block = landingBlock(r.body);
      const [doc] = list(r.meta.docs);
      return {
        id, tags: list(r.meta.tags), weight: Number(one(r.meta.weight) || 99),
        opens: block.Opens ?? recordAnchor(id), path: r.path,
        ...(block.Plays ? { plays: block.Plays } : {}), ...(doc ? { doc } : {}),
      };
    });
}

/**
 * The changelog this build lists at #/zmeny: CHANGELOG.md with the coming release on top, as
 * vite.config.ts sets it, else derived from git the same way (scripts/release/changelog.mjs).
 */
const buildChangelog = (): string => {
  const set = (globalThis as { __CHANGELOG__?: unknown }).__CHANGELOG__;
  return typeof set === 'string' ? set : pending();
};

const memo = new Map<string, NewsEntry[]>();

/** The landing's news: this build's changelog with the records under `root`. */
export function news(root = process.cwd()): NewsEntry[] {
  if (!memo.has(root)) {
    memo.set(root, deriveNews(parseChangelog(buildChangelog()), featureFacts(root)));
  }
  return memo.get(root)!;
}

/**
 * The news of the releases CHANGELOG.md holds, without the coming one: the README's, which must
 * not move with every commit of a branch (it moves with the release sync).
 */
export const releasedNews = (root = process.cwd()): NewsEntry[] => deriveNews(
  parseChangelog(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')), featureFacts(root));

/** The entries whose record says what their live card plays: the carousel's, in news order. */
export const playing = (entries: readonly NewsEntry[]): Array<NewsEntry & { plays: LivePreview }> =>
  entries.filter((e): e is NewsEntry & { plays: LivePreview } => !!e.plays);

/** The anchor of an entry in the landing's news (#novinky). */
export const newsAnchor = (id: string): string => `novinka-${id}`;

/** The changes page filtered to the feat changes that made an entry news (src/ui/changelog.ts). */
export const changesHref = (e: Pick<NewsEntry, 'version' | 'scopes'>): string =>
  // #/zmeny filters by one scope: an entry made news by changes of several scopes opens the
  // release's feat changes unfiltered by scope, so every change that made it news is shown.
  `#/zmeny?v=${e.version}&kind=feat${e.scopes.length === 1
    ? `&scope=${encodeURIComponent(e.scopes[0])}` : ''}`;
