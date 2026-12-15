/**
 * 枝线 · BRANCHLINE — Host half of the plan-board bundle.
 *
 * The Host owns the JSON file and the three routes under /api/dsh-plan-board.
 * The Client half is a browser module built into lib/client.js by scripts/build.mjs.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './lib/store.js';
import { createAuthorize, createRoutes } from './lib/routes.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_CONFIG = {
  dataDir: path.join(ROOT, 'data'),
  seedDemo: true,
};

export function apply(ctx, config) {
  const resolved = { ...DEFAULT_CONFIG, ...(config ?? {}) };
  const store = createStore({
    dir: resolved.dataDir,
    seedDemo: resolved.seedDemo !== false,
  });

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const authorize = createAuthorize(() => webCtx.get('connection'));
      const routes = createRoutes(store, { authorize });
      const disposers = routes.map((route) => webCtx.webServer.register(route));
      webCtx.logger?.info?.(`dsh-plan-board: registered ${disposers.length} routes (${store.file})`);
      return () => {
        for (const dispose of disposers) dispose();
      };
    }, 'dsh-plan-board: web routes');
  });

  ctx.logger?.info?.(`dsh-plan-board: host active, data file ${store.file}`);
}
