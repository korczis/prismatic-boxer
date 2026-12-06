// Derived regions of README.md: everything between
//   <!-- boxer:derived:begin <name> --> ... <!-- boxer:derived:end <name> -->
// is generated; everything outside is authored and left untouched.

const MARK = (kind, name) => `<!-- boxer:derived:${kind} ${name} -->`;

/** The names of every region in `text`, in order. */
export function regionNames(text) {
  return [...text.matchAll(/<!-- boxer:derived:begin ([\w-]+) -->/g)].map((m) => m[1]);
}

/**
 * Replaces the body of each named region. A region in `text` with no generator, or a generator
 * with no region, is an error: the README and the script must agree.
 */
export function replaceRegions(text, regions) {
  const names = regionNames(text);
  const missing = Object.keys(regions).filter((n) => !names.includes(n));
  const orphan = names.filter((n) => !(n in regions));
  if (missing.length) throw new Error(`README.md has no region for: ${missing.join(', ')}`);
  if (orphan.length) throw new Error(`no generator for README region(s): ${orphan.join(', ')}`);
  let out = text;
  for (const [name, body] of Object.entries(regions)) {
    const begin = MARK('begin', name);
    const end = MARK('end', name);
    const a = out.indexOf(begin);
    const b = out.indexOf(end, a);
    if (b < 0) throw new Error(`region ${name} is not closed`);
    out = `${out.slice(0, a + begin.length)}\n${body.trim()}\n${out.slice(b)}`;
  }
  return out;
}

/** A Markdown table from a header row and rows of cells. */
export function table(head, rows) {
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}
