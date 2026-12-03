import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createServer, type Plugin } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { apiPlugin } from './vite-plugin-api'

/** writes the files under `root` */
function files(root: string, all: Record<string, string>): void {
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}

/** a stand-in engine: the package's name, its exports, an api.ts and a file of its own that imports it */
const ENGINE_FILES = {
  'package.json': JSON.stringify({ name: 'lysark', type: 'module', exports: { './api': './src/api.ts' } }),
  'src/api.ts': 'export const one = 1\n',
  'src/inner.ts': "import { one } from './api'\nexport const two = one + 1\n",
}

/** a course's scene file, which imports the API by its name */
const COURSE_FILES = {
  'package.json': JSON.stringify({ name: 'a-course', private: true }),
  'lysark/scenes/crane.ts': "import { one } from 'lysark/api'\nexport const crane = one\n",
}

/**
 * The module id the dev server gives the course's `lysark/api` and the engine's
 * own `./api`, with the engine at `engineRoot` (Vite's root, as vite.config.ts
 * has it) and the course at `courseRoot`; the same id is one copy.
 */
async function ids(engineRoot: string, courseRoot: string, plugins: Plugin[]): Promise<{ course?: string; engine?: string }> {
  const server = await createServer({
    configFile: false,
    root: engineRoot,
    cacheDir: join(courseRoot, 'node_modules', '.vite'),
    logLevel: 'silent',
    server: { middlewareMode: true, ws: false, watch: null },
    plugins,
  })
  try {
    const container = server.environments.client.pluginContainer
    const course = await container.resolveId('lysark/api', join(courseRoot, 'lysark', 'scenes', 'crane.ts'))
    const engine = await container.resolveId('./api', join(engineRoot, 'src', 'inner.ts'))
    return { course: course?.id, engine: engine?.id }
  } finally {
    await server.close()
  }
}

describe('lysark/api in the dev server (vite-plugin-api.ts)', () => {
  // made before the tests run, not as the file is read, so a run that skips them leaves nothing
  let tmp: string
  // the usual case: the course installed the engine (npm install github:…#tag copies it)
  let installedCourse: string
  let installedEngine: string
  // the engine's own checkout run on a course that has its own installed engine (lysark-v2.md section 4)
  let checkout: string
  let otherCourse: string

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'lysark-api-'))
    installedCourse = join(tmp, 'installed')
    installedEngine = join(installedCourse, 'node_modules', 'lysark')
    files(installedCourse, COURSE_FILES)
    files(installedEngine, ENGINE_FILES)
    checkout = join(tmp, 'engine')
    otherCourse = join(tmp, 'other')
    files(checkout, ENGINE_FILES)
    files(otherCourse, COURSE_FILES)
    files(join(otherCourse, 'node_modules', 'lysark'), ENGINE_FILES)
  })

  // the case without the plugin pre-bundles the course's copy, and that holds its files for a
  // moment after the server has closed
  afterAll(async () => {
    for (let tries = 0; ; tries++) {
      try {
        return rmSync(tmp, { recursive: true, force: true })
      } catch (err) {
        if (tries === 40) throw err
        await new Promise((done) => setTimeout(done, 250))
      }
    }
  }, 15_000)

  it('gives the course the engine’s own copy when the engine is installed in the course', async () => {
    const { course, engine } = await ids(installedEngine, installedCourse, [apiPlugin({ engineRoot: installedEngine })])
    expect(engine).toMatch(/src\/api\.ts/)
    expect(course).toBe(engine)
  })

  it('gives the course the checkout’s copy, not the one the course installed', async () => {
    const { course, engine } = await ids(checkout, otherCourse, [apiPlugin({ engineRoot: checkout })])
    expect(engine?.replace(/\\/g, '/')).toContain(`${checkout.replace(/\\/g, '/')}/src/api.ts`)
    expect(course).toBe(engine)
  })

  it('has a stand-in that makes two copies without the plugin (so the cases above test it)', async () => {
    const installed = await ids(installedEngine, installedCourse, [])
    expect(installed.course).not.toBe(installed.engine)
    const fromCheckout = await ids(checkout, otherCourse, [])
    expect(fromCheckout.course).not.toBe(fromCheckout.engine)
  })
})
