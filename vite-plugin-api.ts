import { join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * `lysark/api` (docs/api.md) is this engine's own src/api.ts wherever the
 * importer is, so a course's code and the engine share one copy of every engine
 * module: one MotionSystem, one three.js.
 *
 * - The alias covers an engine run from a checkout against a course that has its
 *   own installed engine: without it, the course's code would get that copy.
 * - The exclude covers the usual case, the engine installed in the course's
 *   node_modules: there the alias's target is a file in node_modules, which the
 *   dev server would pre-bundle for the course's import into a copy of its own
 *   (Vite's pre-alias step), while the engine's files import the source.
 *
 * `lysark build` runs no pre-bundling, and both reach the same file there.
 * vite-plugin-api.test.ts runs both cases on a stand-in engine.
 */
export function apiPlugin({ engineRoot }: { engineRoot: string }): Plugin {
  return {
    name: 'lysark-api',
    config: () => ({
      resolve: { alias: [{ find: /^lysark\/api$/, replacement: join(engineRoot, 'src', 'api.ts') }] },
      optimizeDeps: { exclude: ['lysark/api'] },
    }),
  }
}
