import { describe, expect, it } from 'vitest';
import { PATHS } from '../../src/ui/dom';
import type { Place } from '../../src/ui/places';
import { GROUP_IDS, GROUPS, ROUTES, SUBGROUPS, type RouteInfo } from '../../src/ui/routes';
import { badgeHtml, fold, sheetNav, sideNav, slug } from '../../src/ui/sidebar';

// Rule project.sidebar-derived: the sidebar and the sheet Víc are one component drawn from the
// route table. These hold the markup without a browser; tests/e2e/sidebar.spec.ts holds the page.

const places = (badge: Place['badge'] = () => null): Place[] =>
  ROUTES.map((r) => ({ ...r, view: () => () => undefined, badge }));
const count = (html: string, re: RegExp) => html.match(re)?.length ?? 0;
const grouped: readonly RouteInfo[] = ROUTES.filter((r) => r.group !== null);

describe('the sidebar, drawn from the route table', () => {
  it('names every group and draws every icon a route or a subgroup asks for', () => {
    expect(GROUP_IDS).toHaveLength(GROUPS);
    for (const r of grouped) expect(PATHS, r.path).toHaveProperty(r.icon);
    for (const s of Object.values(SUBGROUPS)) expect(PATHS).toHaveProperty(s.icon);
    for (const r of grouped.filter((x) => x.sub)) expect(SUBGROUPS).toHaveProperty(r.sub!);
  });

  it('draws every place through the one item: its icon, its label, one current page', () => {
    const html = sideNav(places(), '/slovnik', new Set());
    // Every place with a group, and nothing else, is one item with an icon and a label.
    for (const r of grouped) expect(html, r.path).toContain(`data-testid="side-${slug(r)}"`);
    expect(html).not.toContain('href="#/k"');
    const links = html.match(/<a [^>]*data-item[^>]*>[\s\S]*?<\/a>/g)!;
    expect(links).toHaveLength(grouped.length);
    for (const a of links) {
      expect(a).toMatch(/<svg [^>]*aria-hidden="true"[\s\S]*<path d="[^"]+"/);
      expect(a).toMatch(/<span data-label [^>]*>[^<]+<\/span>/);
    }
    expect(count(html, /aria-current="page"/g)).toBe(1);
    expect(html).toMatch(/data-testid="side-slovnik"[^>]*aria-current="page"/);
  });

  it('gives every group the same shape: a heading and a list labelled by it', () => {
    const html = sideNav(places(), '/', new Set());
    expect(count(html, /<div data-group="\d+"/g)).toBe(GROUPS);
    for (const id of GROUP_IDS) {
      expect(html).toContain(`id="side-group-${id}"`);
      expect(html).toContain(`aria-labelledby="side-group-${id}"`);
    }
  });

  it('folds a subgroup under one button with aria-expanded, open while it holds the page', () => {
    for (const sub of Object.keys(SUBGROUPS)) {
      const members = grouped.filter((r) => r.sub === sub);
      expect(members.length, sub).toBeGreaterThan(1);
      const shut = new Set([sub]);
      const closed = sideNav(places(), '/', shut);
      expect(closed).toMatch(new RegExp(`data-testid="side-sub-${sub}"[^>]*aria-expanded="false"`));
      expect(closed).toContain(`id="side-sub-${sub}-list" class="hidden `);
      const inside = sideNav(places(), members[0].path, shut);
      expect(inside).toMatch(new RegExp(`data-testid="side-sub-${sub}"[^>]*aria-expanded="true"`));
      expect(sideNav(places(), '/', new Set()))
        .toMatch(new RegExp(`data-testid="side-sub-${sub}"[^>]*aria-expanded="true"`));
    }
  });

  it('shows a count or new as a badge, the count read in full', () => {
    expect(badgeHtml(null)).toBe('');
    expect(badgeHtml(12))
      .toMatch(/data-badge="12"[\s\S]*aria-hidden="true">12<[\s\S]*sr-only">12 /);
    expect(badgeHtml('new')).toContain('data-badge="new"');
    const html = sideNav(places(() => 7), '/', new Set());
    expect(count(html, /data-badge="7"/g)).toBe(grouped.length);
    // A count that cannot be read leaves the place without a badge, not the page without a menu.
    const broken = sideNav(places(() => {
      throw new Error('no data yet');
    }), '/', new Set());
    expect(broken).not.toContain('data-badge');
    expect(count(broken, /<a [^>]*data-item/g)).toBe(grouped.length);
  });

  it('draws and folds without a storage, every subgroup open', () => {
    // Node has no localStorage: the same as a browser that blocks it.
    expect(() => fold('lab', true)).not.toThrow();
    expect(sideNav(places(), '/')).not.toContain('aria-expanded="false"');
  });

  it('the sheet Víc has the same groups and headings, without the bottom bar\'s places', () => {
    const html = sheetNav(places(), '/analyza');
    for (const r of grouped) {
      expect(html.includes(`data-testid="more-${slug(r)}"`), r.path).toBe(!r.tab);
    }
    expect(html).toMatch(/data-testid="more-analyza"[^>]*aria-current="page"/);
    for (const m of html.matchAll(/<div data-group="(\d+)"/g)) {
      expect(html).toContain(`aria-labelledby="more-group-${GROUP_IDS[Number(m[1])]}"`);
    }
  });
});
