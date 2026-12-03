import { afterAll, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileLecture } from './src/compiler/compile-slides'
import { sceneDescription, sceneNames, useScenes } from './src/scenes/catalogue'
import {
  COURSE_SCENE_FOLDER,
  ENGINE_MODULES,
  MODULES_COMPILE,
  MODULES_EDITOR,
  MODULES_RUNTIME,
  WIDGET_DESCRIPTIONS_MODULE,
  SCENES_MODULE,
  WIDGETS_MODULE,
  courseScenes,
  engineModuleCompiles,
  engineModuleEditors,
  engineModuleRuntimes,
  engineScenes,
  engineWidgets,
  mergeScenes,
  modulesUsedBy,
  sceneCodePath,
  sceneFilesPlugin,
  sceneImportProblem,
  scenesPlugin,
} from './vite-plugin-scenes'
import type { CompiledSlide } from './src/engine/slide-types'
import robotics from './src/robotics/compile'

const ENGINE = import.meta.dirname
const TEST_COURSE = join(ENGINE, 'test', 'course')
const slash = (path: string) => path.replace(/\\/g, '/')

describe('engineScenes', () => {
  const temp: string[] = []
  afterAll(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it("reads the descriptions in the engine's scene folders, by path", () => {
    expect(engineScenes(ENGINE).map((d) => d.path)).toEqual([
      'src/robotics/scenes/agilus-duo.yaml',
      'src/robotics/scenes/agilus.yaml',
      'src/robotics/scenes/arm.yaml',
      'src/scenes/pendulum.yaml',
    ])
  })

  it('names the description with a problem, and reads only .yaml and .yml', () => {
    const root = mkdtempSync(join(tmpdir(), 'lysark-scenes-'))
    temp.push(root)
    mkdirSync(join(root, 'src', 'scenes'), { recursive: true })
    writeFileSync(join(root, 'src', 'scenes', 'lamp.ts'), 'export default {}\n')
    writeFileSync(join(root, 'src', 'scenes', 'lamp.yml'), 'anchors: [bulb]\n')
    expect(engineScenes(root).map((d) => d.name)).toEqual(['lamp'])
    writeFileSync(join(root, 'src', 'scenes', 'lamp.yml'), 'anchor: [bulb]\n')
    expect(() => engineScenes(root)).toThrow(/^src\/scenes\/lamp\.yml, line 1: 'anchor' isn't part of a scene's description/)
  })
})

describe("a course's own scenes (docs/course-scenes.md)", () => {
  const temp: string[] = []
  afterAll(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
  /** a course whose lysark/scenes has these files */
  const course = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'lysark-course-'))
    temp.push(root)
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, COURSE_SCENE_FOLDER, path, '..'), { recursive: true })
      writeFileSync(join(root, COURSE_SCENE_FOLDER, path), text)
    }
    return root
  }

  it("are read from the course's lysark/scenes, by path from the course, and marked as the course's", () => {
    expect(courseScenes(TEST_COURSE)).toEqual([
      {
        name: 'cart',
        path: 'lysark/scenes/cart.yaml',
        course: true,
        joints: [{ name: 'x', min: -0.6, max: 0.6 }],
        channels: [],
        anchors: ['cart', 'stop'],
        parents: ['cart'],
      },
      {
        name: 'parts',
        path: 'lysark/scenes/parts.yaml',
        course: true,
        joints: [{ name: 'bend', min: -0.8, max: 0.8 }],
        channels: [],
        anchors: ['tip'],
        // no parents: in its description, so every anchor is one
        parents: ['tip'],
      },
    ])
    // a course without the folder has none, and so has the engine, which is the course without one
    expect(courseScenes(join(TEST_COURSE, 'lectures'))).toEqual([])
    expect(courseScenes(ENGINE)).toEqual([])
  })

  it('want each .ts directly in the folder beside its description, and each description beside its code', () => {
    const root = course({
      'crane.ts': '',
      'crane.yml': 'anchors: [hook]\n',
      // a module's types, and the code the scenes share in a folder of its own, aren't scenes
      'assets.d.ts': '',
      'shared/rope.ts': '',
      'shared/notes.yaml': 'not: a description\n',
    })
    expect(courseScenes(root).map((d) => [d.name, d.path])).toEqual([['crane', 'lysark/scenes/crane.yml']])
    expect(() => courseScenes(course({ 'crane.ts': '', 'winch.ts': '', 'crane.yaml': '' }))).toThrow(
      /^lysark\/scenes\/winch\.ts has no winch\.yaml beside it: each \.ts in lysark\/scenes is a scene, .*Code the scenes share goes in a folder inside lysark\/scenes\.$/,
    )
    expect(() => courseScenes(course({ 'crane.yaml': 'anchors: [hook]\n' }))).toThrow(
      "lysark/scenes/crane.yaml has no crane.ts beside it: a scene's code is beside its description (docs/course-scenes.md)",
    )
  })

  it("want a scene's code to end in .ts in lower case, which is how it is imported", () => {
    // cart.TS passed on Windows and macOS, and the import of cart.ts then failed on Linux
    expect(() => courseScenes(course({ 'cart.TS': '', 'cart.yaml': 'anchors: [cart]\n' }))).toThrow(
      "lysark/scenes/cart.TS: a scene's code ends in .ts, in lower case (docs/course-scenes.md)",
    )
    // a description's ending can be in either case: its code is found by the stem
    expect(courseScenes(course({ 'cart.ts': '', 'cart.YAML': 'anchors: [cart]\n' })).map((d) => d.path)).toEqual(['lysark/scenes/cart.YAML'])
  })

  it('read only the descriptions they checked: a folder named like one is code the scenes share', () => {
    const root = course({ 'cart.ts': '', 'cart.yaml': 'anchors: [cart]\n', 'models.yaml/rope.ts': '', 'wheels.ts/axle.ts': '' })
    expect(courseScenes(root).map((d) => d.name)).toEqual(['cart'])
  })

  // a link counts as the file it links to, for the check as for the reading. Windows only lets an
  // administrator, or developer mode, make a link to a file: there the test says so and stops
  const linked = (() => {
    const root = course({ 'shared/cart.ts': '', 'cart.yaml': 'anchors: [cart]\n' })
    try {
      symlinkSync(join(root, COURSE_SCENE_FOLDER, 'shared', 'cart.ts'), join(root, COURSE_SCENE_FOLDER, 'cart.ts'), 'file')
      return root
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error
      return null
    }
  })()
  it.runIf(linked !== null)('count a link to a file as the file, and one that links to nothing as missing', () => {
    expect(courseScenes(linked!).map((d) => d.name)).toEqual(['cart'])
    const root = course({ 'cart.yaml': 'anchors: [cart]\n' })
    symlinkSync(join(root, 'nowhere.ts'), join(root, COURSE_SCENE_FOLDER, 'cart.ts'), 'file')
    expect(() => courseScenes(root)).toThrow("lysark/scenes/cart.yaml has no cart.ts beside it")
  })

  it('name the description with a problem, and two of them with one name are an error', () => {
    expect(() => courseScenes(course({ 'crane.ts': '', 'crane.yaml': 'anchor: [hook]\n' }))).toThrow(
      /^lysark\/scenes\/crane\.yaml, line 1: 'anchor' isn't part of a scene's description/,
    )
    expect(() => courseScenes(course({ 'crane.ts': '', 'crane.yaml': 'anchors: [hook]\n', 'crane.yml': 'anchors: [hook]\n' }))).toThrow(
      "lysark/scenes/crane.yaml and lysark/scenes/crane.yml are both the scene 'crane': a scene's name is its own",
    )
  })

  it("take the place of an engine scene with their name, which the build warns about", () => {
    const engine = engineScenes(ENGINE)
    const arm = { ...engine.find((d) => d.name === 'arm')!, path: 'lysark/scenes/arm.yaml', course: true as const }
    const { scenes, replaced } = mergeScenes(engine, [arm, ...courseScenes(TEST_COURSE)])
    expect(scenes.map((d) => [d.name, d.path])).toEqual([
      ['agilus-duo', 'src/robotics/scenes/agilus-duo.yaml'],
      ['agilus', 'src/robotics/scenes/agilus.yaml'],
      ['pendulum', 'src/scenes/pendulum.yaml'],
      ['arm', 'lysark/scenes/arm.yaml'],
      ['cart', 'lysark/scenes/cart.yaml'],
      ['parts', 'lysark/scenes/parts.yaml'],
    ])
    expect(replaced).toEqual(['arm'])

    const root = course({ 'arm.ts': '', 'arm.yaml': 'joints:\n  lift: { min: 0, max: 1 }\nanchors: [hook]\n' })
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: root })
    try {
      const warn = vi.fn()
      ;(plugin.configResolved as (config: unknown) => void)({ logger: { warn } })
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        "lysark/scenes/arm.yaml takes the place of the engine's scene 'arm': slides that name 'arm' run the course's (docs/course-scenes.md)",
      )
      // the build's compiles now know the course's arm
      expect(sceneDescription('arm')).toMatchObject({ path: 'lysark/scenes/arm.yaml', course: true, anchors: ['hook'] })
      const load = plugin.load as (id: string) => string
      expect(load(`\0${SCENES_MODULE}`)).toContain(`import scene3 from ${JSON.stringify(slash(join(root, 'lysark', 'scenes', 'arm.ts')))}`)

      // the warning names the course's description as it is, .yml too
      const yml = scenesPlugin({ engineRoot: ENGINE, courseRoot: course({ 'arm.ts': '', 'arm.yml': 'anchors: [hook]\n' }) })
      warn.mockClear()
      ;(yml.configResolved as (config: unknown) => void)({ logger: { warn } })
      expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^lysark\/scenes\/arm\.yml takes the place of the engine's scene 'arm'/))
    } finally {
      useScenes(engineScenes(ENGINE))
    }
  })

  it('bring their files as text or a data: URL, at most 5 MB each, never as an address', async () => {
    const root = course({
      'gripper.ts': '',
      'gripper.yaml': 'anchors: [jaw]\n',
      'shared/parts.ts': '',
      'models/jaw.glb': 'glTF',
      'models/jaw.urdf': '<robot/>',
      'models/limits.json': '{}',
    })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    writeFileSync(join(scenes, 'models', 'big.glb'), Buffer.alloc(5_000_001))
    writeFileSync(join(scenes, 'models', 'just.glb'), Buffer.alloc(5_000_000))
    writeFileSync(join(scenes, 'models', 'big.json'), Buffer.alloc(5_000_001, 32))
    const importer = join(scenes, 'gripper.ts')
    const problem = (file: string, query = '') => sceneImportProblem(`${slash(join(scenes, file))}${query}`, importer, root)
    const see = '(docs/course-scenes.md, "Files a scene brings")'
    const how = "import it with ?inline (its bytes, as a data: URL, for a model or an image) or ?raw (its text), which the lecture file holds"

    // code, and files brought as text or bytes within the limit
    expect(problem('shared/parts.ts')).toBeNull()
    expect(problem('models/jaw.glb', '?inline')).toBeNull()
    expect(problem('models/jaw.urdf', '?raw')).toBeNull()
    expect(problem('models/just.glb', '?inline')).toBeNull()
    expect(problem('models/limits.json')).toBeNull()
    expect(sceneImportProblem('\0virtual:lysark-scenes', importer, root)).toBeNull()
    // over the limit, however it is brought
    expect(problem('models/big.glb', '?inline')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/big.glb, which is 5.000001 MB: a file a scene brings may be at most 5 MB, as a scene file's model ${see}`,
    )
    expect(problem('models/big.json')).toMatch(/^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/models\/big\.json, which is 5\.000001 MB/)
    // an address, which a lecture file opened from disk can't load, or a worker
    expect(problem('models/jaw.glb', '?url')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb as an address (?url), which a lecture file opened from disk can't load: ${how} ${see}`,
    )
    expect(problem('models/jaw.glb')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb, which isn't code, without ?inline or ?raw: ${how} ${see}`,
    )
    expect(problem('shared/parts.ts', '?worker')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/shared/parts.ts as a worker, which a lecture file opened from disk can't start: a scene's code runs in the page ${see}`,
    )
    // a model's bytes as text would be broken
    expect(problem('models/jaw.glb', '?raw')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb as text (?raw): a model is brought as its bytes, with ?inline, and read with loadModel ${see}`,
    )

    // the build asks for each import of the course's scene code, before Vite's own resolver, and stops on a problem
    writeFileSync(join(scenes, 'models', 'marker.glb'), readFileSync(join(ENGINE, 'test', 'course', 'lectures', 'looks', 'models', 'marker.glb')))
    const plugin = sceneFilesPlugin({ courseRoot: root })
    expect(plugin.enforce).toBe('pre')
    const resolveId = plugin.resolveId as (this: unknown, id: string, importer?: string) => Promise<unknown>
    const load = plugin.load as (this: unknown, id: string) => string | null
    const error = vi.fn((message: string) => {
      throw new Error(message)
    })
    const context = { resolve: async (id: string) => ({ id: `${slash(join(scenes, id.split('?')[0]))}${id.includes('?') ? `?${id.split('?')[1]}` : ''}` }), error }
    // code and text as Vite resolves them
    expect(await resolveId.call(context, 'shared/parts.ts', importer)).toEqual({ id: slash(join(scenes, 'shared/parts.ts')) })
    expect(await resolveId.call(context, 'models/jaw.urdf?raw', importer)).toEqual({ id: `${slash(join(scenes, 'models/jaw.urdf'))}?raw` })
    // a file with ?inline is made here, whatever its type: its bytes as a data: URL, a model's typed as its format
    const marker = slash(join(scenes, 'models/marker.glb'))
    expect(await resolveId.call(context, 'models/marker.glb?inline', importer)).toBe(`\0lysark-inline:${marker}`)
    const watched: string[] = []
    const made = load.call({ addWatchFile: (file: string) => watched.push(file) }, `\0lysark-inline:${marker}`)
    expect(made).toBe(`export default ${JSON.stringify(`data:model/gltf-binary;base64,${readFileSync(marker).toString('base64')}`)}`)
    expect(watched).toEqual([marker])
    expect(await resolveId.call(context, 'models/limits.json?inline', importer)).toBe(`\0lysark-inline:${slash(join(scenes, 'models/limits.json'))}`)
    expect(load.call({ addWatchFile: () => undefined }, `\0lysark-inline:${slash(join(scenes, 'models/limits.json'))}`)).toBe(
      `export default ${JSON.stringify(`data:application/octet-stream;base64,${Buffer.from('{}').toString('base64')}`)}`,
    )
    expect(load.call({}, '/elsewhere.ts')).toBeNull()
    // a model is checked as a scene file's is
    await expect(resolveId.call(context, 'models/jaw.glb?inline', importer)).rejects.toThrow(
      /^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/models\/jaw\.glb: .+ \(docs\/course-scenes\.md, "Files a scene brings"\)$/,
    )
    await expect(resolveId.call(context, 'models/big.glb?inline', importer)).rejects.toThrow(/which is 5\.000001 MB/)
    await expect(resolveId.call(context, 'models/jaw.glb?url', `${importer}?t=1`)).rejects.toThrow(/as an address \(\?url\)/)
    // the engine's scenes, and the rest of the course, are Vite's alone
    const elsewhere = { resolve: vi.fn(), error }
    expect(await resolveId.call(elsewhere, './models/big.glb?url', join(ENGINE, 'src', 'robotics', 'scenes', 'arm.ts'))).toBeNull()
    expect(await resolveId.call(elsewhere, './big.glb?url', join(root, 'lectures', 'a', 'slides.md'))).toBeNull()
    expect(elsewhere.resolve).not.toHaveBeenCalled()
  })

  it("are in the editor runtime's modules, their code from the course's folder", () => {
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: TEST_COURSE })
    try {
      const load = plugin.load as (id: string) => string
      expect(load(`\0${SCENES_MODULE}`)).toContain(`import scene4 from ${JSON.stringify(slash(join(TEST_COURSE, 'lysark', 'scenes', 'cart.ts')))}`)
      expect(load(`\0${SCENES_MODULE}`)).toContain(`"cart": scene4`)
      expect(sceneNames()).toEqual(['agilus', 'agilus-duo', 'arm', 'cart', 'parts', 'pendulum'])
      const engine = { engineRoot: '/engine', courseRoot: '/course' }
      expect(sceneCodePath(sceneDescription('cart')!, engine)).toBe('/course/lysark/scenes/cart.ts')
      expect(sceneCodePath(sceneDescription('arm')!, engine)).toBe('/engine/src/robotics/scenes/arm.ts')
    } finally {
      useScenes(engineScenes(ENGINE))
    }
  })

  it('start lysark dev afresh when a description changes, comes or goes, or a scene\'s code comes or goes', () => {
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: TEST_COURSE })
    try {
      let changed: (event: string, file: string) => void = () => undefined
      const added: string[] = []
      const restart = vi.fn(async () => undefined)
      const server = { watcher: { add: (folder: string) => added.push(folder), on: (_: string, handler: typeof changed) => (changed = handler) }, restart }
      ;(plugin.configureServer as (server: unknown) => void)(server)
      expect(added).toContain(slash(join(TEST_COURSE, 'lysark', 'scenes')))
      const scenes = join(TEST_COURSE, 'lysark', 'scenes')
      const restarts = (event: string, file: string) => {
        restart.mockClear()
        changed(event, file)
        return restart.mock.calls.length
      }
      expect(restarts('change', join(scenes, 'cart.yaml'))).toBe(1)
      expect(restarts('add', join(scenes, 'crane.yml'))).toBe(1)
      expect(restarts('unlink', join(scenes, 'cart.yaml'))).toBe(1)
      expect(restarts('add', join(scenes, 'crane.ts'))).toBe(1)
      expect(restarts('unlink', join(scenes, 'cart.ts'))).toBe(1)
      // Windows paths ignore letter case: the watcher's may differ from the course's as typed
      if (process.platform === 'win32') expect(restarts('change', join(scenes, 'cart.yaml').toUpperCase())).toBe(1)
      // a change in a scene's code is Vite's own; code the scenes share, and other files, aren't scenes
      expect(restarts('change', join(scenes, 'cart.ts'))).toBe(0)
      expect(restarts('add', join(scenes, 'shared', 'rope.ts'))).toBe(0)
      expect(restarts('add', join(scenes, 'shared', 'rope.yaml'))).toBe(0)
      expect(restarts('add', join(scenes, 'cart.stl'))).toBe(0)
      // a module's types, and a folder named like a description or a scene's code
      expect(restarts('add', join(scenes, 'assets.d.ts'))).toBe(0)
      expect(restarts('addDir', join(scenes, 'models.yaml'))).toBe(0)
      expect(restarts('unlinkDir', join(scenes, 'wheels.ts'))).toBe(0)
      // a cart.TS coming, which courseScenes says must be cart.ts, at once
      expect(restarts('add', join(scenes, 'crane.TS'))).toBe(1)
      expect(restarts('change', join(TEST_COURSE, 'lysark', 'theme.yaml'))).toBe(0)
      // the engine's descriptions, as before, and now when one comes or goes too
      expect(restarts('change', join(ENGINE, 'src', 'robotics', 'scenes', 'arm.yaml'))).toBe(1)
      expect(restarts('add', join(ENGINE, 'src', 'scenes', 'lamp.yaml'))).toBe(1)
      expect(restarts('change', join(ENGINE, 'src', 'scenes', 'pendulum.ts'))).toBe(0)
    } finally {
      useScenes(engineScenes(ENGINE))
    }
  })
})

describe("the engine's described widgets", () => {
  it('are read from beside their builders, which the editor runtime gets by type', () => {
    const widgets = engineWidgets(ENGINE)
    expect(widgets.map((d) => [d.type, d.path])).toEqual([['plot', 'src/overlay/widgets/plot.yaml']])
    expect(existsSync(join(ENGINE, 'src', 'overlay', 'widgets', 'plot.ts'))).toBe(true)
    const plugin = scenesPlugin({ engineRoot: ENGINE })
    const resolveId = plugin.resolveId as (id: string) => string | null
    const load = plugin.load as (id: string) => string | null
    expect(load(resolveId(WIDGET_DESCRIPTIONS_MODULE)!)).toBe(`export const descriptions = ${JSON.stringify(widgets)}`)
    const plot = JSON.stringify(join(ENGINE, 'src', 'overlay', 'widgets', 'plot.ts').replace(/\\/g, '/'))
    expect(load(resolveId(WIDGETS_MODULE)!)).toBe(`import widget0 from ${plot}\nexport const widgets = { "plot": widget0 }`)
  })
})

describe("the engine's modules", () => {
  it('are used by a slide with one of their slide keys or widget types', () => {
    const slide = (more: object) => ({ widgets: [], ...more }) as unknown as CompiledSlide
    expect(modulesUsedBy([slide({ trajectory: { from: {} } })])).toEqual([ENGINE_MODULES[0]])
    expect(modulesUsedBy([slide({}), slide({ widgets: [{ type: 'jointgraph' }] })])).toEqual([ENGINE_MODULES[0]])
    expect(modulesUsedBy([slide({ idle: {}, widgets: [{ type: 'plot', bind: 'joint1' }] })])).toEqual([])
  })

  it('each has its compile half, its page half and its editor half, which the editor runtime gets from one module each', () => {
    expect(ENGINE_MODULES).toEqual([{ folder: 'src/robotics', compile: robotics }])
    for (const path of [...engineModuleRuntimes(), ...engineModuleCompiles(), ...engineModuleEditors()]) expect(existsSync(join(ENGINE, path)), path).toBe(true)
    const plugin = scenesPlugin({ engineRoot: ENGINE })
    const resolveId = plugin.resolveId as (id: string) => string | null
    const load = plugin.load as (id: string) => string | null
    const file = (name: string) => JSON.stringify(join(ENGINE, 'src', 'robotics', name).replace(/\\/g, '/'))
    expect(load(resolveId(MODULES_RUNTIME)!)).toBe(`import module0 from ${file('runtime.ts')}\nexport const modules = [module0]`)
    expect(load(resolveId(MODULES_COMPILE)!)).toBe(`import module0 from ${file('compile.ts')}\nexport const modules = [module0]`)
    expect(load(resolveId(MODULES_EDITOR)!)).toBe(`import module0 from ${file('editor.ts')}\nexport const modules = [module0]`)
  })
})

describe('the every-scene test lecture (test/course/lectures/every-scene)', () => {
  it("runs every engine scene and the test course's own, and labels each of the scene's anchors, so lysark check compares them all", () => {
    // the test course's catalogue, as its build has it
    useScenes(mergeScenes(engineScenes(ENGINE), courseScenes(TEST_COURSE)).scenes)
    try {
      const text = readFileSync(join(TEST_COURSE, 'lectures', 'every-scene', 'slides.md'), 'utf8')
      const { slides } = compileLecture(text, {})
      const run = slides.filter((slide) => slide.scene !== undefined)
      expect(run.map((slide) => slide.scene).sort()).toEqual(sceneNames())
      expect(sceneNames()).toContain('cart')
      for (const slide of run) {
        expect(slide.anchored.map((label) => label.anchor), slide.scene).toEqual(sceneDescription(slide.scene!)!.anchors)
      }
      expect(slides.at(-1)!.scene).toBeUndefined()
    } finally {
      useScenes(engineScenes(ENGINE))
    }
  })
})
