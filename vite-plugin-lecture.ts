import { normalizePath, type Plugin, type ViteDevServer } from 'vite'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { compileLecture } from './src/compiler/compile-slides'
import { sceneDescription, sceneNames } from './src/scenes/catalogue'
import { lectureSceneFiles } from './vite-plugin-slides'
import { moduleImports, modulesUsedBy, sceneCodePath, scriptImports, widgetCodePath } from './vite-plugin-scenes'
import { widgetDescriptions } from './src/compiler/widget-descriptions'
import { scriptDescriptions } from './src/compiler/script-descriptions'

/**
 * Turns a lecture folder into the deck the runtime imports (lysark-v2.md §3).
 *
 * A lecture folder holds no code, so this plugin generates its deck module in
 * memory: it reads the `scene:` names from `slides.md` and emits static imports
 * of just those scenes, the engine's or the course's own, plus the compiled
 * slides. Static imports keep
 * the student file free of dynamic import() (lysark-design.md §9).
 *
 * In dev, `lecture` may be null: then `/` shows a list of the lectures in
 * `lecturesRoot`, and picking one switches the server to it.
 */
export interface LectureOptions {
  engineRoot: string
  /** the course's folder, whose `lysark/scenes/` has its own scenes (the engine's without a course) */
  courseRoot?: string
  lecturesRoot: string
  lecture: string | null
}

export const DECK_MODULE = 'virtual:lysark-deck'
const RESOLVED_DECK = '\0' + DECK_MODULE
const LIST_PATH = '/__lysark/lectures'
const OPEN_PATH = '/__lysark/open'

export interface LectureInfo {
  name: string
  dir: string
  title: string
}

/**
 * the lectures lysark dev lists: folders with a slides.md, a link counting as
 * what it links to, and one to nothing, or one of a loop of links (ELOOP),
 * not one (scripts/lectures.mjs's lecturesIn, the same)
 */
export function listLectures(lecturesRoot: string): LectureInfo[] {
  if (!existsSync(lecturesRoot)) return []
  return readdirSync(lecturesRoot)
    .filter((name) => {
      const dir = join(lecturesRoot, name)
      try {
        return statSync(dir).isDirectory() && existsSync(join(dir, 'slides.md'))
      } catch {
        return false
      }
    })
    .sort()
    .map((name) => {
      const dir = join(lecturesRoot, name)
      return { name, dir, title: lectureTitle(readFileSync(join(dir, 'slides.md'), 'utf8'), name) }
    })
}

/** the first `# ` heading in a slide body, skipping frontmatter and code fences */
export function lectureTitle(text: string, fallback: string): string {
  let inFrontmatter = false
  let inFence = false
  // a byte-order mark (Notepad's "UTF-8 with BOM") would hide the first `---`
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trimEnd()
    if (/^(```|~~~)/.test(line.trimStart())) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    if (/^---\s*$/.test(line)) {
      inFrontmatter = !inFrontmatter
      continue
    }
    const heading = !inFrontmatter && /^#\s+(.+)$/.exec(line)
    if (heading) return heading[1].replace(/[*_`$]/g, '').trim()
  }
  return fallback
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}

/** the generated deck module of the lecture in lectureDir, a lecture of the course in courseRoot (exported for its tests) */
export function deckModuleCode(engineRoot: string, lectureDir: string, courseRoot = engineRoot): string {
  const slidesPath = join(lectureDir, 'slides.md')
  // a scene file names the scene it builds on (the engine's or the course's): the slides then name that one
  const { slides, objects, models, media } = compileLecture(readFileSync(slidesPath, 'utf8'), lectureSceneFiles(lectureDir))
  // the scenes there are, from their descriptions (docs/scene-catalogue.md, vite-plugin-scenes.ts)
  const known = new Set<string>(sceneNames())
  const used: string[] = []
  for (const slide of slides) {
    if (!slide.scene || used.includes(slide.scene)) continue
    if (!known.has(slide.scene)) {
      throw new Error(
        `${basename(lectureDir)}: slide '${slide.id}' uses unknown scene '${slide.scene}'. ` +
          `Available scenes: ${sceneNames().join(', ')}.`,
      )
    }
    used.push(slide.scene)
  }
  const engine = (rel: string) => JSON.stringify(normalizePath(join(engineRoot, rel)))
  // each scene's code from its own folder, the engine's or the course's (vite-plugin-scenes.ts)
  const imports = used.map((name, i) => `import scene${i} from ${JSON.stringify(sceneCodePath(sceneDescription(name)!, { engineRoot, courseRoot }))}`)
  // what each scene's description says it has, which lysark check compares with the scene as it runs
  const described = Object.fromEntries(
    used.map((name) => {
      const { path, joints, channels, anchors } = sceneDescription(name)!
      return [name, { path, joints, channels, anchors }]
    }),
  )
  const entries = used.map((name, i) => `${JSON.stringify(name)}: scene${i}`)
  // the scene files' objects, as data, for the scenes the slides run
  const placed = Object.fromEntries(Object.entries(objects).filter(([scene]) => used.includes(scene)))
  // the model loader, and three.js's loaders with it, only when a scene the slides
  // run shows a model: a lecture without models is the size it was. The files'
  // bytes come with the slides (vite-plugin-slides.ts), which always export them.
  const slidesModule = JSON.stringify(normalizePath(slidesPath))
  const loader = models.length > 0
  // the video and audio list too, only for a lecture with some (docs/media.md)
  const hasMedia = media.length > 0
  const named = [...(loader ? ['models'] : []), ...(hasMedia ? ['media'] : [])]
  // the builders of the described widgets the slides have (docs/widgets.md), the engine's and the
  // course's own (docs/course-widgets.md), each from its own folder: plot's only in a lecture with
  // a plot, so a lecture without carries no plotting code of its own
  const types = new Set<string>(slides.flatMap((slide) => slide.widgets.map((widget) => widget.type)))
  const builders = widgetDescriptions().filter((d) => types.has(d.type))
  const widgetImports = builders.map((d, i) => `import widget${i} from ${JSON.stringify(widgetCodePath(d, { engineRoot, courseRoot }))}`)
  const widgetEntries = builders.map((d, i) => `${JSON.stringify(d.type)}: widget${i}`)
  // the engine's modules the slides use (docs/features.md): robotics' only in a lecture with a
  // trajectory or one of its widgets, so another carries none of its code
  const modules = moduleImports(engineRoot, modulesUsedBy(slides))
  // the course's scripts the slides run (docs/course-scripts.md), with the joints each drives: a
  // lecture without one carries none
  const run = new Set(slides.flatMap((slide) => (slide.script ? [slide.script.name] : [])))
  const scripts = scriptImports(scriptDescriptions().filter((d) => run.has(d.name)), courseRoot)
  return [
    `import { defineDeck } from ${engine('src/engine/deck.ts')}`,
    ...imports,
    ...widgetImports,
    ...scripts.imports,
    ...modules.imports,
    named.length > 0 ? `import slides, { ${named.join(', ')} } from ${slidesModule}` : `import slides from ${slidesModule}`,
    ...(loader ? [`import { modelLoader } from ${engine('src/scene/models.ts')}`] : []),
    `export default defineDeck({ scenes: { ${entries.join(', ')} }, slides, objects: ${JSON.stringify(placed)}` +
      `${loader ? ', models: modelLoader(models)' : ''}${hasMedia ? ', media' : ''}` +
      `${builders.length > 0 ? `, widgets: { ${widgetEntries.join(', ')} }` : ''}${run.size > 0 ? `, scripts: ${scripts.entries}` : ''}` +
      `, modules: [${modules.names.join(', ')}]` +
      `, described: ${JSON.stringify(described)} })`,
  ].join('\n')
}

function listPage(lectures: LectureInfo[], lecturesRoot: string): string {
  const items = lectures.length
    ? lectures
        .map(
          (l) =>
            `<li><a href="${OPEN_PATH}?name=${encodeURIComponent(l.name)}">${escapeHtml(l.title)}</a>` +
            ` <span>${escapeHtml(l.name)}</span></li>`,
        )
        .join('\n')
    : `<li>No lectures found. A lecture is a folder with a <code>slides.md</code> in
       <code>${escapeHtml(lecturesRoot)}</code>.</li>`
  return `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><title>Lysark lectures</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; }
  ul { list-style: none; padding: 0; }
  li { margin: 0.6rem 0; }
  a { font-size: 1.15rem; }
  span { opacity: 0.6; margin-left: 0.5rem; font-size: 0.9rem; }
</style></head>
<body><h1>Pick a lecture</h1><ul>
${items}
</ul></body></html>`
}

export function lecturePlugin(opts: LectureOptions): Plugin {
  let current = opts.lecture
  let server: ViteDevServer | undefined

  const invalidateDeck = () => {
    const mod = server?.moduleGraph.getModuleById(RESOLVED_DECK)
    if (mod) server!.moduleGraph.invalidateModule(mod)
  }

  return {
    name: 'lysark-lecture',

    resolveId(id) {
      return id === DECK_MODULE ? RESOLVED_DECK : null
    },

    load(id) {
      if (id !== RESOLVED_DECK) return null
      if (!current) {
        throw new Error('No lecture selected. Run `lysark dev <lecture>` or pick one from the list.')
      }
      // watch slides.md and the lecture folder (its scene files) before
      // compiling: a lecture outside Vite's root is otherwise only watched once
      // it has compiled successfully
      this.addWatchFile(normalizePath(join(current, 'slides.md')))
      server?.watcher.add(current)
      return deckModuleCode(opts.engineRoot, current, opts.courseRoot)
    },

    transformIndexHtml(html) {
      if (!current) return html
      const title = lectureTitle(readFileSync(join(current, 'slides.md'), 'utf8'), basename(current))
      // a replacer function, so `$` in a title is never read as a replace() pattern
      return html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    },

    // the scene list in the generated deck module comes from slides.md and the
    // scene files, so an edit there must re-run load(). If the deck failed to
    // load, it never imported slides.md and Vite has nothing to propagate:
    // reload explicitly.
    handleHotUpdate({ file, modules, server: devServer }) {
      if (!current) return
      const path = normalizePath(file)
      const slides = path === normalizePath(join(current, 'slides.md'))
      const scene = path.startsWith(normalizePath(join(current, 'scenes')) + '/')
      if (!slides && !scene) return
      invalidateDeck()
      if (modules.length === 0 || scene) devServer.ws.send({ type: 'full-reload' })
    },

    configureServer(devServer) {
      server = devServer
      // a scene file (or the scenes/ folder) added or removed: Vite runs
      // handleHotUpdate only for changed files, and the deck may not have
      // loaded at all (a scene file with an error)
      const sceneFolderChanged = (file: string) => {
        if (!current) return
        const path = normalizePath(file)
        const scenes = normalizePath(join(current, 'scenes'))
        if (path !== scenes && !path.startsWith(scenes + '/')) return
        invalidateDeck()
        devServer.ws.send({ type: 'full-reload' })
      }
      for (const event of ['add', 'unlink', 'addDir', 'unlinkDir'] as const) devServer.watcher.on(event, sceneFolderChanged)
      devServer.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        if (url.pathname === LIST_PATH || (!current && (url.pathname === '/' || url.pathname === '/index.html'))) {
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(listPage(listLectures(opts.lecturesRoot), opts.lecturesRoot))
          return
        }
        if (url.pathname === OPEN_PATH) {
          const name = url.searchParams.get('name') ?? ''
          const lecture = listLectures(opts.lecturesRoot).find((l) => l.name === name)
          if (!lecture) {
            res.statusCode = 404
            res.end(`No lecture named '${name}'`)
            return
          }
          current = lecture.dir
          invalidateDeck()
          res.statusCode = 302
          res.setHeader('Location', '/')
          res.end()
          return
        }
        next()
      })
    },
  }
}
