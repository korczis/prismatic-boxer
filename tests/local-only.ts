import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..'));

/**
 * The path of a file made from a real person's recording (a video, or the landmarks read from
 * it), or an error when it lies inside this public repository, where it must never be. Links
 * are followed, so a link outside the tree that leads into it is refused as well.
 */
export function outsideRepository(path: string): string {
  const abs = resolve(path);
  const real = join(realpathSync(dirname(abs)), basename(abs));
  const rel = relative(ROOT, real);
  if (!rel.startsWith('..') && !isAbsolute(rel)) {
    throw new Error(`${path} is inside the repository: a recording of a person stays outside`);
  }
  return real;
}
