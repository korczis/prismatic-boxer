// Loads the app's TypeScript modules into Node through Vite's SSR module loader, so the README
// figures run the same analysers, demo athlete and routine engine the app ships. Vite resolves
// the extensionless imports and strips the types; nothing is bundled or written.
import { join } from 'node:path';
import { createServer, normalizePath } from 'vite';

/** Opens a loader rooted at `root`; call close() when done. A module that imports one of the
 *  `fresh` files ({path: text}) gets that text, not what is on disk. */
export async function openLoader(root, fresh = {}) {
  const texts = new Map(Object.entries(fresh)
    .map(([path, text]) => [normalizePath(join(root, path)), text]));
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    plugins: [{ name: 'fresh-files', enforce: 'pre', load: (id) => texts.get(id) }],
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return {
    load: (path) => server.ssrLoadModule(path),
    close: () => server.close(),
  };
}
