import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizePath } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import { courseLogo, courseSettings, courseTheme, coursePlugin } from './vite-plugin-course'
import { courseLanguage, INDEX_WORDS, writeIndex } from './scripts/site.mjs'
import { LANGUAGES } from './src/course/language.js'

const ENGINE_ROOT = dirname(fileURLToPath(import.meta.url))
const STYLES = normalizePath(join(ENGINE_ROOT, 'src', 'styles.css'))

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** a course folder with these files */
function course(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'lysark-course-'))
  made.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

/** the plugin's hooks, called as Vite calls them */
const context = {}
const plugin = (root: string) => coursePlugin({ courseRoot: root, engineRoot: ENGINE_ROOT })
const html = '<!doctype html>\n<html lang="en">\n<head><meta name="color-scheme" content="dark" /></head><body></body></html>'
const transformHtml = (root: string): string => (plugin(root).transformIndexHtml as (html: string) => string)(html)
const courseModule = (root: string): string =>
  (plugin(root).load as (this: typeof context, id: string) => string).call(context, '\0virtual:lysark-course')
const transform = (root: string, id: string) =>
  (plugin(root).transform as (this: typeof context, code: string, id: string) => { code: string } | null).call(context, '/* the engine */', id)

describe("a course's lysark/ folder in the build", () => {
  it('gives the defaults without a course.yaml', () => {
    const root = course({})
    expect(courseSettings(root)).toEqual({ language: 'en', mediaLimit: 100 })
    expect(transformHtml(root)).toContain('<html lang="en">')
    expect(courseModule(root)).toBe('export default Object.assign({"language":"en","palette":"dark"}, { logo: null })')
  })

  it("puts the course's language on the page", () => {
    const root = course({ 'lysark/course.yaml': 'language: nb\n' })
    expect(courseSettings(root)).toEqual({ language: 'nb', mediaLimit: 100 })
    expect(transformHtml(root)).toContain('<html lang="nb">')
  })

  it('fails the build on a mistake in course.yaml, naming the file and line', () => {
    const root = course({ 'lysark/course.yaml': 'language: nb\nlanguge: en\n' })
    expect(() => courseSettings(root)).toThrow("lysark/course.yaml, line 2: 'languge' isn't a course setting. Did you mean 'language'?")
    expect(() => transformHtml(root)).toThrow('lysark/course.yaml, line 2')
  })

  it("adds the theme's CSS to the end of the engine's stylesheet, and to nothing else", () => {
    const root = course({ 'lysark/theme.yaml': "colors:\n  accent: '#0b6bcb'\n" })
    expect(transform(root, STYLES)?.code).toBe(
      "/* the engine */\n/* lysark/theme.yaml */\n:root:where(:not([data-theme='print'])) {\n  --accent: #0b6bcb;\n  --accent-rgb: 11, 107, 203;\n}\n",
    )
    expect(transform(root, `${STYLES}?direct`)?.code).toContain('--accent: #0b6bcb;')
    // Windows: Vite's ids have the disk's letter case, the engine's folder the case typed in the shell
    if (process.platform === 'win32') expect(transform(root, STYLES.toUpperCase())?.code).toContain('--accent: #0b6bcb;')
    expect(transform(root, '/elsewhere/src/styles.css')).toBeNull()
    // without a theme the stylesheet is left as it is
    expect(transform(course({}), STYLES)).toBeNull()
  })

  it("puts a light theme's palette on the page and in the settings, and imports custom.css", () => {
    const root = course({ 'lysark/theme.yaml': 'base: light\n', 'lysark/custom.css': 'h1 { color: red }\n' })
    expect(courseTheme(root).base).toBe('light')
    expect(transformHtml(root)).toContain('<html lang="en" data-palette="light">')
    expect(transformHtml(root)).toContain('<meta name="color-scheme" content="light" />')
    expect(transformHtml(course({}))).toContain('<meta name="color-scheme" content="dark" />')
    expect(courseModule(root)).toBe(
      `import ${JSON.stringify(normalizePath(join(root, 'lysark', 'custom.css')))}\n` +
        'export default Object.assign({"language":"en","palette":"light"}, { logo: null })',
    )
  })

  it("imports the course's logo as an image, and refuses two", () => {
    const root = course({ 'lysark/logo.png': 'not really a png' })
    expect(courseLogo(root)).toBe('lysark/logo.png')
    expect(courseModule(root)).toBe(
      `import logo from ${JSON.stringify(normalizePath(join(root, 'lysark', 'logo.png')))}\n` +
        'export default Object.assign({"language":"en","palette":"dark"}, { logo: logo })',
    )
    expect(courseLogo(course({}))).toBeNull()
    const two = course({ 'lysark/logo.svg': '<svg/>', 'lysark/logo.png': 'x' })
    expect(() => courseModule(two)).toThrow('lysark/logo.svg and lysark/logo.png are both the course logo: keep one of them')
  })

  it('fails the build on a mistake in theme.yaml, naming the file and line', () => {
    const root = course({ 'lysark/theme.yaml': 'colors:\n  accent: #0b6bcb\n' })
    expect(() => transform(root, STYLES)).toThrow("lysark/theme.yaml, line 2: 'accent' has no colour.")
    expect(() => transformHtml(root)).toThrow('lysark/theme.yaml, line 2')
  })
})

describe("the course site's index page", () => {
  it("is in the course's language", () => {
    expect(courseLanguage(course({}))).toBe('en')
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: nb\n' }))).toBe('nb')
    // a file the build refuses: the lectures' build names the problem; the index stays English
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: no\n' }))).toBe('en')
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: [\n' }))).toBe('en')

    const out = course({})
    writeIndex(out, 'AIS2105', { lectures: { intro: { title: 'Intro', html: 'x', pdf: null } } }, 'nb')
    const page = readFileSync(join(out, 'index.html'), 'utf8')
    expect(page).toContain('<html lang="nb">')
    expect(page).toContain('>Åpne</a>')
    expect(page).toContain('>Last ned</a>')
    expect(page).toContain('PDF kommer')
  })

  it('has its words in every language the course setting accepts', () => {
    for (const language of LANGUAGES) expect(Object.keys(INDEX_WORDS[language]).sort()).toEqual(Object.keys(INDEX_WORDS.en).sort())
  })
})
