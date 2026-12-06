// Loads the app's TypeScript modules into Node through Vite's SSR module loader, so the README
// figures run the same analysers, demo athlete and routine engine the app ships. Vite resolves
// the extensionless imports and strips the types; nothing is bundled or written.
import { createServer } from 'vite';

/** Opens a loader rooted at `root`; call close() when done. */
export async function openLoader(root) {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  return {
    load: (path) => server.ssrLoadModule(path),
    close: () => server.close(),
  };
}
