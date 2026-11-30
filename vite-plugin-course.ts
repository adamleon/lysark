import { normalizePath, type Plugin, type ViteDevServer } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COURSE_FILE, DEFAULT_SETTINGS, readCourseSettings, type CourseSettings } from './src/course/course-settings'

/**
 * A course's own files for the engine, in `<course>/lysark/`
 * (docs/course-files.md): the course setting file, lysark/course.yaml. Both
 * builds have them, the student file and the editor runtime the VS Code panel
 * shows, so the panel shows a lecture as students get it.
 *
 * The settings reach the deck as the module `virtual:lysark-course`, whose
 * default export is the checked settings; the page's `<html lang>` is the
 * course's language. A missing file means the defaults.
 */
export const COURSE_MODULE = 'virtual:lysark-course'
const RESOLVED_COURSE = '\0' + COURSE_MODULE

/** the course's settings, read from <courseRoot>/lysark/course.yaml and checked; throws on a problem */
export function courseSettings(courseRoot: string): CourseSettings {
  const file = join(courseRoot, COURSE_FILE)
  if (!existsSync(file)) return { ...DEFAULT_SETTINGS }
  return readCourseSettings(readFileSync(file, 'utf8'))
}

export function coursePlugin({ courseRoot }: { courseRoot: string }): Plugin {
  const folder = normalizePath(join(courseRoot, 'lysark'))
  let server: ViteDevServer | undefined

  return {
    name: 'lysark-course',

    resolveId(id) {
      return id === COURSE_MODULE ? RESOLVED_COURSE : null
    },

    load(id) {
      if (id !== RESOLVED_COURSE) return null
      this.addWatchFile(normalizePath(join(courseRoot, COURSE_FILE)))
      return `export default ${JSON.stringify(courseSettings(courseRoot))}`
    },

    transformIndexHtml(html) {
      const { language } = courseSettings(courseRoot)
      return html.replace(/<html lang="[^"]*"/, `<html lang="${language}"`)
    },

    configureServer(devServer) {
      server = devServer
      devServer.watcher.add(folder)
      // course.yaml changed, made or removed: the settings module and the page's
      // lang are made again, so reload the page
      const changed = (file: string) => {
        if (normalizePath(file) !== normalizePath(join(courseRoot, COURSE_FILE))) return
        const mod = server?.moduleGraph.getModuleById(RESOLVED_COURSE)
        if (mod) server!.moduleGraph.invalidateModule(mod)
        devServer.ws.send({ type: 'full-reload' })
      }
      for (const event of ['add', 'change', 'unlink'] as const) devServer.watcher.on(event, changed)
    },
  }
}
