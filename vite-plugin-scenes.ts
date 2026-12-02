import { normalizePath, type Plugin } from 'vite'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSceneDescriptions, type SceneDescription } from './src/compiler/scene-descriptions'
import { useScenes } from './src/scenes/catalogue'

/**
 * The scene catalogue in the build (docs/scene-catalogue.md). Each engine
 * scene has its description beside its code (`src/robotics/scenes/arm.yaml`
 * beside `arm.ts`); this reads them from the engine's folder, fills the
 * catalogue the compiler asks (src/scenes/catalogue.ts) for this process's
 * builds, and gives the page two modules made from them:
 *
 * - `virtual:lysark-scene-descriptions`: the descriptions, for the tests and
 *   the editor runtime, which compile in the browser and fill their own
 *   catalogue with them;
 * - `virtual:lysark-scenes`: every scene's code by name, for the editor
 *   runtime, which can show any lecture. A lecture's own file imports only the
 *   scenes it uses (vite-plugin-lecture.ts).
 *
 * General code finds the robot scenes this way, by their descriptions, not by
 * importing them by name (src/robotics/boundary.test.ts).
 *
 * It gives the engine's modules (docs/features.md) the same way: each module
 * folder in ENGINE_MODULES has a `runtime.ts` that the page installs.
 * `virtual:lysark-modules/runtime` imports every one, for the editor runtime;
 * a lecture's own file imports them itself (vite-plugin-lecture.ts).
 */

/** the folders of the engine's scenes, from its folder */
export const ENGINE_SCENE_FOLDERS = ['src/scenes', 'src/robotics/scenes']

export const DESCRIPTIONS_MODULE = 'virtual:lysark-scene-descriptions'
export const SCENES_MODULE = 'virtual:lysark-scenes'

/** the folders of the engine's modules (docs/features.md), from its folder: robotics */
export const ENGINE_MODULES = ['src/robotics']

export const MODULES_RUNTIME = 'virtual:lysark-modules/runtime'

/** each engine module's page half, which the page installs, by path from the engine's folder */
export function engineModuleRuntimes(): string[] {
  return ENGINE_MODULES.map((folder) => `${folder}/runtime.ts`)
}

/** imports of the engine modules' page halves, as module0, module1, …, and their names */
export function moduleImports(engineRoot: string): { imports: string[]; names: string[] } {
  const paths = engineModuleRuntimes()
  return {
    imports: paths.map((path, i) => `import module${i} from ${JSON.stringify(normalizePath(join(engineRoot, path)))}`),
    names: paths.map((_, i) => `module${i}`),
  }
}

/** the engine's scene descriptions' text, by path from its folder */
export function engineSceneFiles(engineRoot: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const folder of ENGINE_SCENE_FOLDERS) {
    const dir = join(engineRoot, folder)
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir).sort()) {
      if (/\.ya?ml$/i.test(name)) out[`${folder}/${name}`] = readFileSync(join(dir, name), 'utf8')
    }
  }
  return out
}

/** the engine's scenes, from their descriptions, checked */
export function engineScenes(engineRoot: string): SceneDescription[] {
  return readSceneDescriptions(engineSceneFiles(engineRoot))
}

export function scenesPlugin({ engineRoot }: { engineRoot: string }): Plugin {
  const descriptions = engineScenes(engineRoot)
  // the build's own compiles ask the catalogue from now on (vite-plugin-slides.ts, vite-plugin-lecture.ts)
  useScenes(descriptions)
  const resolved = (id: string) => `\0${id}`

  return {
    name: 'lysark-scenes',

    resolveId(id) {
      return id === DESCRIPTIONS_MODULE || id === SCENES_MODULE || id === MODULES_RUNTIME ? resolved(id) : null
    },

    load(id) {
      if (id === resolved(DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(descriptions)}`
      if (id === resolved(MODULES_RUNTIME)) {
        const { imports, names } = moduleImports(engineRoot)
        return [...imports, `export const modules = [${names.join(', ')}]`].join('\n')
      }
      if (id !== resolved(SCENES_MODULE)) return null
      const code = (d: SceneDescription) => JSON.stringify(normalizePath(join(engineRoot, d.path.replace(/\.ya?ml$/i, '.ts'))))
      return [
        ...descriptions.map((d, i) => `import scene${i} from ${code(d)}`),
        `export const modules = { ${descriptions.map((d, i) => `${JSON.stringify(d.name)}: scene${i}`).join(', ')} }`,
      ].join('\n')
    },

    configureServer(server) {
      // a description changed in lysark dev: the build's catalogue and these
      // modules are made from it once, so start the dev server afresh
      const folders = ENGINE_SCENE_FOLDERS.map((folder) => normalizePath(join(engineRoot, folder)))
      for (const folder of folders) server.watcher.add(folder)
      server.watcher.on('change', (file) => {
        const path = normalizePath(file)
        if (/\.ya?ml$/i.test(path) && folders.some((folder) => path.startsWith(`${folder}/`))) void server.restart()
      })
    },
  }
}
