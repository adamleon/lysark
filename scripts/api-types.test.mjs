import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'
import { apiTypes, typesDiffer, typesOnDisk, withExtensions } from './api-types.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
const scratch = mkdtempSync(join(tmpdir(), 'lysark-api-types-'))
/** the declarations src/ makes, made once: each making runs TypeScript over the engine */
let once
const types = () => (once ??= apiTypes())
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

/**
 * The errors tsc gives files of a course's own code, with the engine's
 * tsconfig.course.json and `lysark/api` from types/, as a course with the
 * engine installed has them (its package.json's exports point there). `course`
 * is the folder its tsconfig.json is in, where TypeScript looks for @types/three
 * from; `own` what the course's tsconfig.json sets over the engine's
 */
function courseErrors(files, { course = ENGINE, own = {} } = {}) {
  const read = ts.readConfigFile(join(ENGINE, 'tsconfig.course.json'), ts.sys.readFile)
  const config = { ...read.config, compilerOptions: { ...read.config.compilerOptions, ...own } }
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, course, undefined, join(course, 'tsconfig.json'))
  const program = ts.createProgram({
    rootNames: files,
    options: { ...options, paths: { 'lysark/api': [join(ENGINE, 'types', 'api.d.ts')] } },
  })
  return ts.getPreEmitDiagnostics(program).map((d) => {
    // its path from the engine (../ up to the test's own file in the temp folder), / on Windows too
    const at = d.file ? `${relative(ENGINE, d.file.fileName).split('\\').join('/')}: ` : ''
    return `${at}${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`
  })
}

describe('lysark/api declarations (types/, scripts/api-types.mjs)', () => {
  it('are what src/ makes now: run node scripts/api-types.mjs after changing what the API hands out', () => {
    const made = types()
    expect(typesDiffer(made, typesOnDisk()), 'files in types/ not as src/ makes them').toEqual([])
    // the API's file brings what a scene imports besides code
    expect(made.get('api.d.ts')).toContain('/// <reference path="./imports.d.ts" />')
  }, 30_000)

  // what each file imports as TypeScript reads it: each import and export (`export * as THREE
  // from 'three'` too, which is how the API hands out three.js), what TypeScript writes itself for
  // a type it inferred (import("…"), in double quotes), and a global's package (/// <reference types>)
  const imported = (text) => {
    const file = ts.createSourceFile('x.d.ts', text, ts.ScriptTarget.Latest, true)
    const names = file.typeReferenceDirectives.map((r) => r.fileName)
    const visit = (node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
        names.push(node.moduleSpecifier.text)
      } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
        names.push(node.argument.literal.text)
      } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        names.push(node.moduleReference.expression.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
    return names
  }

  it('refer to no package but three, which a course that type-checks installs as @types/three', () => {
    const packages = new Set()
    for (const text of types().values()) {
      for (const name of imported(text).filter((n) => !n.startsWith('.'))) {
        packages.add(name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0])
      }
    }
    expect([...packages]).toEqual(['three'])
    // the API's own file, which a course reads first, among them
    expect(imported(types().get('api.d.ts'))).toContain('three')
  }, 30_000)

  it('name each other with .js, so a course that resolves as Node does (nodenext) reads them too', () => {
    const made = types()
    const relative = [...made].flatMap(([name, text]) => imported(text).filter((n) => n.startsWith('.')).map((n) => [name, n]))
    expect(relative.length).toBeGreaterThan(20)
    for (const [name, spec] of relative) {
      expect(spec, `types/${name}`).toMatch(/\.js$/)
      expect(made.has(posix.join(posix.dirname(name), spec.replace(/\.js$/, '.d.ts'))), `types/${name}: ${spec}`).toBe(true)
    }
  }, 30_000)

  it("are named so by what TypeScript reads, not by text that looks like an import, a folder's by its index", () => {
    const files = new Map([
      [
        'api.d.ts',
        [
          "/** like `import('./gone')`, from './gone' */",
          "export * from './w/';",
          "export { a } from './w';",
          "export type B = import('./w').B;",
          `export declare const said: "from './gone'";`,
          '',
        ].join('\n'),
      ],
      ['w.d.ts', 'export declare const a: number;\nexport type B = number;\n'],
      ['w/index.d.ts', 'export declare const c: number;\n'],
    ])
    expect(withExtensions(files).get('api.d.ts')).toBe(
      [
        "/** like `import('./gone')`, from './gone' */",
        "export * from './w/index.js';",
        "export { a } from './w.js';",
        "export type B = import('./w.js').B;",
        `export declare const said: "from './gone'";`,
        '',
      ].join('\n'),
    )
    expect(() => withExtensions(new Map([['api.d.ts', "export * from './gone';\n"]]))).toThrow(
      'types/api.d.ts imports ./gone, which is none of the declarations made',
    )
  })
})

describe("a course's code against them (tsconfig.course.json)", () => {
  it("type-checks the test courses' scenes, models and helpers with no error", () => {
    const scenes = (course) =>
      ts.sys.readDirectory(join(ENGINE, 'test', course, 'lysark'), ['.ts'], undefined, undefined).filter((f) => !f.endsWith('.d.ts'))
    const files = [...scenes('course'), ...scenes('failing-course')]
    expect(files.length).toBeGreaterThan(5)
    expect(courseErrors(files)).toEqual([])
  }, 30_000)

  // what each course below gets wrong, and what tsc says of it
  const MISTAKES = [
    "import { PID, loadModel, sceneColor, THREE } from 'lysark/api'",
    "import marker from './marker.glb?inline'",
    "import notes from './notes.txt?raw'",
    "export const gains = new PID({ kp: '4', ki: 0, kd: 1 })",
    'export const part = loadModel(marker)',
    'export const length: number = notes.length',
    "export const colour = new THREE.Color(sceneColor('--part-signal')).getHexString()",
    'export const box = new THREE.BoxGeometry(1, 1, 1)',
    'box.paramters.width',
    "export const url: number = marker",
  ].join('\n')
  const SAID = (at) => [
    expect.stringMatching(new RegExp(`${at}: Type 'string' is not assignable to type 'number'`)),
    expect.stringMatching(new RegExp(`${at}: Property 'paramters' does not exist on type 'BoxGeometry'.*Did you mean 'parameters'\\?`)),
    expect.stringMatching(new RegExp(`${at}: Type 'string' is not assignable to type 'number'`)),
  ]

  it('finds the mistakes the build lets through, and knows what a scene brings besides code', () => {
    const file = join(scratch, 'mistakes.ts')
    writeFileSync(file, MISTAKES)
    expect(courseErrors([file])).toEqual(SAID('mistakes\\.ts'))
  }, 30_000)

  it("finds them as well in a course that resolves as Node does (module nodenext, a package of type module)", () => {
    const course = join(scratch, 'nodenext')
    mkdirSync(course, { recursive: true })
    writeFileSync(join(course, 'package.json'), '{ "type": "module" }\n')
    const file = join(course, 'mistakes.ts')
    writeFileSync(file, MISTAKES)
    expect(courseErrors([file], { course: ENGINE, own: { module: 'NodeNext', moduleResolution: 'NodeNext' } })).toEqual(SAID('mistakes\\.ts'))
  }, 30_000)

  it("says so in a course that hasn't installed @types/three, rather than take three.js as any", () => {
    // a course's folder with no node_modules, where TypeScript finds no @types/three
    const course = join(scratch, 'no-three')
    mkdirSync(course, { recursive: true })
    const file = join(course, 'scene.ts')
    writeFileSync(file, "import { THREE } from 'lysark/api'\nexport const box = new THREE.BoxGeometry(1, 1, 1)\n")
    expect(courseErrors([file], { course })).toEqual([expect.stringMatching(/Cannot find type definition file for 'three'/)])
  }, 30_000)

  it("types import.meta.env with Vite's importMeta.d.ts beside three, not vite/client, which declares ?inline and ?raw again", () => {
    const file = join(scratch, 'env.ts')
    writeFileSync(
      file,
      "import { THREE } from 'lysark/api'\nimport notes from './notes.txt?raw'\nexport const dev: boolean = import.meta.env.DEV\n" +
        'export const said: string = notes\nexport const at = new THREE.Vector3()\n',
    )
    expect(courseErrors([file])).toEqual([expect.stringMatching(/env\.ts: Property 'env' does not exist on type 'ImportMeta'/)])
    expect(courseErrors([file], { own: { types: ['three', 'vite/types/importMeta.d.ts'] } })).toEqual([])
    // the same modules declared twice, in two files the course can't change, as every .d.ts is checked
    expect(courseErrors([file], { own: { types: ['three', 'vite/client'] } })).toEqual(
      expect.arrayContaining([expect.stringMatching(/^types\/imports\.d\.ts: Duplicate identifier/), expect.stringMatching(/^node_modules\/vite\/client\.d\.ts: Duplicate identifier/)]),
    )
  }, 30_000)
})
