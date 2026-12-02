import { normalizePath, type Plugin } from 'vite'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readSceneDescriptions, type SceneDescription } from './src/compiler/scene-descriptions'
import { useScenes } from './src/scenes/catalogue'
import { useModules, type CompileModule } from './src/compiler/modules'
import { readWidgetDescriptions, useWidgetDescriptions, type WidgetDescription } from './src/compiler/widget-descriptions'
import type { CompiledSlide } from './src/engine/slide-types'
import robotics from './src/robotics/compile'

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
 * It gives the engine's modules (docs/features.md, docs/registries.md) the
 * same way. Each module in ENGINE_MODULES has a folder with its compile half,
 * `compile.ts`, which this tells the build's compiler, its page half,
 * `runtime.ts`, which the page installs, and its editor half, `editor.ts`,
 * which only the VS Code panel loads. `virtual:lysark-modules/compile`
 * imports every compile half, for the editor runtime and the tests, which
 * compile in the browser; `virtual:lysark-modules/runtime` every page half,
 * and `virtual:lysark-modules/editor` every editor half, for the editor
 * runtime. A lecture's own file imports the page halves itself
 * (vite-plugin-lecture.ts).
 *
 * And the engine's described widgets (docs/widgets.md): each has its
 * description beside its builder (`src/overlay/widgets/plot.yaml` beside
 * `plot.ts`). This reads them, tells the build's compiler how to check them,
 * and gives `virtual:lysark-widget-descriptions`, the descriptions, for the
 * editor runtime and the tests, and `virtual:lysark-widgets`, every builder by
 * type, for the editor runtime. A lecture's own file imports only the builders
 * of the widgets its slides have (vite-plugin-lecture.ts).
 */

/** the folders of the engine's scenes, from its folder */
export const ENGINE_SCENE_FOLDERS = ['src/scenes', 'src/robotics/scenes']

export const DESCRIPTIONS_MODULE = 'virtual:lysark-scene-descriptions'
export const SCENES_MODULE = 'virtual:lysark-scenes'

/** the folders of the engine's described widgets, from its folder */
export const ENGINE_WIDGET_FOLDERS = ['src/overlay/widgets']

export const WIDGET_DESCRIPTIONS_MODULE = 'virtual:lysark-widget-descriptions'
export const WIDGETS_MODULE = 'virtual:lysark-widgets'

/**
 * the engine's modules (docs/features.md): robotics. Each has its folder, from
 * the engine's, and its compile half, which the build's compiler uses here
 */
export const ENGINE_MODULES: readonly { folder: string; compile: CompileModule }[] = [{ folder: 'src/robotics', compile: robotics }]

export const MODULES_RUNTIME = 'virtual:lysark-modules/runtime'
export const MODULES_COMPILE = 'virtual:lysark-modules/compile'
export const MODULES_EDITOR = 'virtual:lysark-modules/editor'

/** each engine module's page half, which the page installs, by path from the engine's folder */
export function engineModuleRuntimes(): string[] {
  return ENGINE_MODULES.map(({ folder }) => `${folder}/runtime.ts`)
}

/** each engine module's compile half, by path from the engine's folder */
export function engineModuleCompiles(): string[] {
  return ENGINE_MODULES.map(({ folder }) => `${folder}/compile.ts`)
}

/** each engine module's editor half, by path from the engine's folder */
export function engineModuleEditors(): string[] {
  return ENGINE_MODULES.map(({ folder }) => `${folder}/editor.ts`)
}

/** imports of these files, as module0, module1, …, and their names */
function importsOf(engineRoot: string, paths: string[]): { imports: string[]; names: string[] } {
  return {
    imports: paths.map((path, i) => `import module${i} from ${JSON.stringify(normalizePath(join(engineRoot, path)))}`),
    names: paths.map((_, i) => `module${i}`),
  }
}

/**
 * the engine modules these slides use: a slide uses a module when it has one
 * of the module's slide keys or a widget of one of its types (robotics: a
 * `trajectory:`, or a curve, a path, …). A lecture's file carries only these
 * (vite-plugin-lecture.ts)
 */
export function modulesUsedBy(slides: readonly CompiledSlide[]): (typeof ENGINE_MODULES)[number][] {
  return ENGINE_MODULES.filter(({ compile }) =>
    slides.some(
      (slide) =>
        (compile.slideKeys ?? []).some((key) => (slide as unknown as Record<string, unknown>)[key.name] !== undefined) ||
        slide.widgets.some((widget) => (compile.widgets ?? []).some((checker) => checker.type === widget.type)),
    ),
  )
}

/** imports of these engine modules' page halves, as module0, module1, …, and their names */
export function moduleImports(engineRoot: string, modules: readonly { folder: string }[]): { imports: string[]; names: string[] } {
  return importsOf(engineRoot, modules.map(({ folder }) => `${folder}/runtime.ts`))
}

/** the .yaml files' text in these folders, by path from the engine's folder */
function yamlFiles(engineRoot: string, folders: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const folder of folders) {
    const dir = join(engineRoot, folder)
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir).sort()) {
      if (/\.ya?ml$/i.test(name)) out[`${folder}/${name}`] = readFileSync(join(dir, name), 'utf8')
    }
  }
  return out
}

/** the engine's scene descriptions' text, by path from its folder */
export function engineSceneFiles(engineRoot: string): Record<string, string> {
  return yamlFiles(engineRoot, ENGINE_SCENE_FOLDERS)
}

/** the engine's scenes, from their descriptions, checked */
export function engineScenes(engineRoot: string): SceneDescription[] {
  return readSceneDescriptions(engineSceneFiles(engineRoot))
}

/** the engine's described widgets, checked, by type */
export function engineWidgets(engineRoot: string): WidgetDescription[] {
  return readWidgetDescriptions(yamlFiles(engineRoot, ENGINE_WIDGET_FOLDERS))
}

/** a described widget's builder, beside its description, by path from the engine's folder */
export function widgetBuilderPath(description: WidgetDescription): string {
  return description.path.replace(/\.ya?ml$/i, '.ts')
}

export function scenesPlugin({ engineRoot }: { engineRoot: string }): Plugin {
  const descriptions = engineScenes(engineRoot)
  const widgets = engineWidgets(engineRoot)
  // the build's own compiles ask the catalogue from now on (vite-plugin-slides.ts, vite-plugin-lecture.ts),
  // and know the described widgets and the modules' slide keys and widgets
  useScenes(descriptions)
  useWidgetDescriptions(widgets)
  useModules(ENGINE_MODULES.map(({ compile }) => compile))
  const resolved = (id: string) => `\0${id}`

  return {
    name: 'lysark-scenes',

    resolveId(id) {
      const ids = [DESCRIPTIONS_MODULE, SCENES_MODULE, WIDGET_DESCRIPTIONS_MODULE, WIDGETS_MODULE, MODULES_RUNTIME, MODULES_COMPILE, MODULES_EDITOR]
      return ids.includes(id) ? resolved(id) : null
    },

    load(id) {
      if (id === resolved(DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(descriptions)}`
      if (id === resolved(WIDGET_DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(widgets)}`
      if (id === resolved(WIDGETS_MODULE)) {
        const builder = (d: WidgetDescription) => JSON.stringify(normalizePath(join(engineRoot, widgetBuilderPath(d))))
        return [
          ...widgets.map((d, i) => `import widget${i} from ${builder(d)}`),
          `export const widgets = { ${widgets.map((d, i) => `${JSON.stringify(d.type)}: widget${i}`).join(', ')} }`,
        ].join('\n')
      }
      const halves: Record<string, () => string[]> = {
        [resolved(MODULES_RUNTIME)]: engineModuleRuntimes,
        [resolved(MODULES_COMPILE)]: engineModuleCompiles,
        [resolved(MODULES_EDITOR)]: engineModuleEditors,
      }
      if (Object.hasOwn(halves, id)) {
        const paths = halves[id]()
        const { imports, names } = importsOf(engineRoot, paths)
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
      const folders = [...ENGINE_SCENE_FOLDERS, ...ENGINE_WIDGET_FOLDERS].map((folder) => normalizePath(join(engineRoot, folder)))
      for (const folder of folders) server.watcher.add(folder)
      server.watcher.on('change', (file) => {
        const path = normalizePath(file)
        if (/\.ya?ml$/i.test(path) && folders.some((folder) => path.startsWith(`${folder}/`))) void server.restart()
      })
    },
  }
}
