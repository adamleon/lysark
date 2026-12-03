import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const ENGINE_ROOT = dirname(fileURLToPath(import.meta.url))

/**
 * `lysark/api` (docs/api.md) is this engine's src/api.ts wherever the importer
 * is: a course's code beside its own pinned node_modules/lysark must still get
 * the engine that builds it, or there are two engines and two three.js. Inside
 * the engine the name also resolves without the build's alias (the package
 * names itself, and its exports list ./api), so this asks Vite's resolver, with
 * the build's own config, from a file outside the engine, where only the alias
 * can find it.
 */
describe('the build config', () => {
  // made before the tests run, not as the file is read, so a run that skips them leaves nothing
  let outside: string
  let importer: string
  beforeAll(() => {
    outside = mkdtempSync(join(tmpdir(), 'lysark-course-'))
    importer = join(outside, 'lysark', 'scenes', 'crane.ts')
    // the importer must exist: for one that doesn't, Vite resolves from its root, the engine
    writeFileSync(join(outside, 'package.json'), '{ "name": "a-course", "private": true }\n')
    mkdirSync(dirname(importer), { recursive: true })
    writeFileSync(importer, "import { THREE } from 'lysark/api'\n")
  })
  afterAll(() => rmSync(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))

  // the build's three.js is the engine's, also for a course scene that imports three itself
  // beside a three.js of the course's own (docs/course-scenes.md): two would be two
  // three.js, whose objects the other's renderer doesn't know
  it.each([
    ['serve', undefined],
    ['build', undefined],
    ['serve', 'editor'],
    ['build', 'editor'],
  ] as const)('gives a course scene the engine’s three.js, not the course’s own (%s, mode %s)', async (command, mode) => {
    const own = join(outside, 'node_modules', 'three')
    mkdirSync(join(own, 'examples', 'jsm', 'loaders'), { recursive: true })
    writeFileSync(
      join(own, 'package.json'),
      JSON.stringify({ name: 'three', version: '0.0.1', type: 'module', main: 'own.js', exports: { '.': './own.js', './addons/*': './examples/jsm/*' } }),
    )
    writeFileSync(join(own, 'own.js'), 'export const REVISION = "own"\n')
    writeFileSync(join(own, 'examples', 'jsm', 'loaders', 'STLLoader.js'), 'export class STLLoader {}\n')
    const config = await resolveConfig({ configFile: join(ENGINE_ROOT, 'vite.config.ts'), logLevel: 'silent', mode }, command)
    const resolve = config.createResolver()
    const engineThree = join(ENGINE_ROOT, 'node_modules', 'three').replace(/\\/g, '/')
    expect((await resolve('three', importer))?.replace(/\\/g, '/')).toBe(`${engineThree}/build/three.module.js`)
    expect((await resolve('three/addons/loaders/STLLoader.js', importer))?.replace(/\\/g, '/')).toBe(`${engineThree}/examples/jsm/loaders/STLLoader.js`)
  })

  // the lecture's dev server and build, and the editor runtime's (`--mode editor`)
  it.each([
    ['serve', undefined],
    ['build', undefined],
    ['serve', 'editor'],
    ['build', 'editor'],
  ] as const)('maps lysark/api to this engine from outside it, and doesn’t pre-bundle it (%s, mode %s)', async (command, mode) => {
    const config = await resolveConfig({ configFile: join(ENGINE_ROOT, 'vite.config.ts'), logLevel: 'silent', mode }, command)
    const found = await config.createResolver()('lysark/api', importer)
    expect(found?.replace(/\\/g, '/')).toBe(join(ENGINE_ROOT, 'src', 'api.ts').replace(/\\/g, '/'))
    // with the engine installed in a course, the dev server would otherwise make a copy of its own
    // for the course's import (vite-plugin-api.test.ts)
    expect(config.optimizeDeps.exclude).toContain('lysark/api')
  })

  // a course's scene code is made as the engine's own, whatever tsconfig.json the course has or
  // hasn't (docs/api.md, "How course code is type-checked"): a field declared without a value is
  // the instance's own, as JavaScript makes it (useDefineForClassFields), and a tsconfig.json whose
  // extends can't be found, as in a copy of a course without node_modules, stops nothing
  it.each([
    ['serve', undefined, 'none'],
    ['build', undefined, 'none'],
    ['build', 'editor', 'none'],
    ['serve', undefined, 'assigning'],
    ['build', undefined, 'assigning'],
    ['build', undefined, 'unfound'],
  ] as const)('makes class fields as the engine does, reading no tsconfig.json of the course (%s, mode %s, %s)', async (command, mode, tsconfig) => {
    const course = mkdtempSync(join(tmpdir(), 'lysark-fields-'))
    try {
      const file = join(course, 'lysark', 'scenes', 'box.ts')
      mkdirSync(dirname(file), { recursive: true })
      const own = {
        none: undefined,
        assigning: '{ "compilerOptions": { "useDefineForClassFields": false } }',
        unfound: '{ "extends": "lysark/tsconfig.course.json", "include": ["lysark"] }',
      }[tsconfig]
      if (own) writeFileSync(join(course, 'tsconfig.json'), own)
      const code = 'export class Box {\n  size: number\n}\n'
      writeFileSync(file, code)
      const config = await resolveConfig({ configFile: join(ENGINE_ROOT, 'vite.config.ts'), logLevel: 'silent', mode }, command)
      const esbuild = config.plugins.find((plugin) => plugin.name === 'vite:esbuild')
      const transform = esbuild?.transform as (this: unknown, code: string, id: string) => Promise<{ code: string }>
      const made = await transform.call({ warn: () => {} }, code, file)
      // define: the field stays in the class, so `'size' in new Box()` is true; assign would drop it
      expect(made.code).toMatch(/class Box \{\s*size;\s*\}/)
    } finally {
      rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  })
})
