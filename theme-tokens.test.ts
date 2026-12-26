import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { OBJECT_MATERIALS } from './src/engine/object-types'
import { RGB_COLORS, THEME_COLORS, THEME_FONTS } from './src/course/theme-file'
import { DEFAULT_RENDER, RENDER_NAMES } from './src/compiler/render-types'
import { threeReads } from './src/scene/scene-color'

/**
 * The theme's CSS tokens (src/styles.css, docs/course-files.md): every token the
 * engine uses is defined, so a renamed or misspelled one fails here rather than
 * as a colour that silently falls back. Scripts read tokens with themeColor()
 * (src/theme.ts), and the stylesheet and inline styles with var().
 */

// read from disk: vitest hands CSS imports over empty, ?raw included (which is
// also why this test is here and not in src/, whose type check has no Node)
const styles = readFileSync(new URL('./src/styles.css', import.meta.url), 'utf8')

/** every source file under src/ but the tests, as text */
const SOURCES = Object.entries(
  import.meta.glob<string>(['./src/**/*.ts', './src/**/*.js', '!./src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
).map(([path, text]) => ({ path, text }))

/** the custom properties a block of styles.css sets, by its selector's start */
function block(selector: string): Set<string> {
  const start = styles.indexOf(selector)
  if (start < 0) throw new Error(`no '${selector}' block in styles.css`)
  const body = styles.slice(start, styles.indexOf('\n}', start))
  return new Set([...body.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]))
}

/** the values a block of styles.css sets, by token */
function values(selector: string): Map<string, string> {
  const start = styles.indexOf(selector)
  const body = styles.slice(start, styles.indexOf('\n}', start))
  return new Map([...body.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()]))
}

/** set at run time with style.setProperty, not in the theme */
const RUNTIME = new Set(['--stage-scale', '--columns', '--course-logo-space'])

describe('the theme tokens', () => {
  const defined = block(':root {')

  it('defines every token the stylesheet and the scripts use', () => {
    const used = new Map<string, string>()
    for (const m of styles.matchAll(/var\((--[a-z0-9-]+)/g)) used.set(m[1], 'styles.css')
    for (const { path, text } of SOURCES) {
      for (const m of text.matchAll(/var\((--[a-z0-9-]+)/g)) used.set(m[1], path)
      // a token named in a string: themeColor('--accent'), { token: '--accent' }
      for (const m of text.matchAll(/['"](--[a-z][a-z0-9-]*)['"]/g)) used.set(m[1], path)
    }
    const missing = [...used]
      .filter(([token]) => !defined.has(token) && !RUNTIME.has(token) && !token.startsWith('--vscode-'))
      .map(([token, path]) => `${token} (${path})`)
    expect(missing).toEqual([])
  })

  it('defines the tokens scripts build from a name', () => {
    for (const n of [1, 2, 3, 4, 5, 6]) expect(defined.has(`--plot-${n}`), `--plot-${n}`).toBe(true)
    for (const material of OBJECT_MATERIALS) expect(defined.has(`--object-${material}`), `--object-${material}`).toBe(true)
  })

  it("has a token for every colour and font a course's theme.yaml can name", () => {
    for (const name of THEME_COLORS) expect(defined.has(`--${name}`), `--${name}`).toBe(true)
    for (const name of THEME_FONTS) expect(defined.has(`--font-${name}`), `--font-${name}`).toBe(true)
    for (const name of RENDER_NAMES) expect(defined.has(`--render-${name}`), `--render-${name}`).toBe(true)
  })

  it("sets the renderer's tokens to the look before they existed", () => {
    const start = styles.indexOf(':root {')
    const root = styles.slice(start, styles.indexOf('\n}', start))
    for (const name of RENDER_NAMES) expect(root, name).toMatch(new RegExp(`--render-${name}: ${DEFAULT_RENDER[name]};`))
  })

  it('has the light palette set only tokens the dark one has', () => {
    const extra = [...block(":root:where([data-theme='print'], [data-palette='light']) {")].filter((token) => !defined.has(token))
    expect(extra).toEqual([])
  })

  it('gives the 3D view its colours in a way three.js reads, in both palettes (src/scene/scene-color.ts)', () => {
    // the tokens the 3D view reads: by name in a sceneColor call or a look's color (src/scene/looks.ts),
    // and the scene files' objects' and axes'
    const read = new Set(['--axis-x', '--axis-y', '--axis-z', ...OBJECT_MATERIALS.map((material) => `--object-${material}`)])
    for (const { text } of SOURCES) for (const m of text.matchAll(/(?:sceneColor|\.color)\(\s*['"](--[a-z0-9-]+)['"]/g)) read.add(m[1])
    expect(read).toContain('--outline')
    expect(read).toContain('--background')
    const unread: string[] = []
    const checked = new Set<string>()
    for (const selector of [':root {', ":root:where([data-theme='print'], [data-palette='light']) {"]) {
      for (const [token, value] of values(selector)) {
        if (!read.has(token)) continue
        checked.add(token)
        if (!threeReads(value)) unread.push(`${token}: ${value}`)
      }
    }
    expect(unread).toEqual([])
    // every one the 3D view reads has a value in the dark palette at least
    expect([...read].filter((token) => !checked.has(token))).toEqual([])
  })
})

/**
 * A course's code reads only the theme's names (what theme.yaml can set, docs/course-files.md:
 * its colours with the -rgb twins of some, its fonts, its render settings) and tokens the course
 * sets itself in lysark/custom.css, never another of the engine's, such as its scenes' --part-*
 * and --light-*, which a later engine may change (lysark-v2.md section 8, 2026-12-14;
 * docs/course-scenes.md). The test course and the template are what a course copies, so their
 * code, CSS and slides keep to it.
 */
describe("a course's tokens", () => {
  const NAMED = new Set([
    ...THEME_COLORS.map((name) => `--${name}`),
    ...RGB_COLORS.map((name) => `--${name}-rgb`),
    ...THEME_FONTS.map((name) => `--font-${name}`),
    ...RENDER_NAMES.map((name) => `--render-${name}`),
  ])
  const engine = block(':root {')

  /** a course's files the rule is about, as path and text: its code, its CSS and its slides */
  function courseFiles(root: string): { path: string; text: string }[] {
    const dir = new URL(`./${root}/`, import.meta.url)
    return (readdirSync(dir, { recursive: true }) as string[])
      .map((path) => path.replace(/\\/g, '/'))
      .filter((path) => !path.split('/').includes('node_modules') && /\.(ts|js|css|md)$/.test(path) && !path.endsWith('.d.ts'))
      .filter((path) => path.startsWith('lysark/') || /^lectures\/[^/]+\/slides\.md$/.test(path))
      .map((path) => ({ path: join(root, path), text: readFileSync(new URL(path, dir), 'utf8') }))
  }

  for (const root of ['test/course', 'template']) {
    it(`${root} reads only the theme's names and the tokens its custom.css sets`, () => {
      const files = courseFiles(root)
      const css = files.find((file) => file.path.replace(/\\/g, '/').endsWith('lysark/custom.css'))
      // its own: those its custom.css sets that the engine's stylesheet doesn't have
      const own = new Set([...(css?.text ?? '').matchAll(/(--[a-z][a-z0-9-]*)\s*:/g)].map((m) => m[1]).filter((token) => !engine.has(token)))
      const read: string[] = []
      for (const { path, text } of files) {
        for (const m of text.matchAll(/var\(\s*(--[a-z][a-z0-9-]*)/g)) read.push(`${m[1]} (${path})`)
        if (/\.(ts|js)$/.test(path)) for (const m of text.matchAll(/['"](--[a-z][a-z0-9-]*)['"]/g)) read.push(`${m[1]} (${path})`)
      }
      const outside = read.filter((entry) => {
        const token = entry.split(' ')[0]
        return !NAMED.has(token) && !own.has(token)
      })
      expect(outside).toEqual([])
      if (root === 'test/course') {
        // it does read some of its own, or the rule above holds of nothing
        expect(read.some((entry) => own.has(entry.split(' ')[0]))).toBe(true)
      }
    })
  }
})
