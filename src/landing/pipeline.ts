import { sourceUrl, STORY } from './story';

export interface Step {
  id: string;
  name: string;
  detail: string;
  /** Repository path of the code behind the station; the box links to it. */
  path?: string;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The triage pipeline as an SVG drawn from the step list: boxes joined by arrows, a pulse
 * travelling along each link (CSS animation, off under reduced motion). Horizontal for wide
 * screens, vertical for phones; the page shows one of the two.
 */
export function pipelineSvg(steps: Step[], vertical: boolean, label: string): string {
  const w = vertical ? 300 : 216 * steps.length;
  const h = vertical ? 110 * steps.length : 150;
  const box = { w: vertical ? 260 : 190, h: 84 };
  const pos = (i: number) => (vertical
    ? { x: 20, y: 13 + i * 110 }
    : { x: 10 + i * 216, y: 33 });
  const arrow = `pl-arrow-${vertical ? 'v' : 'h'}`;
  const nodes = steps.map((s, i) => {
    const { x, y } = pos(i);
    // The link's name is its visible text (number, name, detail); the path is its tooltip.
    const open = s.path ? `<a href="${esc(sourceUrl(s.path))}"><title>${esc(s.path)}</title>` : '';
    return `${open}<g class="pl-node" data-step="${esc(s.id)}">`
      + `<rect x="${x}" y="${y}" width="${box.w}" height="${box.h}" rx="12" />`
      + `<text class="pl-index" x="${x + 14}" y="${y + 26}">`
      + `${String(i + 1).padStart(2, '0')}</text>`
      + `<text class="pl-name" x="${x + 14}" y="${y + 50}">${esc(s.name)}</text>`
      + `<text class="pl-detail" x="${x + 14}" y="${y + 70}">${esc(s.detail)}</text>`
      + `</g>${s.path ? '</a>' : ''}`;
  });
  const links = steps.slice(1).map((_, i) => {
    const a = pos(i);
    const b = pos(i + 1);
    const [x1, y1, x2, y2] = vertical
      ? [a.x + box.w / 2, a.y + box.h, b.x + box.w / 2, b.y]
      : [a.x + box.w, a.y + box.h / 2, b.x, b.y + box.h / 2];
    const d = `M${x1} ${y1} L${x2} ${y2}`;
    return `<path class="pl-link" d="${d}" marker-end="url(#${arrow})" />`
      + `<circle class="pl-pulse" r="4" style="offset-path: path('${d}'); `
      + `animation-delay: ${i * 0.35}s" />`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="${esc(label)}" `
    + `class="pipeline ${vertical ? 'pipeline-v' : 'pipeline-h'}" `
    + 'xmlns="http://www.w3.org/2000/svg">'
    + `<defs><marker id="${arrow}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" `
    + 'markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" /></marker>'
    + `</defs>${links.join('')}${nodes.join('')}</svg>`;
}

/** Both orientations of the story's pipeline. */
export const pipelines = () => ({
  horizontal: pipelineSvg([...STORY.pipeline.steps], false, STORY.pipeline.label),
  vertical: pipelineSvg([...STORY.pipeline.steps], true, STORY.pipeline.label),
});
