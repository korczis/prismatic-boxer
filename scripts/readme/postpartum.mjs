// docs/postpartum.md and docs/themes.md, from the data the app runs on: the programme of
// content/postpartum/programme.json (its days and moves, each move's status derived as the app
// derives it) and the theme registry of src/theme/themes.ts.
import { table } from './regions.mjs';

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Every day of the programme: its moves in order with their time, and its length. */
export function daysRegion({ PROGRAMME: p, dayLength }) {
  return table(['Day', 'Title', 'Moves', 'Length'], p.days.map((d, i) => [
    String(i + 1),
    `${d.title.en} (*${d.title.cs}*)`,
    d.blocks.map((b) => `${p.moves[b.move].name.en} ${clock(b.seconds)}`).join(' · '),
    `${Math.round(dayLength(d) / 60)} min`,
  ]));
}

const STATUS = { timed: 'timed only', counted: 'counted by the camera', coming: 'coming (phase 2)' };

/** Every move the days use, with its style, its status and why. */
export function movesRegion({ PROGRAMME: p, movesInUse }) {
  return table(['Move', 'Style', 'Status', 'Id'], movesInUse(p).map((m) => [
    `${m.move.name.en} (*${m.move.name.cs}*)`,
    p.styles[m.move.style].en,
    STATUS[m.status],
    `\`${m.id}\``,
  ]));
}

/** Every theme of the registry: its families, its chart accent and the skeleton's. */
export function themesRegion({ THEMES }) {
  const swatch = (hex) => `\`${hex}\``;
  return table(['Theme', 'Id', 'Dark', 'Colour families replaced', 'Chart accent',
    'Skeleton accent'], THEMES.map((t) => [
    `${t.label.en} (*${t.label.cs}*)`,
    `\`${t.id}\``,
    t.dark ? 'yes' : 'no',
    Object.keys(t.colors).join(', ') || 'none (the stylesheet\'s own)',
    swatch(t.chart.accent),
    swatch(t.skeleton.accent),
  ]));
}
