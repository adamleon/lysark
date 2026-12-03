import { normalizePath, type Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COURSE_FILE, DEFAULT_SETTINGS, readCourseSettings, type CourseSettings } from './src/course/course-settings'
import { readTheme, THEME_FILE, themeCss, type Theme } from './src/course/theme-file'

/**
 * A course's own files for the engine, in `<course>/lysark/`
 * (docs/course-files.md): the course setting file (course.yaml), the theme
 * (theme.yaml), the course's own CSS (custom.css) and its logo (logo.svg). Both
 * builds have them, the student file and the editor runtime the VS Code panel
 * shows, so the panel shows a lecture as students get it.
 *
 * - The settings reach the deck as the module `virtual:lysark-course`: its
 *   default export is the checked settings, the theme's palette and the logo's
 *   image address (or null), and it imports custom.css, which src/main.ts
 *   imports last, so its rules come last.
 * - The theme's CSS is added to the end of the engine's stylesheet.
 * - The page's `<html>` gets the course's language, and a light theme
 *   `data-palette="light"` and the light colour scheme (index.html's
 *   `<meta name="color-scheme">`, the page's colour before any stylesheet).
 *
 * A missing file means the engine's defaults.
 */
export const COURSE_MODULE = 'virtual:lysark-course'
const RESOLVED_COURSE = '\0' + COURSE_MODULE
export const CUSTOM_CSS = 'lysark/custom.css'
/** the course's logo, in the lower right corner of every slide: one of these files (docs/course-files.md) */
export const LOGO_FILES = ['lysark/logo.svg', 'lysark/logo.png', 'lysark/logo.webp', 'lysark/logo.jpg'] as const
/** the files whose change (or appearance) makes the page load again in `lysark dev` */
const WATCHED = [COURSE_FILE, THEME_FILE, CUSTOM_CSS, ...LOGO_FILES]

/** the course's logo file, as a path from the course, or null without one; throws if there are two */
export function courseLogo(courseRoot: string): string | null {
  const found = LOGO_FILES.filter((file) => existsSync(join(courseRoot, file)))
  if (found.length > 1) {
    throw new Error(`${found.join(' and ')} are both the course logo: keep one of them`)
  }
  return found[0] ?? null
}

/** the course's settings, read from <courseRoot>/lysark/course.yaml and checked; throws on a problem */
export function courseSettings(courseRoot: string): CourseSettings {
  const file = join(courseRoot, COURSE_FILE)
  if (!existsSync(file)) return { ...DEFAULT_SETTINGS }
  return readCourseSettings(readFileSync(file, 'utf8'))
}

/** the course's theme, read from <courseRoot>/lysark/theme.yaml and checked; throws on a problem */
export function courseTheme(courseRoot: string): Theme {
  const file = join(courseRoot, THEME_FILE)
  return readTheme(existsSync(file) ? readFileSync(file, 'utf8') : '')
}

/**
 * a path as compared: Windows paths ignore letter case, and Vite's module ids
 * have the disk's case while the roots here have the case typed in the shell
 * (`cd c:\users\...`), so an exact comparison could miss and drop the theme
 */
export const comparable = (path: string): string => {
  const normal = normalizePath(path.split('?')[0])
  return process.platform === 'win32' ? normal.toLowerCase() : normal
}

/** images, which the editor panel's page takes only as data: (src/editor/panel-page.js) */
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i

export function coursePlugin({ courseRoot, engineRoot }: { courseRoot: string; engineRoot: string }): Plugin {
  const folder = normalizePath(join(courseRoot, 'lysark'))
  const styles = comparable(join(engineRoot, 'src', 'styles.css'))
  const custom = join(courseRoot, CUSTOM_CSS)

  return {
    name: 'lysark-course',
    // the theme goes onto the stylesheet's own text, before Vite reads it as CSS
    enforce: 'pre',

    config(_, { mode }) {
      // The editor runtime is a site of files, where Vite makes a file of each
      // asset over 4 kB. The panel's page takes images only as data:
      // (src/editor/panel-page.js), so every image is built in, wherever the
      // course keeps it (custom.css's url()s), and so is everything in lysark/
      // (its fonts too), as everything is in the student file. KaTeX's fonts
      // stay files, which the panel takes from the course site.
      if (mode !== 'editor') return
      const lysark = comparable(folder) + '/'
      return {
        build: {
          assetsInlineLimit: (file: string) => (comparable(file).startsWith(lysark) || IMAGE.test(file) ? true : undefined),
        },
      }
    },

    resolveId(id) {
      return id === COURSE_MODULE ? RESOLVED_COURSE : null
    },

    load(id) {
      if (id !== RESOLVED_COURSE) return null
      // No this.addWatchFile here or in transform: in `lysark dev`, Vite treats
      // a watched file as an import of the module, and one that doesn't exist
      // (a course without course.yaml) stopped the deck from loading at all.
      // configureServer below watches the files instead.
      // what the page needs; the media limit is the build's (vite-plugin-slides.ts)
      const settings = { language: courseSettings(courseRoot).language, palette: courseTheme(courseRoot).base }
      const lines: string[] = []
      if (existsSync(custom)) lines.push(`import ${JSON.stringify(normalizePath(custom))}`)
      // the logo as an image address: built into the lecture file (and the
      // editor runtime, config above) as a data: address, a file Vite serves in dev
      const logo = courseLogo(courseRoot)
      if (logo) lines.push(`import logo from ${JSON.stringify(normalizePath(join(courseRoot, logo)))}`)
      lines.push(`export default Object.assign(${JSON.stringify(settings)}, { logo: ${logo ? 'logo' : 'null'} })`)
      return lines.join('\n')
    },

    transform(code, id) {
      if (comparable(id) !== styles) return null
      const css = themeCss(courseTheme(courseRoot))
      return css ? { code: `${code}\n${css}`, map: null } : null
    },

    transformIndexHtml(html) {
      const { language } = courseSettings(courseRoot)
      const light = courseTheme(courseRoot).base === 'light'
      return html
        .replace(/<html lang="[^"]*"/, `<html lang="${language}"${light ? ' data-palette="light"' : ''}`)
        .replace(/<meta name="color-scheme" content="[^"]*"/, `<meta name="color-scheme" content="${light ? 'light' : 'dark'}"`)
    },

    configureServer(server) {
      server.watcher.add(folder)
      // a course file changed, made or removed: the settings module, the
      // stylesheet and the page's <html> are made again, so load the page again
      const watched = WATCHED.map((name) => comparable(join(courseRoot, name)))
      const changed = (file: string) => {
        if (!watched.includes(comparable(file))) return
        const graph = server.moduleGraph
        for (const [id, mod] of graph.idToModuleMap) {
          if (id === RESOLVED_COURSE || comparable(id) === styles) graph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, changed)
    },
  }
}
