import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * The slide compiler runs at build time and in the editor panel, never in the
 * lecture file: markdown-it, KaTeX's renderer and the YAML parser stay out of
 * the student file's script (lysark-design.md §8). Importing compile-slides.ts
 * from the page, for one constant, brought all of markdown-it in (found by the
 * review of step 9, 2026-12-02): this follows every import, so no module the
 * lecture file can run leads to those packages.
 */
const SOURCES = new Map(
  Object.entries(
    import.meta.glob<string>(['../**/*.ts', '../**/*.js', '!../**/*.test.ts', '!../**/*.d.ts'], { query: '?raw', import: 'default', eager: true }),
  // a file beside this one comes as ./x.ts
  ).map(([key, text]) => [key.replace(/^\.\.\//, '').replace(/^\.\//, 'compiler/'), text]),
)

/** the packages that stay out of the lecture file */
const HEAVY_PACKAGES = ['markdown-it', 'katex', 'yaml']

/** where only the build, the editor, the compiler or the tests' setup run, which may use them */
const OFF_PAGE = [/^compiler\//, /^editor\//, /^course\/(course-settings|theme-file|yaml-file)\.ts$/, /^test-setup\.ts$/]

/** `rel` from the folder of `from`, as a path from src/, with its extension as the file has it */
function resolveImport(from: string, rel: string): string | undefined {
  const parts = from.split('/').slice(0, -1)
  for (const segment of rel.split('/')) {
    if (segment === '..') parts.pop()
    else if (segment !== '.') parts.push(segment)
  }
  const base = parts.join('/')
  return [base, `${base}.ts`, `${base}.js`].find((path) => SOURCES.has(path))
}

/**
 * each module's value imports (not type-only): packages by name, src files by
 * path. A re-export counts as an import: `lysark/api` (src/api.ts) hands out
 * three.js and the engine's parts that way (docs/api.md), and that name is
 * followed to src/api.ts, as the build maps it. The statements are read with
 * TypeScript's parser: a pattern over the text can run from one statement into
 * the next (`export type X = …` and the import after it) and take a value
 * import for a type-only one.
 */
function importsOf(path: string): { packages: string[]; files: string[] } {
  const packages: string[] = []
  const files: string[] = []
  for (const { spec, typeOnly } of moduleImports(path, SOURCES.get(path)!)) {
    // a stylesheet (katex/dist/katex.min.css) is CSS, not the package's code
    if (typeOnly || /\.css(\?|$)/.test(spec)) continue
    if (spec === 'lysark/api') files.push('api.ts')
    else if (spec.startsWith('.')) {
      const file = resolveImport(path, spec.replace(/\?.*$/, ''))
      if (file) files.push(file)
    } else packages.push(spec.split('/')[0].startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0])
  }
  return { packages, files }
}

/** a module's `import … from` and `export … from` statements: what each names, and whether the whole statement is type-only */
function moduleImports(path: string, text: string): { spec: string; typeOnly: boolean }[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, path.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS)
  const found: { spec: string; typeOnly: boolean }[] = []
  for (const statement of file.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      found.push({ spec: statement.moduleSpecifier.text, typeOnly: !!statement.importClause?.isTypeOnly })
    } else if (ts.isExportDeclaration(statement) && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      found.push({ spec: statement.moduleSpecifier.text, typeOnly: statement.isTypeOnly })
    }
  }
  return found
}

/** the first of `heavy` a module leads to, and the way there, or null */
function leadsTo(path: string, heavy: string[], seen = new Set<string>()): string[] | null {
  if (seen.has(path)) return null
  seen.add(path)
  const { packages, files } = importsOf(path)
  const found = packages.find((p) => heavy.includes(p))
  if (found) return [path, found]
  for (const file of files) {
    const way = leadsTo(file, heavy, seen)
    if (way) return [path, ...way]
  }
  return null
}

/** the heavy package a module leads to, and the way there, or null */
const leadsToHeavy = (path: string) => leadsTo(path, HEAVY_PACKAGES)

/**
 * the packages only the page runs: the compiler and the modules' compile
 * halves run in Node too (the build loads them with its config,
 * vite-plugin-scenes.ts), so they lead to none (docs/registries.md)
 */
const PAGE_PACKAGES = ['three', 'urdf-loader', 'uplot']

describe('the compiler stays out of the lecture file', () => {
  it('has no module the page runs lead to markdown-it, KaTeX or the YAML parser', () => {
    const ways: string[] = []
    for (const path of SOURCES.keys()) {
      if (OFF_PAGE.some((re) => re.test(path))) continue
      const way = leadsToHeavy(path)
      if (way) ways.push(way.join(' -> '))
    }
    expect(ways).toEqual([])
  })

  it("keeps the page's packages out of the compiler and the modules' compile halves", () => {
    const compileSide = [...SOURCES.keys()].filter((path) => path === 'compiler/compile-slides.ts' || /^[^/]+\/compile\.ts$/.test(path))
    expect(compileSide).toContain('robotics/compile.ts')
    expect(compileSide.map((path) => leadsTo(path, PAGE_PACKAGES)?.join(' -> ') ?? null)).toEqual(compileSide.map(() => null))
    expect(leadsTo('robotics/ik.ts', PAGE_PACKAGES)).toEqual(['robotics/ik.ts', 'api.ts', 'three'])
  })

  it('reads imports by statement, and follows lysark/api by name', () => {
    // the review of step 16's case: a type alias above a value import
    expect(moduleImports('x.ts', "export type Pose = number[]\n\nimport { solve } from '../ik'\n")).toEqual([{ spec: '../ik', typeOnly: false }])
    expect(
      moduleImports('x.ts', "import type { A } from './a'\nimport { type B } from './b'\nexport type { C } from './c'\nexport * as D from 'd'\nimport './e'\n"),
    ).toEqual([
      { spec: './a', typeOnly: true },
      { spec: './b', typeOnly: false },
      { spec: './c', typeOnly: true },
      { spec: 'd', typeOnly: false },
      { spec: './e', typeOnly: false },
    ])
    expect(leadsTo('api.ts', PAGE_PACKAGES)).toEqual(['api.ts', 'three'])
    // a compile half that took a value from the API by its name (the build's config loader
    // would fail on it in Node anyway, before this test runs)
    SOURCES.set('stand-in/compile.ts', "import { PID } from 'lysark/api'\n")
    try {
      expect(leadsTo('stand-in/compile.ts', PAGE_PACKAGES)).toEqual(['stand-in/compile.ts', 'api.ts', 'three'])
    } finally {
      SOURCES.delete('stand-in/compile.ts')
    }
  })

  it('finds the way when there is one', () => {
    expect(leadsToHeavy('compiler/compile-slides.ts')?.at(-1)).toBe('markdown-it')
    expect(leadsToHeavy('editor/editor-compile.ts')).toEqual(['editor/editor-compile.ts', 'compiler/compile-slides.ts', 'markdown-it'])
    expect(leadsToHeavy('overlay/media.ts')).toBeNull()
    expect(leadsToHeavy('main.ts')).toBeNull()
  })
})
