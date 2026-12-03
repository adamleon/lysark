import { normalizePath, type Plugin } from 'vite'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { megabytes, MODEL_MAX_BYTES, modelFormat } from './src/compiler/model-types'
import { checkModel } from './src/scene/model-check'
import { readSceneDescriptions, type SceneDescription } from './src/compiler/scene-descriptions'
import { comparable } from './vite-plugin-course'
import { ciWarning } from './scripts/ci-note.mjs'
import { useScenes } from './src/scenes/catalogue'
import { useModules, type CompileModule } from './src/compiler/modules'
import { readWidgetDescriptions, useWidgetDescriptions, type WidgetDescription } from './src/compiler/widget-descriptions'
import type { CompiledSlide } from './src/engine/slide-types'
import robotics from './src/robotics/compile'

/**
 * The scene catalogue in the build (docs/scene-catalogue.md). Each scene has
 * its description beside its code (`src/robotics/scenes/arm.yaml` beside
 * `arm.ts`); this reads them from the engine's folders and from the course's
 * own, `lysark/scenes/` (docs/course-scenes.md), fills the catalogue the
 * compiler asks (src/scenes/catalogue.ts) for this process's builds, and gives
 * the page two modules made from them:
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

/** a course's own scenes, from its folder: each `<name>.ts` there with its `<name>.yaml` (docs/course-scenes.md) */
export const COURSE_SCENE_FOLDER = 'lysark/scenes'

/** the engine's scene descriptions' text, by path from its folder */
export function engineSceneFiles(engineRoot: string): Record<string, string> {
  return yamlFiles(engineRoot, ENGINE_SCENE_FOLDERS)
}

/** the engine's scenes, from their descriptions, checked */
export function engineScenes(engineRoot: string): SceneDescription[] {
  return readSceneDescriptions(engineSceneFiles(engineRoot))
}

/**
 * a course's own scenes, from their descriptions in `lysark/scenes/`, checked;
 * none without the folder. Every `.ts` directly in it is a scene, and has its
 * description beside it, as each description has its code: code the scenes
 * share goes in a folder of its own inside it
 */
export function courseScenes(courseRoot: string): SceneDescription[] {
  const dir = join(courseRoot, COURSE_SCENE_FOLDER)
  if (!existsSync(dir)) return []
  // the files directly in it, a link counting as what it links to, as reading it and Vite's import
  // do (one that links to nothing is missing). A folder is never a scene, whatever its name: it
  // has code the scenes share
  const files = readdirSync(dir)
    .filter((name) => statSync(join(dir, name), { throwIfNoEntry: false })?.isFile())
    .sort()
  const stem = (name: string) => name.replace(/\.(ya?ml|ts)$/i, '')
  const yaml = files.filter((name) => /\.ya?ml$/i.test(name))
  // a scene's code is imported as `<name>.ts` (sceneCodePath), which on Linux isn't cart.TS
  const upper = files.find((name) => /\.ts$/i.test(name) && !/\.ts$/.test(name))
  if (upper) {
    throw new Error(`${COURSE_SCENE_FOLDER}/${upper}: a scene's code ends in .ts, in lower case (docs/course-scenes.md)`)
  }
  // a .d.ts says what a module is (a `?raw` import's, say), and isn't a scene
  const code = files.filter((name) => /\.ts$/.test(name) && !/\.d\.ts$/.test(name))
  for (const name of code) {
    if (!yaml.some((other) => stem(other) === stem(name))) {
      throw new Error(
        `${COURSE_SCENE_FOLDER}/${name} has no ${stem(name)}.yaml beside it: each .ts in ${COURSE_SCENE_FOLDER} is a scene, and its ` +
          `description says what slides can name in it (docs/course-scenes.md). Code the scenes share goes in a folder inside ${COURSE_SCENE_FOLDER}.`,
      )
    }
  }
  for (const name of yaml) {
    if (!code.some((other) => stem(other) === stem(name))) {
      throw new Error(`${COURSE_SCENE_FOLDER}/${name} has no ${stem(name)}.ts beside it: a scene's code is beside its description (docs/course-scenes.md)`)
    }
  }
  // the descriptions just checked, and no others
  const texts = Object.fromEntries(yaml.map((name) => [`${COURSE_SCENE_FOLDER}/${name}`, readFileSync(join(dir, name), 'utf8')]))
  return readSceneDescriptions(texts).map((description) => ({ ...description, course: true }))
}

/**
 * the engine's scenes and the course's: a course scene with an engine scene's
 * name takes its place, so an engine update that adds a scene never changes a
 * course's lectures. `replaced` are those names, which the build warns about
 */
export function mergeScenes(engine: SceneDescription[], course: SceneDescription[]): { scenes: SceneDescription[]; replaced: string[] } {
  const names = new Set(course.map((description) => description.name))
  return {
    scenes: [...engine.filter((description) => !names.has(description.name)), ...course],
    replaced: engine.filter((description) => names.has(description.name)).map((description) => description.name),
  }
}

/** where a scene's code is, a path from the disk's root, for an import: beside its description, in the engine's folder or the course's */
export function sceneCodePath(description: SceneDescription, { engineRoot, courseRoot }: { engineRoot: string; courseRoot: string }): string {
  return normalizePath(join(description.course ? courseRoot : engineRoot, description.path.replace(/\.ya?ml$/i, '.ts')))
}

/** the engine's described widgets, checked, by type */
export function engineWidgets(engineRoot: string): WidgetDescription[] {
  return readWidgetDescriptions(yamlFiles(engineRoot, ENGINE_WIDGET_FOLDERS))
}

/** a described widget's builder, beside its description, by path from the engine's folder */
export function widgetBuilderPath(description: WidgetDescription): string {
  return description.path.replace(/\.ya?ml$/i, '.ts')
}

/** code a scene imports as code, with no checks: its own modules, the API, three.js's addons */
const CODE = /\.[mc]?[jt]sx?$/i

/**
 * What is wrong with a file a course's scene imports, or null
 * (docs/course-scenes.md, "Files a scene brings"). The lecture file must hold
 * what the scene needs, as it opens from disk with no way to load a file at
 * run time: so a file comes in as its text (`?raw`) or its bytes as a data:
 * URL (`?inline`), at most 5 MB, as a scene file's model (MODEL_MAX_BYTES);
 * not as an address (`?url`, or a plain import of a file that isn't code) or
 * a worker. `resolved` is the import as Vite resolved it, a path with its
 * query; `importer` the scene's file that imports it, both absolute.
 */
export function sceneImportProblem(resolved: string, importer: string, courseRoot: string): string | null {
  // a module of Vite's own, or of a plugin's
  if (resolved.startsWith('\0')) return null
  const [path, query = ''] = resolved.split('?')
  const asked = new URLSearchParams(query)
  const shown = (file: string) => normalizePath(relative(courseRoot, file))
  const imports = `${shown(importer)} imports ${shown(path)}`
  const how =
    "import it with ?inline (its bytes, as a data: URL, for a model or an image) or ?raw (its text), which the lecture file holds"
  if (asked.has('worker') || asked.has('sharedworker')) {
    return `${imports} as a worker, which a lecture file opened from disk can't start: a scene's code runs in the page (docs/course-scenes.md, "Files a scene brings")`
  }
  if (asked.has('url')) {
    return `${imports} as an address (?url), which a lecture file opened from disk can't load: ${how} (docs/course-scenes.md, "Files a scene brings")`
  }
  const brought = asked.has('raw') || asked.has('inline')
  if (asked.has('raw') && modelFormat(path)) {
    return `${imports} as text (?raw): a model is brought as its bytes, with ?inline, and read with loadModel (docs/course-scenes.md, "Files a scene brings")`
  }
  if (!brought && CODE.test(path)) return null
  if (!brought && !/\.(json|css)$/i.test(path)) {
    return `${imports}, which isn't code, without ?inline or ?raw: ${how} (docs/course-scenes.md, "Files a scene brings")`
  }
  const bytes = statSync(path).size
  if (bytes <= MODEL_MAX_BYTES) return null
  return `${imports}, which is ${megabytes(bytes)} MB: a file a scene brings may be at most ${MODEL_MAX_BYTES / 1e6} MB, as a scene file's model (docs/course-scenes.md, "Files a scene brings")`
}

/**
 * `courseRoot`: the course's folder, whose `lysark/scenes/` has its own scenes;
 * without a course it is the engine's, which has none
 */
export function scenesPlugin({ engineRoot, courseRoot = engineRoot }: { engineRoot: string; courseRoot?: string }): Plugin {
  const { scenes: descriptions, replaced } = mergeScenes(engineScenes(engineRoot), courseScenes(courseRoot))
  const roots = { engineRoot, courseRoot }
  const widgets = engineWidgets(engineRoot)
  // the build's own compiles ask the catalogue from now on (vite-plugin-slides.ts, vite-plugin-lecture.ts),
  // and know the described widgets and the modules' slide keys and widgets
  useScenes(descriptions)
  useWidgetDescriptions(widgets)
  useModules(ENGINE_MODULES.map(({ compile }) => compile))
  const resolved = (id: string) => `\0${id}`

  return {
    name: 'lysark-scenes',

    configResolved(config) {
      // once a build has its logger: a course scene in an engine scene's place
      for (const name of replaced) {
        // the course's description, which is the one with the name now (.yaml or .yml)
        const path = descriptions.find((description) => description.name === name)!.path
        const text = `${path} takes the place of the engine's scene '${name}': slides that name '${name}' run the course's (docs/course-scenes.md)`
        config.logger.warn(text)
        ciWarning(`the course's scene '${name}'`, text)
      }
    },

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
      return [
        ...descriptions.map((d, i) => `import scene${i} from ${JSON.stringify(sceneCodePath(d, roots))}`),
        `export const modules = { ${descriptions.map((d, i) => `${JSON.stringify(d.name)}: scene${i}`).join(', ')} }`,
      ].join('\n')
    },

    configureServer(server) {
      // a description changed, came or went in lysark dev, or a course scene's code
      // came or went: the build's catalogue and these modules are made from them
      // once, so start the dev server afresh. A change in a scene's code is Vite's
      // own: the page loads again
      const folders = [...ENGINE_SCENE_FOLDERS, ...ENGINE_WIDGET_FOLDERS].map((folder) => join(engineRoot, folder))
      const course = join(courseRoot, COURSE_SCENE_FOLDER)
      for (const folder of [...folders, course]) server.watcher.add(normalizePath(folder))
      const inside = (path: string, folder: string) => path.startsWith(`${comparable(folder)}/`)
      const changed = (event: string, file: string) => {
        // a file, not a folder (addDir, unlinkDir), even one named like a description
        if (event !== 'add' && event !== 'change' && event !== 'unlink') return
        const path = comparable(file)
        const yaml = /\.ya?ml$/i.test(path)
        const engine = yaml && folders.some((folder) => inside(path, folder))
        // directly in lysark/scenes: a description, or a scene's code coming or going (a cart.TS
        // too, which courseScenes then says must be cart.ts)
        const own = inside(path, course) && !path.slice(comparable(course).length + 1).includes('/')
        const code = /\.ts$/i.test(path) && !/\.d\.ts$/i.test(path)
        const ours = own && (yaml || (event !== 'change' && code))
        if (engine || ours) void server.restart()
      }
      server.watcher.on('all', changed)
    },
  }
}

/** a file a course's scene brings with ?inline, as the module sceneFilesPlugin makes of it */
const INLINE = '\0lysark-inline:'

/** the data: URL's type, by the file's extension: a model's is how loadModel knows its format */
const INLINE_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.stl': 'model/stl',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/**
 * The files a course's scene brings (docs/course-scenes.md, "Files a scene
 * brings"): each import of the course's scene code is resolved as usual and
 * checked (sceneImportProblem), and one with ?inline is made here, whatever its
 * type, as a module whose default export is the file as a data: URL (Vite
 * would know only images and the like). A model (.glb, .stl) is checked as a
 * scene file's is (src/scene/model-check.ts), so what reaches loadModel reads
 * in the page. Before Vite's own resolver (enforce: 'pre'), which would
 * otherwise answer a relative import first.
 */
export function sceneFilesPlugin({ courseRoot }: { courseRoot: string }): Plugin {
  const courseCode = `${comparable(join(courseRoot, COURSE_SCENE_FOLDER))}/`
  return {
    name: 'lysark-scene-files',
    enforce: 'pre',

    async resolveId(id, importer) {
      if (!importer || !comparable(importer).startsWith(courseCode)) return null
      const target = await this.resolve(id, importer, { skipSelf: true })
      if (!target || target.external) return target
      const from = importer.split('?')[0]
      const problem = sceneImportProblem(target.id, from, courseRoot)
      if (problem) return this.error(problem)
      const [path, query = ''] = target.id.split('?')
      if (!new URLSearchParams(query).has('inline') || CODE.test(path)) return target
      const format = modelFormat(path)
      if (format) {
        const bytes = readFileSync(path)
        const model = await checkModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), format, [], 'file', path)
        if (model) {
          const shown = (file: string) => normalizePath(relative(courseRoot, file))
          return this.error(`${shown(from)} imports ${shown(path)}: ${model} (docs/course-scenes.md, "Files a scene brings")`)
        }
      }
      return `${INLINE}${path}`
    },

    load(id) {
      if (!id.startsWith(INLINE)) return null
      const path = id.slice(INLINE.length)
      this.addWatchFile(path)
      const type = INLINE_TYPES[(path.match(/\.[^./\\]+$/)?.[0] ?? '').toLowerCase()] ?? 'application/octet-stream'
      return `export default ${JSON.stringify(`data:${type};base64,${readFileSync(path).toString('base64')}`)}`
    },
  }
}
