import { normalizePath, type Plugin } from 'vite'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, type Dirent, type Stats } from 'node:fs'
import { join, relative } from 'node:path'
import { megabytes, MODEL_MAX_BYTES, modelFormat } from './src/compiler/model-types'
import { checkModel } from './src/scene/model-check'
import { readSceneDescriptions, type SceneDescription } from './src/compiler/scene-descriptions'
import { comparable } from './vite-plugin-course'
import { ciWarning } from './scripts/ci-note.mjs'
import { useScenes } from './src/scenes/catalogue'
import { useModules, type CompileModule } from './src/compiler/modules'
import { readWidgetDescriptions, useWidgetDescriptions, widgetDescriptions, type WidgetDescription } from './src/compiler/widget-descriptions'
import { ENGINE_CODE_WIDGET_TYPES } from './src/compiler/compile-slides'
import { readScriptDescriptions, useScriptDescriptions, type ScriptDescription } from './src/compiler/script-descriptions'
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
 * And the described widgets (docs/widgets.md): each has its description
 * beside its builder (`src/overlay/widgets/plot.yaml` beside `plot.ts`). This
 * reads the engine's and the course's own, `lysark/widgets/`
 * (docs/course-widgets.md), a course's in the place of the engine's of its
 * type, tells the build's compiler how to check them,
 * and gives `virtual:lysark-widget-descriptions`, the descriptions, for the
 * editor runtime and the tests, and `virtual:lysark-widgets`, every builder by
 * type, for the editor runtime. A lecture's own file imports only the builders
 * of the widgets its slides have (vite-plugin-lecture.ts).
 *
 * And a course's scripts (docs/course-scripts.md), `lysark/scripts/`, each its
 * code with its description beside it: this tells the build's compiler how to
 * check a slide's `script:`, and gives `virtual:lysark-script-descriptions`,
 * the descriptions, for the editor runtime and the tests, and
 * `virtual:lysark-scripts`, every script by name with the joints it drives, for
 * the editor runtime. A lecture's own file imports only the scripts its slides
 * run. The engine has no scripts of its own.
 */

/** the folders of the engine's scenes, from its folder */
export const ENGINE_SCENE_FOLDERS = ['src/scenes', 'src/robotics/scenes']

export const DESCRIPTIONS_MODULE = 'virtual:lysark-scene-descriptions'
export const SCENES_MODULE = 'virtual:lysark-scenes'

/** the folders of the engine's described widgets, from its folder */
export const ENGINE_WIDGET_FOLDERS = ['src/overlay/widgets']

export const WIDGET_DESCRIPTIONS_MODULE = 'virtual:lysark-widget-descriptions'
export const WIDGETS_MODULE = 'virtual:lysark-widgets'

export const SCRIPT_DESCRIPTIONS_MODULE = 'virtual:lysark-script-descriptions'
export const SCRIPTS_MODULE = 'virtual:lysark-scripts'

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
 * `trajectory:`, or a curve, a path, …), but for a type a course's widget took
 * (docs/course-widgets.md), which is the course's. A lecture's file carries
 * only these (vite-plugin-lecture.ts)
 */
export function modulesUsedBy(slides: readonly CompiledSlide[]): (typeof ENGINE_MODULES)[number][] {
  const taken = new Set(widgetDescriptions().flatMap((description) => (description.course ? [description.type] : [])))
  return ENGINE_MODULES.filter(({ compile }) =>
    slides.some(
      (slide) =>
        (compile.slideKeys ?? []).some((key) => (slide as unknown as Record<string, unknown>)[key.name] !== undefined) ||
        slide.widgets.some((widget) => !taken.has(widget.type) && (compile.widgets ?? []).some((checker) => checker.type === widget.type)),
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

/** a course's own widgets, from its folder: each `<name>.ts` there with its `<name>.yaml` (docs/course-widgets.md) */
export const COURSE_WIDGET_FOLDER = 'lysark/widgets'

/** a course's own scripts, from its folder: each `<name>.ts` there with its `<name>.yaml` (docs/course-scripts.md) */
export const COURSE_SCRIPT_FOLDER = 'lysark/scripts'

/**
 * the folders of a course's code: what each `.ts` directly in it is, which is
 * also whose code it is (CodeKind), what its description says, and its doc.
 * Everything that knows the folders reads them here (courseFolderDescriptions,
 * the dev server's restart, coursePlaces), so a folder can't be half there
 */
const COURSE_FOLDERS = {
  [COURSE_SCENE_FOLDER]: { what: 'scene', says: 'what slides can name in it', doc: 'docs/course-scenes.md' },
  [COURSE_WIDGET_FOLDER]: { what: 'widget', says: 'what slides may write in it', doc: 'docs/course-widgets.md' },
  [COURSE_SCRIPT_FOLDER]: { what: 'script', says: 'the joints it drives and the settings slides may give it', doc: 'docs/course-scripts.md' },
} as const

/** the course's code folders, from its folder: lysark/scenes, lysark/widgets, lysark/scripts */
const COURSE_FOLDER_NAMES = Object.keys(COURSE_FOLDERS) as (keyof typeof COURSE_FOLDERS)[]

/**
 * the descriptions' text in one of a course's code folders (lysark/scenes,
 * lysark/widgets, lysark/scripts), by path from the course's folder; none
 * without the folder. Every `.ts` directly in it is one (a scene, a widget, a
 * script), and has its description beside it, as each description has its
 * code: code they share goes in a folder of its own inside it
 */
function courseFolderDescriptions(courseRoot: string, folder: keyof typeof COURSE_FOLDERS): Record<string, string> {
  const { what, says, doc } = COURSE_FOLDERS[folder]
  const dir = join(courseRoot, folder)
  if (!existsSync(dir)) return {}
  // the files directly in it, a link counting as what it links to, as reading it and Vite's import
  // do (one that links to nothing, or one of a loop of links, ELOOP, is missing). A folder is never
  // one, whatever its name: it has code they share
  const isFile = (path: string) => {
    try {
      return statSync(path).isFile()
    } catch {
      return false
    }
  }
  const files = readdirSync(dir)
    .filter((name) => isFile(join(dir, name)))
    .sort()
  const stem = (name: string) => name.replace(/\.(ya?ml|ts)$/i, '')
  const yaml = files.filter((name) => /\.ya?ml$/i.test(name))
  // its code is imported as `<name>.ts` (sceneCodePath, widgetCodePath, scriptCodePath), which on Linux isn't cart.TS
  const upper = files.find((name) => /\.ts$/i.test(name) && !/\.ts$/.test(name))
  if (upper) {
    throw new Error(`${folder}/${upper}: a ${what}'s code ends in .ts, in lower case (${doc})`)
  }
  // a .d.ts says what a module is (a `?raw` import's, say), and isn't one
  const code = files.filter((name) => /\.ts$/.test(name) && !/\.d\.ts$/.test(name))
  for (const name of code) {
    if (!yaml.some((other) => stem(other) === stem(name))) {
      throw new Error(
        `${folder}/${name} has no ${stem(name)}.yaml beside it: each .ts in ${folder} is a ${what}, and its ` +
          `description says ${says} (${doc}). Code the ${what}s share goes in a folder inside ${folder}.`,
      )
    }
  }
  for (const name of yaml) {
    if (!code.some((other) => stem(other) === stem(name))) {
      throw new Error(`${folder}/${name} has no ${stem(name)}.ts beside it: a ${what}'s code is beside its description (${doc})`)
    }
  }
  // the descriptions just checked, and no others
  return Object.fromEntries(yaml.map((name) => [`${folder}/${name}`, readFileSync(join(dir, name), 'utf8')]))
}

/**
 * a course's own scenes, from their descriptions in `lysark/scenes/`, checked;
 * none without the folder. Every `.ts` directly in it is a scene, and has its
 * description beside it, as each description has its code: code the scenes
 * share goes in a folder of its own inside it
 */
export function courseScenes(courseRoot: string): SceneDescription[] {
  return readSceneDescriptions(courseFolderDescriptions(courseRoot, COURSE_SCENE_FOLDER)).map((description) => ({ ...description, course: true }))
}

/**
 * a course's own widgets, from their descriptions in `lysark/widgets/`,
 * checked; none without the folder. As a course's scenes: every `.ts` directly
 * in it is a widget's builder, with its description beside it
 */
export function courseWidgets(courseRoot: string): WidgetDescription[] {
  return readWidgetDescriptions(courseFolderDescriptions(courseRoot, COURSE_WIDGET_FOLDER)).map((description) => ({ ...description, course: true }))
}

/**
 * a course's scripts, from their descriptions in `lysark/scripts/`, checked;
 * none without the folder. As a course's scenes: every `.ts` directly in it is
 * a script, with its description beside it. Every script is a course's: the
 * engine has none, so none takes another's place
 */
export function courseScripts(courseRoot: string): ScriptDescription[] {
  return readScriptDescriptions(courseFolderDescriptions(courseRoot, COURSE_SCRIPT_FOLDER))
}

/** where a course's script's code is, a path from the disk's root, for an import: beside its description */
export function scriptCodePath(description: ScriptDescription, courseRoot: string): string {
  return normalizePath(join(courseRoot, description.path.replace(/\.ya?ml$/i, '.ts')))
}

/**
 * imports of these scripts' code, as script0, script1, …, and the object that gives them by name,
 * each with the joints it drives: `{ "sway": { script: script0, drives: ["x"] } }`.
 * `virtual:lysark-scripts` has every script, a lecture's file the ones its slides run
 * (vite-plugin-lecture.ts). The joints come as data, as the page never reads a description: the
 * compiler's YAML reader stays out of it (src/compiler/stays-out.test.ts)
 */
export function scriptImports(scripts: readonly ScriptDescription[], courseRoot: string): { imports: string[]; entries: string } {
  return {
    imports: scripts.map((d, i) => `import script${i} from ${JSON.stringify(scriptCodePath(d, courseRoot))}`),
    entries: `{ ${scripts.map((d, i) => `${JSON.stringify(d.name)}: { script: script${i}, drives: ${JSON.stringify(d.drives)} }`).join(', ')} }`,
  }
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

/**
 * the widget types whose check is code: the engine's slider, and each engine
 * module's (robotics' six). A course's widget of one of these types takes its
 * place too (mergeWidgets)
 */
export function engineCodeWidgetTypes(): string[] {
  return [...ENGINE_CODE_WIDGET_TYPES, ...ENGINE_MODULES.flatMap(({ compile }) => (compile.widgets ?? []).map((checker) => checker.type))]
}

/**
 * the engine's described widgets and the course's: a course's widget with the
 * type of one of the engine's takes its place, as a course's scene does
 * (mergeScenes), so an engine update that adds a widget type never changes a
 * course's lectures. That holds for a type whose check is code (`codeTypes`,
 * engineCodeWidgetTypes) too: the compiler and the page drop the engine's
 * check and builder for it (compile-slides.ts, main.ts). `replaced` are those
 * types, which the build warns about
 */
export function mergeWidgets(
  engine: WidgetDescription[],
  course: WidgetDescription[],
  codeTypes: readonly string[] = engineCodeWidgetTypes(),
): { widgets: WidgetDescription[]; replaced: string[] } {
  const types = new Set(course.map((description) => description.type))
  const engineTypes = [...engine.map((description) => description.type), ...codeTypes]
  return {
    widgets: [...engine.filter((description) => !types.has(description.type)), ...course],
    replaced: engineTypes.filter((type) => types.has(type)),
  }
}

/** where a described widget's builder is, a path from the disk's root, for an import: beside its description, in the engine's folder or the course's */
export function widgetCodePath(description: WidgetDescription, { engineRoot, courseRoot }: { engineRoot: string; courseRoot: string }): string {
  return normalizePath(join(description.course ? courseRoot : engineRoot, description.path.replace(/\.ya?ml$/i, '.ts')))
}

/** code a scene imports as code, with no checks: its own modules, the API, three.js's addons */
const CODE = /\.[mc]?[jt]sx?$/i

/** an import from an address on the network (`https://…`, `//…`) */
const NETWORK = /^([a-z][a-z\d+.-]*:)?\/\//i

/**
 * whose code a course's file is: a scene's (lysark/scenes), a widget's
 * (lysark/widgets) or a script's (lysark/scripts), and the code each imports
 */
export type CodeKind = (typeof COURSE_FOLDERS)[keyof typeof COURSE_FOLDERS]['what']

/** where a message about a file a course's code brings points: "(docs/course-widgets.md, "Files a widget brings")" */
const see = (kind: CodeKind) => {
  const { doc } = Object.values(COURSE_FOLDERS).find(({ what }) => what === kind)!
  return `(${doc}, "Files a ${kind} brings")`
}

/**
 * What is wrong with a file a course's scene imports, or null
 * (docs/course-scenes.md, "Files a scene brings"). A scene brings a file one
 * way, the same in lysark dev, the editor and the lecture file: as its text
 * (`?raw`, for a text file) or its bytes as a data: URL (`?inline`), at most
 * 5 MB, as a scene file's model (MODEL_MAX_BYTES). Not as an address (`?url`,
 * or a plain import of a file that isn't code), which is the dev server's in
 * lysark dev and a data: URL in the lecture file (and in the editor for a
 * file in lysark/ or an image), so the scene would run one way in dev and
 * another in the lecture file, and which loadModel reads only as a data: URL;
 * not as a worker, which a lecture file opened from disk can't start; and not
 * as a stylesheet, whose rules would hold on every slide. `resolved` is the import as Vite resolved it, a path with its
 * query; `importer` the scene's file that imports it, both absolute; `shown`
 * names a file as the course has it, from its folder. A widget's code and a
 * script's bring files the same way (`kind`, docs/course-widgets.md,
 * docs/course-scripts.md).
 */
export function sceneImportProblem(resolved: string, importer: string, shown: (file: string) => string, kind: CodeKind = 'scene'): string | null {
  // a module of Vite's own, or of a plugin's
  if (resolved.startsWith('\0')) return null
  const [path, query = ''] = resolved.split('?')
  const asked = new URLSearchParams(query)
  const imports = `${shown(importer)} imports ${shown(path)}`
  const how = 'import it with ?inline (its bytes, as a data: URL, for a model or an image) or ?raw (its text)'
  if (asked.has('worker') || asked.has('sharedworker')) {
    return `${imports} as a worker, which a lecture file opened from disk can't start: a ${kind}'s code runs in the page ${see(kind)}`
  }
  if (asked.has('url')) {
    return (
      `${imports} as an address (?url), which is the dev server's in lysark dev and a data: URL in the lecture file, so the ` +
      `${kind} would run one way in dev and another in the lecture file (loadModel reads only a data: URL): ${how} ${see(kind)}`
    )
  }
  const brought = asked.has('raw') || asked.has('inline')
  if (asked.has('raw') && modelFormat(path)) {
    return `${imports} as text (?raw): a model is brought as its bytes, with ?inline, and read with loadModel ${see(kind)}`
  }
  if (!brought && CODE.test(path)) return null
  if (!brought && /\.css$/i.test(path)) {
    return (
      `${imports}, a stylesheet, whose rules would hold on every slide of the lecture, not only the ${kind}'s, and whose files ` +
      `no check sees: a course's own styles go in lysark/custom.css (docs/course-files.md), or a ${kind} sets its elements' style itself`
    )
  }
  if (!brought && !/\.json$/i.test(path)) {
    return (
      `${imports}, which isn't code, without ?inline or ?raw: Vite makes such a file the dev server's address in lysark dev ` +
      `and a data: URL in the lecture file, or doesn't read it at all: ${how} ${see(kind)}`
    )
  }
  const bytes = statSync(path).size
  if (bytes > MODEL_MAX_BYTES) {
    return `${imports}, which is ${megabytes(bytes)} MB: a file a ${kind} brings may be at most ${MODEL_MAX_BYTES / 1e6} MB, as a scene file's model ${see(kind)}`
  }
  // Vite reads it as UTF-8, which would break a binary file's bytes, and text in another
  // encoding: UTF-16, as Windows PowerShell 5.1's > and Out-File write, or Windows-1252
  if (asked.has('raw')) {
    const bytes = readFileSync(path)
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)
      return (
        `${imports} as text (?raw), but it ${utf16 ? 'is UTF-16 text (as Windows PowerShell writes it)' : "isn't UTF-8"}, ` +
        `and Vite reads ?raw as UTF-8: save a text file (a URDF, an OBJ, an SVG) as UTF-8, or bring a binary file with ?inline ` +
        `and take its bytes from the data: URL ${see(kind)}`
      )
    }
  }
  return null
}

/** an ESTree node, as this.parse gives it */
type Node = { type: string; [key: string]: unknown }

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'

/** the names the page's global object goes by */
const GLOBALS = new Set(['self', 'window', 'globalThis'])

/**
 * every name a program binds, in any scope: what it imports, declares (a
 * class, a function, a variable) or takes as a parameter. A name bound
 * anywhere counts as bound everywhere, which can only miss a worker, never
 * refuse a file's own class
 */
function boundNames(program: Node): Set<string> {
  const names = new Set<string>()
  const bind = (pattern: unknown): void => {
    if (!isNode(pattern)) return
    if (pattern.type === 'Identifier') names.add(pattern.name as string)
    else if (pattern.type === 'ObjectPattern') for (const property of pattern.properties as Node[]) bind(property.type === 'RestElement' ? property.argument : property.value)
    else if (pattern.type === 'ArrayPattern') for (const element of pattern.elements as unknown[]) bind(element)
    else if (pattern.type === 'RestElement') bind(pattern.argument)
    else if (pattern.type === 'AssignmentPattern') bind(pattern.left)
  }
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(visit)
    if (!isNode(value)) return
    if (/^Import(Default|Namespace)?Specifier$/.test(value.type)) bind(value.local)
    if (/^(Class|Function)(Declaration|Expression)$/.test(value.type)) bind(value.id)
    if (value.type === 'VariableDeclarator') bind(value.id)
    if (/Function/.test(value.type) && Array.isArray(value.params)) for (const param of value.params) bind(param)
    if (value.type === 'CatchClause') bind(value.param)
    for (const [key, child] of Object.entries(value)) if (key !== 'type' && typeof child === 'object' && child !== null) visit(child)
  }
  visit(program)
  return names
}

/** a member's name, `url` in `import.meta.url` or `Worker` in `self.Worker` */
function memberName(node: Node): string | undefined {
  const property = node.property as Node
  if (!node.computed && property.type === 'Identifier') return property.name as string
  if (property.type === 'Literal' && typeof property.value === 'string') return property.value
  return undefined
}

/**
 * What in a course's scene code, as JavaScript, asks for a file as it runs,
 * or null (docs/course-scenes.md, "Files a scene brings"). import.meta.url
 * makes a file's address (Vite brings the file it names with no check); a
 * worker (the page's own Worker, not a class of the file's) loads its code
 * from a file of its own; import() loads code as the scene runs in lysark
 * dev, while the lecture file holds a named one's code from the start and
 * can't load one whose name is computed (spec §9); and an import from the
 * network, which lysark dev loads, needs the network. Each is said as what
 * follows the file's name.
 */
export function sceneCodeProblem(program: Node, kind: CodeKind = 'scene'): string | null {
  const how = 'import the file with ?inline (its bytes, as a data: URL) or ?raw (its text)'
  const bound = boundNames(program)
  // the page's own: a Worker the file names itself (a class, an import) is its own, and so is a self it declares
  const page = (name: string | undefined) => name !== undefined && !bound.has(name)
  const check = (node: Node): string | null => {
    if (node.type === 'MemberExpression' && isNode(node.object) && node.object.type === 'MetaProperty' && memberName(node) === 'url') {
      return `uses import.meta.url, a file's address, which is the dev server's in lysark dev and a data: URL in the lecture file, and never checked: ${how}`
    }
    if (node.type === 'NewExpression' && isNode(node.callee)) {
      const callee = node.callee
      const object = callee.object as Node | undefined
      // Worker, or self.Worker, window.Worker, globalThis.Worker: not a library's, whose files the build makes beside the page
      const name =
        callee.type === 'Identifier' && page(callee.name as string)
          ? (callee.name as string)
          : callee.type === 'MemberExpression' && isNode(object) && object.type === 'Identifier' && GLOBALS.has(object.name as string) && page(object.name as string)
            ? memberName(callee)
            : undefined
      if (name === 'Worker' || name === 'SharedWorker') {
        return `starts a worker (new ${name}), which loads its code from a file of its own, and a lecture file opened from disk can't start one: a ${kind}'s code runs in the page`
      }
    }
    if (node.type === 'ImportExpression') {
      return (
        'imports code as it runs (import()), which runs one way in lysark dev and another in the lecture file: there the build ' +
        "puts a named file's code in the page, to run as it opens, and one whose name is computed can't be loaded from disk: " +
        'import it at the top, with import … from'
      )
    }
    const source = node.source
    if (/^(Import|ExportNamed|ExportAll)Declaration$/.test(node.type) && isNode(source) && typeof source.value === 'string' && NETWORK.test(source.value)) {
      return `imports ${source.value}, an address on the network, which a lecture file opened without one can't load: install the package in the course and import it by name`
    }
    return null
  }
  const visit = (value: unknown): string | null => {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = visit(item)
        if (found) return found
      }
      return null
    }
    if (!isNode(value)) return null
    const found = check(value)
    if (found) return found
    for (const [key, child] of Object.entries(value)) {
      if (key === 'type' || typeof child !== 'object' || child === null) continue
      const deeper = visit(child)
      if (deeper) return deeper
    }
    return null
  }
  return visit(program)
}

/**
 * `courseRoot`: the course's folder, whose `lysark/scenes/` has its own scenes;
 * without a course it is the engine's, which has none
 */
export function scenesPlugin({ engineRoot, courseRoot = engineRoot }: { engineRoot: string; courseRoot?: string }): Plugin {
  const { scenes: descriptions, replaced } = mergeScenes(engineScenes(engineRoot), courseScenes(courseRoot))
  const roots = { engineRoot, courseRoot }
  // the engine's described widgets and the course's own (docs/course-widgets.md)
  const { widgets, replaced: replacedWidgets } = mergeWidgets(engineWidgets(engineRoot), courseWidgets(courseRoot))
  // the course's scripts (docs/course-scripts.md)
  const scripts = courseScripts(courseRoot)
  // the build's own compiles ask the catalogue from now on (vite-plugin-slides.ts, vite-plugin-lecture.ts),
  // and know the described widgets, the course's scripts and the modules' slide keys and widgets
  useScenes(descriptions)
  useWidgetDescriptions(widgets)
  useScriptDescriptions(scripts)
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
      // and a course's widget in the place of an engine widget type, described (plot) or checked by code (slider, robotics' six)
      for (const type of replacedWidgets) {
        const path = widgets.find((description) => description.type === type)!.path
        const text = `${path} takes the place of the engine's widget '${type}': slides with a '${type}' widget get the course's (docs/course-widgets.md)`
        config.logger.warn(text)
        ciWarning(`the course's widget '${type}'`, text)
      }
    },

    resolveId(id) {
      const ids = [
        DESCRIPTIONS_MODULE,
        SCENES_MODULE,
        WIDGET_DESCRIPTIONS_MODULE,
        WIDGETS_MODULE,
        SCRIPT_DESCRIPTIONS_MODULE,
        SCRIPTS_MODULE,
        MODULES_RUNTIME,
        MODULES_COMPILE,
        MODULES_EDITOR,
      ]
      return ids.includes(id) ? resolved(id) : null
    },

    load(id) {
      if (id === resolved(DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(descriptions)}`
      if (id === resolved(WIDGET_DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(widgets)}`
      if (id === resolved(WIDGETS_MODULE)) {
        const builder = (d: WidgetDescription) => JSON.stringify(widgetCodePath(d, roots))
        return [
          ...widgets.map((d, i) => `import widget${i} from ${builder(d)}`),
          `export const widgets = { ${widgets.map((d, i) => `${JSON.stringify(d.type)}: widget${i}`).join(', ')} }`,
        ].join('\n')
      }
      if (id === resolved(SCRIPT_DESCRIPTIONS_MODULE)) return `export const descriptions = ${JSON.stringify(scripts)}`
      if (id === resolved(SCRIPTS_MODULE)) {
        const { imports, entries } = scriptImports(scripts, courseRoot)
        return [...imports, `export const scripts = ${entries}`].join('\n')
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
      const courseFolders = COURSE_FOLDER_NAMES.map((folder) => join(courseRoot, folder))
      for (const folder of [...folders, ...courseFolders]) server.watcher.add(normalizePath(folder))
      const inside = (path: string, folder: string) => path.startsWith(`${comparable(folder)}/`)
      const changed = (event: string, file: string) => {
        // a file, not a folder (addDir, unlinkDir), even one named like a description
        if (event !== 'add' && event !== 'change' && event !== 'unlink') return
        const path = comparable(file)
        const yaml = /\.ya?ml$/i.test(path)
        const engine = yaml && folders.some((folder) => inside(path, folder))
        // directly in lysark/scenes, lysark/widgets or lysark/scripts: a description, or a scene's,
        // widget's or script's code coming or going (a cart.TS too, which courseScenes then says must be cart.ts)
        const own = courseFolders.some((course) => inside(path, course) && !path.slice(comparable(course).length + 1).includes('/'))
        const code = /\.ts$/i.test(path) && !/\.d\.ts$/i.test(path)
        const ours = own && (yaml || (event !== 'change' && code))
        if (engine || ours) void server.restart()
      }
      server.watcher.on('all', changed)
    },
  }
}

/** a place a course's code is at, as Vite's ids name it (comparable), and as the course has it */
interface Place {
  id: string
  path: string
  /** in lysark/scenes, whose code is a scene's, lysark/widgets, a widget's, or lysark/scripts, a script's */
  kind?: CodeKind
  /** a file, not a folder */
  file: boolean
}

/**
 * Where a course's code is: its folder, `lysark/scenes/`, `lysark/widgets/`
 * and `lysark/scripts/`, and each link in the course at any depth (but in
 * node_modules or a folder whose name starts with a dot), each as given and
 * as it really is. Vite's ids are real paths, so a course reached through a
 * link (a Windows junction, a short 8.3 name) or a link in it, which counts as
 * what it links to (courseScenes), would otherwise match nothing. The longest
 * first, so a file is in the place nearest it.
 */
function coursePlaces(courseRoot: string): Place[] {
  const folders: [string, CodeKind][] = COURSE_FOLDER_NAMES.map((folder) => [comparable(join(courseRoot, folder)), COURSE_FOLDERS[folder].what])
  const places: Place[] = []
  const real = (path: string) => {
    try {
      return realpathSync.native(path)
    } catch {
      // not there: as given
      return path
    }
  }
  // the folders as given and as they really are, for a link's target is a real path
  for (const [folder, kind] of [...folders]) {
    const really = comparable(real(folder))
    if (really !== folder) folders.push([really, kind])
  }
  const kindAt = (path: string) => folders.find(([folder]) => comparable(path) === folder || comparable(path).startsWith(`${folder}/`))?.[1]
  // a link's place is whose code it is where it leads, or else where it is: a link elsewhere in the
  // course to a widget's file, or to a folder in lysark/widgets, is a widget's, as the file is,
  // also from inside lysark/scenes; one in lysark/widgets that leads out of both is a widget's
  const add = (path: string, file: boolean) => {
    const kind = kindAt(real(path)) ?? kindAt(path)
    for (const id of new Set([comparable(path), comparable(real(path))])) places.push({ id, path: normalizePath(path), kind, file })
  }
  add(courseRoot, false)
  for (const folder of COURSE_FOLDER_NAMES) add(join(courseRoot, folder), false)
  // each folder once, by what it really is: a link back into the course, or a loop, ends
  const seen = new Set<string>()
  const walk = (dir: string) => {
    const id = comparable(real(dir))
    if (seen.has(id)) return
    seen.add(id)
    let entries: Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const path = join(dir, entry.name)
      // a symbolic link, or a Windows junction, which Node says is one too
      if (entry.isSymbolicLink()) {
        // what it links to: one to nothing, one of a loop of links (ELOOP) or one that can't be read is no place of the course's
        let kind: Stats
        try {
          kind = statSync(path)
        } catch {
          continue
        }
        add(path, kind.isFile())
        if (kind.isDirectory()) walk(path)
      } else if (entry.isDirectory()) walk(path)
    }
  }
  walk(courseRoot)
  return places.sort((a, b) => b.id.length - a.id.length)
}

/** a file a course's scene brings with ?inline, as the module sceneFilesPlugin makes of it: its path between these */
const INLINE = '\0lysark-inline:'
/** the end of its id, which no plugin that goes by a file's ending (Vite's JSON or CSS, the slides') takes */
const INLINE_END = '.lysark.js'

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
 * The files a course's scene or widget brings, and what its code asks for as
 * it runs (docs/course-scenes.md, "Files a scene brings";
 * docs/course-widgets.md, "Files a widget brings"). Scene code is the code in
 * the course's `lysark/scenes/`, widget code that in `lysark/widgets/`, and
 * either is the course's own code it imports too, wherever it is in the course
 * (not a package, not the engine), as Vite resolves a module before it
 * resolves that module's imports. Code in lysark/scenes or lysark/widgets is
 * its folder's, whoever imports it, and the course's other code the first's
 * to import it.
 *
 * The first plugin, before Vite's own resolver (enforce: 'pre'), which would
 * otherwise answer a relative import first: each import of scene code is
 * resolved as usual and checked (sceneImportProblem), and one with ?inline is
 * made here, whatever its type, as a module whose default export is the file
 * as a data: URL (Vite would know only images and the like). A model (.glb,
 * .stl) is checked as a scene file's is (src/scene/model-check.ts), as a
 * model a scene brings (its look its code's), so what reaches loadModel reads
 * in the page. The second, after Vite has made the code JavaScript and before
 * it turns import.meta.url and workers into files, checks the code itself
 * (sceneCodeProblem).
 */
export function sceneFilesPlugin({ courseRoot }: { courseRoot: string }): Plugin[] {
  const places = coursePlaces(courseRoot)
  const at = (id: string) => places.find((place) => (place.file ? id === place.id : id === place.id || id.startsWith(`${place.id}/`)))
  /** a file as the course has it, from its folder */
  const shown = (file: string) => {
    const id = comparable(file)
    const place = at(id)
    const normal = normalizePath(file.split('?')[0])
    const path = place ? place.path + (normal.length === id.length ? normal : id).slice(place.id.length) : normal
    return normalizePath(relative(courseRoot, path))
  }
  /** the course's own code outside lysark/scenes and lysark/widgets that scene or widget code imports, by id, with whose it counts as: the first to import it */
  const reached = new Map<string, CodeKind>()
  /** whose code a file is, a scene's or a widget's (in their folders, or imported by their code), or undefined: none of the course's checks */
  const codeKind = (file: string): CodeKind | undefined => {
    const id = comparable(file)
    return at(id)?.kind ?? reached.get(id)
  }
  const ownCode = (file: string) => {
    const id = comparable(file)
    return at(id) !== undefined && !id.includes('/node_modules/')
  }
  /**
   * the files scene code brings (?inline, ?raw), each with the scene file that
   * imports it: checked again each time it is loaded, as lysark dev loads one
   * again when it changes without resolving its import again. Load serves only
   * the ?inline ones, and no other file
   */
  const inlined = new Map<string, string>()
  const raw = new Map<string, string>()
  /**
   * the files brought (?inline, ?raw), and the course's code too large to
   * import, that were refused as they loaded, or as their import was
   * resolved, by comparable path: Vite records a file a load watches only when
   * the load ends well, and links a file only once its import resolves, so no
   * module of lysark dev's is such a file, and a change to it would load
   * nothing again (configureServer, below)
   */
  const refused = new Set<string>()
  /**
   * the scene code Vite has begun to make, by comparable path: one whose first
   * making failed (an import refused, a check, a syntax error) Vite never
   * analysed, and its update stops there, so a change to it would load nothing
   * again either (configureServer, below)
   */
  const tried = new Set<string>()
  /** what is wrong with a file scene or widget code brings with ?inline, as it is now: sceneImportProblem's, and a model's as a scene file's */
  const inlineProblem = async (path: string, from: string) => {
    const kind = codeKind(from) ?? 'scene'
    const problem = sceneImportProblem(`${path}?inline`, from, shown, kind)
    if (problem) return problem
    const format = modelFormat(path)
    if (!format) return null
    const bytes = readFileSync(path)
    const model = await checkModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), format, [], 'brought')
    return model ? `${shown(from)} imports ${shown(path)}: ${model} ${see(kind)}` : null
  }

  return [
    {
      name: 'lysark-scene-files',
      enforce: 'pre',

      async resolveId(id, importer) {
        if (!importer) return null
        const [from, query = ''] = importer.split('?')
        // only code imports: not a file brought as text or bytes, or as an address, whose module Vite made (in lysark
        // dev, its ?raw module asks for the file it watches, which isn't an import of the scene's)
        const made = new URLSearchParams(query)
        if (!CODE.test(from) || made.has('raw') || made.has('inline') || made.has('url')) return null
        const kind = codeKind(from)
        if (!kind) return null
        const target = await this.resolve(id, importer, { skipSelf: true })
        if (!target) return target
        if (target.external || NETWORK.test(id)) {
          return this.error(
            `${shown(from)} imports ${id}, which isn't in the lecture file (an address on the network, say), and a lecture file opened ` +
              `without a network can't load it: install the package in the course and import it by name, or bring a file with ?inline ` +
              `or ?raw ${see(kind)}`,
          )
        }
        // a model brought with ?inline is checked as load serves it, below
        const [path, asks = ''] = target.id.split('?')
        const asked = new URLSearchParams(asks)
        const problem = sceneImportProblem(target.id, from, shown, kind)
        if (problem) {
          if (asked.has('raw') || asked.has('inline')) {
            refused.add(comparable(path))
            this.addWatchFile(path)
          }
          return this.error(problem)
        }
        if (asked.has('raw')) raw.set(path, from)
        if (!asked.has('inline')) {
          // the course's own code, whose imports are a scene's (or a widget's) too, and which counts as a file it brings
          if (CODE.test(path) && !asked.has('raw') && ownCode(path)) {
            const bytes = statSync(path, { throwIfNoEntry: false })?.size ?? 0
            if (bytes > MODEL_MAX_BYTES) {
              // no module is it, so lysark dev loads the page again itself once it changes (configureServer)
              refused.add(comparable(path))
              this.addWatchFile(path)
              return this.error(
                `${shown(from)} imports ${shown(path)}, which is ${megabytes(bytes)} MB: a file of the course's a ${kind} imports, ` +
                  `its code too, may be at most ${MODEL_MAX_BYTES / 1e6} MB, as a scene file's model ${see(kind)}`,
              )
            }
            if (!reached.has(comparable(path))) reached.set(comparable(path), kind)
          }
          return target
        }
        // any file, code too: its bytes, which never run
        inlined.set(path, from)
        return `${INLINE}${path}${INLINE_END}`
      },

      async load(id) {
        if (!id.startsWith(INLINE) || !id.endsWith(INLINE_END)) return null
        const path = id.slice(INLINE.length, -INLINE_END.length)
        // only what an import of scene or widget code asked for: not a file anyone names in an address to lysark dev
        const from = inlined.get(path)
        if (from === undefined) return null
        this.addWatchFile(path)
        const problem = await inlineProblem(path, from)
        if (problem) {
          refused.add(comparable(path))
          return this.error(problem)
        }
        const type = INLINE_TYPES[(path.match(/\.[^./\\]+$/)?.[0] ?? '').toLowerCase()] ?? 'application/octet-stream'
        return `export default ${JSON.stringify(`data:${type};base64,${readFileSync(path).toString('base64')}`)}`
      },

      // before Vite's own transforms (esbuild, import analysis) and the checks, which may stop it
      transform(_code, id) {
        const [path, query = ''] = id.split('?')
        const asked = new URLSearchParams(query)
        if (id.startsWith('\0') || !CODE.test(path) || asked.has('raw') || asked.has('inline') || asked.has('url')) return null
        if (codeKind(path)) tried.add(comparable(path))
        return null
      },

      configureServer(server) {
        // a file refused before any module was it, or scene code Vite never analysed, changed, came or
        // went: load the page again, which makes and checks it again. One Vite has analysed is Vite's own
        // to reload (its update stops at a module it hasn't: "not analyzed")
        const changed = (file: string) => {
          const id = comparable(file)
          const wasRefused = refused.delete(id)
          if (!wasRefused && !tried.has(id)) return
          const modules = server.environments.client.moduleGraph.getModulesByFile(normalizePath(file)) ?? new Set()
          if ([...modules].some((module) => module.isSelfAccepting !== undefined)) return
          server.ws.send({ type: 'full-reload' })
        }
        for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, changed)
      },
    },
    {
      name: 'lysark-scene-code',

      transform(code, id) {
        const [path, query = ''] = id.split('?')
        const asked = new URLSearchParams(query)
        // a file brought as text, checked again as Vite loads it again (lysark dev, after a change)
        const from = asked.has('raw') ? raw.get(path) : undefined
        if (from !== undefined) {
          const problem = sceneImportProblem(`${path}?raw`, from, shown, codeKind(from) ?? 'scene')
          if (problem) this.error(problem)
          return null
        }
        if (id.startsWith('\0') || !CODE.test(path) || asked.has('raw') || asked.has('inline') || asked.has('url')) return null
        const kind = codeKind(path)
        if (!kind) return null
        // the scene's (or widget's) own file, which the lecture imports, not scene code, and code that grew in lysark dev
        const bytes = statSync(path, { throwIfNoEntry: false })?.size ?? 0
        if (bytes > MODEL_MAX_BYTES) {
          this.error(
            `${shown(path)} is ${megabytes(bytes)} MB: the course's code a ${kind} runs, the ${kind}'s own file too, may be at most ` +
              `${MODEL_MAX_BYTES / 1e6} MB, as a scene file's model ${see(kind)}`,
          )
        }
        const problem = sceneCodeProblem(this.parse(code) as unknown as Node, kind)
        if (problem) this.error(`${shown(path)} ${problem} ${see(kind)}`)
        return null
      },
    },
  ]
}
