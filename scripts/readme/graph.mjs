// The architecture figure, derived from the code: every `import` and `export ... from` between
// files under src/ is an edge. Cytoscape lays the graph out headless (breadthfirst, no
// randomness); the SVG is drawn here from its positions.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import cytoscape from 'cytoscape';
import { BRAND, esc, r } from './svg.mjs';

/** Every .ts file under `dir` (relative to `root`), sorted, as {path, text}. */
export function sourceFiles(root, dir = 'src') {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(join(root, d)).sort()) {
      const p = join(d, name);
      if (statSync(join(root, p)).isDirectory()) walk(p);
      else if (/\.ts$/.test(name) && !/\.d\.ts$/.test(name)) {
        out.push({ path: p.split('\\').join('/'), text: readFileSync(join(root, p), 'utf8') });
      }
    }
  };
  walk(dir);
  return out;
}

const SPEC = /(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"](\.[^'"]+)['"]/g;
const BARE = /(?:^|\n)\s*import\s+['"](\.[^'"]+)['"]/g;

const DYNAMIC = /\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g;

/** Every file `entry` (relative to `root`) loads, itself included, sorted: the relative
 *  specifiers of `import`, `export ... from` and `import()`, resolved as the import graph does,
 *  JSON files included. What a cache derived from `entry` must be named by. */
export function closure(root, entry) {
  const seen = new Set();
  const todo = [entry];
  const isFile = (p) => existsSync(join(root, p)) && statSync(join(root, p)).isFile();
  while (todo.length) {
    const path = todo.pop();
    if (seen.has(path)) continue;
    seen.add(path);
    if (!path.endsWith('.ts')) continue;
    const text = readFileSync(join(root, path), 'utf8');
    const specs = [SPEC, BARE, DYNAMIC].flatMap((re) => [...text.matchAll(re)].map((m) => m[1]));
    for (const s of new Set(specs)) {
      const base = posix.normalize(posix.join(posix.dirname(path), s));
      const target = [base, `${base}.ts`, `${base}/index.ts`].find(isFile);
      if (target) todo.push(target);
    }
  }
  return [...seen].sort();
}

/** The import graph of `files`: nodes are paths, edges importer -> imported (type-only too). */
export function importGraph(files) {
  const known = new Set(files.map((f) => f.path));
  const edges = [];
  for (const f of files) {
    const specs = [...f.text.matchAll(SPEC), ...f.text.matchAll(BARE)].map((m) => m[1]);
    for (const s of new Set(specs)) {
      const base = posix.normalize(posix.join(posix.dirname(f.path), s));
      const target = [base, `${base}.ts`, `${base}/index.ts`].find((c) => known.has(c));
      if (target && target !== f.path) edges.push({ from: f.path, to: target });
    }
  }
  const nodes = files.map((f) => ({ id: f.path, group: groupOf(f.path) }));
  return { nodes, edges: dedupe(edges) };
}

/** The folder under src/ a file belongs to ('src/analysis/coach.ts' -> 'analysis'). */
export function groupOf(path) {
  const parts = path.split('/');
  return parts.length > 2 ? parts[1] : 'root';
}

const dedupe = (edges) => {
  const seen = new Set();
  return edges.filter((e) => {
    const k = `${e.from}>${e.to}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => (a.from + a.to).localeCompare(b.from + b.to));
};

/**
 * The folders, left to right: a folder that imports another stands to its left, so dependencies
 * flow rightwards (longest path in the folder graph; ties by name; a cycle is cut where found).
 */
export function columnOrder(graph) {
  const groups = [...new Set(graph.nodes.map((n) => n.group))].sort();
  const deps = Object.fromEntries(groups.map((g) => [g, new Set()]));
  const groupOfId = Object.fromEntries(graph.nodes.map((n) => [n.id, n.group]));
  for (const e of graph.edges) {
    if (groupOfId[e.from] !== groupOfId[e.to]) deps[groupOfId[e.from]].add(groupOfId[e.to]);
  }
  const depth = {};
  const visit = (g, stack) => {
    if (depth[g] !== undefined) return depth[g];
    if (stack.has(g)) return 0;
    stack.add(g);
    const d = Math.max(0, ...[...deps[g]].map((x) => visit(x, stack) + 1));
    stack.delete(g);
    depth[g] = d;
    return d;
  };
  for (const g of groups) visit(g, new Set());
  return groups.sort((a, b) => depth[b] - depth[a] || a.localeCompare(b));
}

/** Node positions from Cytoscape's grid layout: one column per folder, its files by name. */
export function layout(graph, width, height) {
  const columns = columnOrder(graph);
  const members = (g) => graph.nodes.filter((n) => n.group === g).map((n) => n.id).sort();
  const rows = Math.max(...columns.map((g) => members(g).length));
  const cell = {};
  columns.forEach((g, col) => members(g).forEach((id, row) => {
    cell[id] = { row, col };
  }));
  const cy = cytoscape({
    headless: true,
    styleEnabled: true,
    elements: [
      ...graph.nodes.map((n) => ({ data: { id: n.id } })),
      ...graph.edges.map((e, i) => ({ data: { id: `e${i}`, source: e.from, target: e.to } })),
    ],
    style: [{ selector: 'node', style: { width: 150, height: 30 } }],
  });
  cy.layout({
    name: 'grid',
    rows,
    cols: columns.length,
    position: (n) => cell[n.id()],
    avoidOverlap: false,
    animate: false,
    boundingBox: { x1: 0, y1: 0, w: width, h: height },
  }).run();
  const pos = {};
  cy.nodes().forEach((n) => {
    pos[n.id()] = { x: n.position('x'), y: n.position('y') };
  });
  cy.destroy();
  return { pos, columns, rows };
}

/** Colour per folder, by folder name. */
export function groupColours(graph) {
  const groups = [...new Set(graph.nodes.map((n) => n.group))].sort();
  return Object.fromEntries(groups.map((g, i) => [g, BRAND.series[i % BRAND.series.length]]));
}

const HALF = 74;

/** An edge path: an S-curve between columns, an arc on the right within one. */
function edgePath(a, b, sameColumn) {
  if (sameColumn) {
    const bend = a.x + HALF + 28;
    return `M${r(a.x + HALF)} ${r(a.y)}C${r(bend)} ${r(a.y)} ${r(bend)} ${r(b.y)} `
      + `${r(b.x + HALF)} ${r(b.y)}`;
  }
  const dir = b.x > a.x ? 1 : -1;
  const x1 = a.x + dir * HALF;
  const x2 = b.x - dir * HALF;
  const mx = (x1 + x2) / 2;
  return `M${r(x1)} ${r(a.y)}C${r(mx)} ${r(a.y)} ${r(mx)} ${r(b.y)} ${r(x2)} ${r(b.y)}`;
}

/** The architecture SVG; its size follows the number of folders and files. */
export function graphSvg(graph, { colWidth = 184, rowHeight = 52 } = {}) {
  const pad = 40;
  const legendH = 44;
  const columns = columnOrder(graph);
  const rows = Math.max(...columns.map((g) => graph.nodes.filter((n) => n.group === g).length));
  const width = Math.max(1280, columns.length * colWidth + 2 * pad);
  const height = rows * rowHeight + 2 * pad + legendH;
  const { pos } = layout(graph, width - 2 * pad, height - 2 * pad - legendH);
  const colours = groupColours(graph);
  const at = (id) => ({ x: pos[id].x + pad, y: pos[id].y + pad + legendH });
  const label = (id) => relative('src', id).split('/').pop().replace(/\.ts$/, '');
  const col = (id) => columns.indexOf(groupOf(id));
  const edges = graph.edges.map((e) =>
    `<path d="${edgePath(at(e.from), at(e.to), col(e.from) === col(e.to))}" fill="none" `
    + `stroke="${colours[groupOf(e.from)]}" stroke-opacity="0.55" stroke-width="1.4" `
    + 'marker-end="url(#arrow)"/>');
  const nodes = graph.nodes.map((n) => {
    const { x, y } = at(n.id);
    return `<g><rect x="${r(x - HALF)}" y="${r(y - 14)}" width="${2 * HALF}" height="28" rx="8" `
      + `fill="${BRAND.surface}" stroke="${colours[n.group]}" stroke-width="1.5"/>`
      + `<text x="${r(x)}" y="${r(y + 4.5)}" text-anchor="middle" font-size="12" `
      + `font-family="${BRAND.mono}" fill="${BRAND.ink}">${esc(label(n.id))}</text></g>`;
  });
  const heads = columns.map((g) => {
    const xs = graph.nodes.filter((n) => n.group === g).map((n) => at(n.id).x);
    const x = xs.reduce((s, v) => s + v, 0) / xs.length;
    return `<rect x="${r(x - 36)}" y="${pad - 4}" width="12" height="12" rx="3" `
      + `fill="${colours[g]}"/><text x="${r(x - 18)}" y="${pad + 6}" font-size="13" `
      + `font-weight="700" font-family="${BRAND.font}" fill="${BRAND.ink}">${esc(g)}/</text>`;
  });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
      + `viewBox="0 0 ${width} ${height}" role="img" aria-label="Module graph of src/">`,
    '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" '
      + 'markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" '
      + `fill="${BRAND.muted}"/></marker></defs>`,
    `<rect width="${width}" height="${height}" rx="18" fill="${BRAND.bg}"/>`,
    ...heads,
    ...edges,
    ...nodes,
    '</svg>',
  ].join('\n');
}
