import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { afterAll, describe, expect, it } from 'vitest'
import { apiTypes, typesDiffer, typesOnDisk } from './api-types.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
const scratch = mkdtempSync(join(tmpdir(), 'lysark-api-types-'))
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
    const made = apiTypes()
    expect(typesDiffer(made, typesOnDisk()), 'files in types/ not as src/ makes them').toEqual([])
    // the API's file brings what a scene imports besides code
    expect(made.get('api.d.ts')).toContain('/// <reference path="./imports.d.ts" />')
  }, 30_000)

  // what each file imports as TypeScript reads it: what the source says, and what TypeScript
  // writes itself for a type it inferred (import("…"), in double quotes) or a global's package
  // (/// <reference types>)
  const imported = (text) => {
    const { importedFiles, typeReferenceDirectives } = ts.preProcessFile(text, true, true)
    return [...importedFiles, ...typeReferenceDirectives].map((f) => f.fileName)
  }

  it('refer to no package but three, which a course that type-checks installs as @types/three', () => {
    const packages = new Set()
    for (const text of apiTypes().values()) {
      for (const name of imported(text).filter((n) => !n.startsWith('.'))) {
        packages.add(name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : name.split('/')[0])
      }
    }
    expect([...packages]).toEqual(['three'])
  }, 30_000)

  it('name each other with .js, so a course that resolves as Node does (nodenext) reads them too', () => {
    const made = apiTypes()
    const relative = [...made].flatMap(([name, text]) => imported(text).filter((n) => n.startsWith('.')).map((n) => [name, n]))
    expect(relative.length).toBeGreaterThan(20)
    for (const [name, spec] of relative) {
      expect(spec, `types/${name}`).toMatch(/\.js$/)
      expect(made.has(posix.join(posix.dirname(name), spec.replace(/\.js$/, '.d.ts'))), `types/${name}: ${spec}`).toBe(true)
    }
  }, 30_000)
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
})
