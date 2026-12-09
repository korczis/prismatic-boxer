// The derived figures the landing shows (public/fig/<name>.cs.svg, written by scripts/readme.mjs
// from the demo athlete and the code). Read at build time only, by the renderer, so each <img>
// carries the figure's own width and height and the page never jumps while it loads.
import { readdirSync, readFileSync } from 'node:fs';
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

/** A derived figure with what it shows, in Czech: its own label (`aria-label` of its SVG). */
export interface Shown extends Figure {
  caption: string;
}

/**
 * Every Czech figure scripts/readme.mjs wrote to public/fig/, by name, each captioned with the
 * label it carries: a figure the generator adds is listed with no edit here.
 */
export function figures(root = process.cwd()): Shown[] {
  return readdirSync(join(root, 'public', 'fig')).filter((f) => f.endsWith('.cs.svg')).sort()
    .map((f) => {
      const name = f.slice(0, -'.cs.svg'.length);
      const svg = readFileSync(join(root, 'public', 'fig', f), 'utf8');
      const label = /<svg[^>]* aria-label="([^"]+)"/.exec(svg);
      if (!label) throw new Error(`public/fig/${f} carries no aria-label`);
      return { ...figure(name, root), caption: label[1].replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') };
    });
}
