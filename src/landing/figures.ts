// The derived figures the landing shows (public/fig/<name>.cs.svg, written by scripts/readme.mjs
// from the demo athlete and the code). Read at build time only, by the renderer, so each <img>
// carries the figure's own width and height and the page never jumps while it loads.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Figure {
  name: string;
  /** Path under the site's base. */
  src: string;
  width: number;
  height: number;
}

/** The Czech figure `name` with the size its SVG declares; throws when it was never generated. */
export function figure(name: string, root = process.cwd()): Figure {
  const src = `fig/${name}.cs.svg`;
  const svg = readFileSync(join(root, 'public', src), 'utf8');
  const m = /<svg[^>]* width="(\d+)" height="(\d+)"/.exec(svg);
  if (!m) throw new Error(`public/${src} declares no size`);
  return { name, src, width: Number(m[1]), height: Number(m[2]) };
}
