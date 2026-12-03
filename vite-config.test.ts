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
})
