import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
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
 * engine installed has them (its package.json's exports point there)
 */
function courseErrors(files) {
  const read = ts.readConfigFile(join(ENGINE, 'tsconfig.course.json'), ts.sys.readFile)
  const { options } = ts.parseJsonConfigFileContent(read.config, ts.sys, ENGINE)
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

  it('refer to no package but three, which a course that type-checks installs as @types/three', () => {
    const packages = new Set()
    for (const text of apiTypes().values()) {
      for (const [, name] of text.matchAll(/(?:from|import\()\s*'([^'.][^']*)'/g)) packages.add(name.split('/')[0])
    }
    expect([...packages]).toEqual(['three'])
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

  it('finds the mistakes the build lets through, and knows what a scene brings besides code', () => {
    const file = join(scratch, 'mistakes.ts')
    writeFileSync(
      file,
      [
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
      ].join('\n'),
    )
    expect(courseErrors([file])).toEqual([
      expect.stringMatching(/mistakes\.ts: Type 'string' is not assignable to type 'number'/),
      expect.stringMatching(/mistakes\.ts: Property 'paramters' does not exist on type 'BoxGeometry'.*Did you mean 'parameters'\?/),
      expect.stringMatching(/mistakes\.ts: Type 'string' is not assignable to type 'number'/),
    ])
  }, 30_000)
})
