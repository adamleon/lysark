import { afterAll, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { parseAst } from 'vite'
import { binaryStl, glb, jpeg, UNIT_CUBE } from './src/scene/model-test-files.js'
import { compileLecture } from './src/compiler/compile-slides'
import { sceneDescription, sceneNames, useScenes } from './src/scenes/catalogue'
import { useWidgetDescriptions } from './src/compiler/widget-descriptions'
import { useScriptDescriptions } from './src/compiler/script-descriptions'
import {
  COURSE_SCENE_FOLDER,
  COURSE_SCRIPT_FOLDER,
  COURSE_WIDGET_FOLDER,
  ENGINE_MODULES,
  MODULES_COMPILE,
  MODULES_EDITOR,
  MODULES_RUNTIME,
  SCRIPT_DESCRIPTIONS_MODULE,
  SCRIPTS_MODULE,
  WIDGET_DESCRIPTIONS_MODULE,
  SCENES_MODULE,
  WIDGETS_MODULE,
  courseScenes,
  courseScripts,
  courseWidgets,
  engineCodeWidgetTypes,
  engineModuleCompiles,
  engineModuleEditors,
  engineModuleRuntimes,
  engineScenes,
  engineWidgets,
  mergeScenes,
  mergeWidgets,
  modulesUsedBy,
  sceneCodePath,
  sceneCodeProblem,
  sceneFilesPlugin,
  sceneImportProblem,
  scenesPlugin,
  scriptCodePath,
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

  it('pass over a loop of links, or a link to nothing, in the folder (junctions on Windows)', () => {
    const root = course({ 'cart.ts': '', 'cart.yaml': 'anchors: [cart]\n' })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    symlinkSync(join(scenes, 'y'), join(scenes, 'x'), 'junction')
    symlinkSync(join(scenes, 'x'), join(scenes, 'y'), 'junction')
    symlinkSync(join(scenes, 'nowhere'), join(scenes, 'gone'), 'junction')
    expect(courseScenes(root).map((d) => d.name)).toEqual(['cart'])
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
      'shared/look.css': '',
      'models/jaw.glb': 'glTF',
      'models/jaw.urdf': '<robot/>',
      'models/limits.json': '{}',
    })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    writeFileSync(join(scenes, 'models', 'big.glb'), Buffer.alloc(5_000_001))
    writeFileSync(join(scenes, 'models', 'just.glb'), Buffer.alloc(5_000_000))
    writeFileSync(join(scenes, 'models', 'big.json'), Buffer.alloc(5_000_001, 32))
    // bytes that aren't UTF-8, as a binary file's, and text as Windows PowerShell 5.1 writes it, UTF-16 with its mark
    writeFileSync(join(scenes, 'models', 'part.fbx'), Buffer.from([0x4b, 0x61, 0xff, 0xfe, 0x00, 0x1a]))
    writeFileSync(join(scenes, 'models', 'arm.urdf'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<robot/>', 'utf16le')]))
    const importer = join(scenes, 'gripper.ts')
    const shown = (file: string) => slash(relative(root, file))
    const problem = (file: string, query = '') => sceneImportProblem(`${slash(join(scenes, file))}${query}`, importer, shown)
    const see = '(docs/course-scenes.md, "Files a scene brings")'
    const how = 'import it with ?inline (its bytes, as a data: URL, for a model or an image) or ?raw (its text)'

    // code, and files brought as text or bytes within the limit
    expect(problem('shared/parts.ts')).toBeNull()
    expect(problem('models/jaw.glb', '?inline')).toBeNull()
    expect(problem('models/jaw.urdf', '?raw')).toBeNull()
    expect(problem('models/just.glb', '?inline')).toBeNull()
    expect(problem('models/limits.json')).toBeNull()
    expect(problem('models/part.fbx', '?inline')).toBeNull()
    expect(problem('shared/look.css', '?raw')).toBeNull()
    expect(sceneImportProblem('\0virtual:lysark-scenes', importer, shown)).toBeNull()
    // over the limit, however it is brought
    expect(problem('models/big.glb', '?inline')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/big.glb, which is 5.000001 MB: a file a scene brings may be at most 5 MB, as a scene file's model ${see}`,
    )
    expect(problem('models/big.json')).toMatch(/^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/models\/big\.json, which is 5\.000001 MB/)
    // an address, which is the dev server's in lysark dev and a data: URL in the lecture file, or a worker
    expect(problem('models/jaw.glb', '?url')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb as an address (?url), which is the dev server's in lysark dev and a data: URL ` +
        `in the lecture file, so the scene would run one way in dev and another in the lecture file (loadModel reads only a data: URL): ${how} ${see}`,
    )
    expect(problem('models/jaw.glb')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb, which isn't code, without ?inline or ?raw: Vite makes such a file the ` +
        `dev server's address in lysark dev and a data: URL in the lecture file, or doesn't read it at all: ${how} ${see}`,
    )
    expect(problem('shared/parts.ts', '?worker')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/shared/parts.ts as a worker, which a lecture file opened from disk can't start: a scene's code runs in the page ${see}`,
    )
    // a stylesheet holds on every slide
    expect(problem('shared/look.css')).toMatch(
      /^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/shared\/look\.css, a stylesheet, whose rules would hold on every slide of the lecture, .* lysark\/custom\.css/,
    )
    // a model's bytes as text would be broken, and so would any binary file's
    expect(problem('models/jaw.glb', '?raw')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/jaw.glb as text (?raw): a model is brought as its bytes, with ?inline, and read with loadModel ${see}`,
    )
    // and text in another encoding than UTF-8, which Vite reads ?raw as
    expect(problem('models/part.fbx', '?raw')).toBe(
      `lysark/scenes/gripper.ts imports lysark/scenes/models/part.fbx as text (?raw), but it isn't UTF-8, and Vite reads ?raw as UTF-8: save a text ` +
        `file (a URDF, an OBJ, an SVG) as UTF-8, or bring a binary file with ?inline and take its bytes from the data: URL ${see}`,
    )
    expect(problem('models/arm.urdf', '?raw')).toMatch(/imports lysark\/scenes\/models\/arm\.urdf as text \(\?raw\), but it is UTF-16 text \(as Windows PowerShell writes it\)/)

    // the build asks for each import of the course's scene code, before Vite's own resolver, and stops on a problem
    writeFileSync(join(scenes, 'models', 'marker.glb'), readFileSync(join(ENGINE, 'test', 'course', 'lectures', 'looks', 'models', 'marker.glb')))
    const [files, code] = sceneFilesPlugin({ courseRoot: root })
    expect([files.enforce, code.enforce]).toEqual(['pre', undefined])
    const resolveId = files.resolveId as (this: unknown, id: string, importer?: string) => Promise<unknown>
    const load = files.load as (this: unknown, id: string) => Promise<string | null>
    const error = vi.fn((message: string) => {
      throw new Error(message)
    })
    const at = (from: string, id: string) => slash(join(from, '..', id.split('?')[0])) + (id.includes('?') ? `?${id.split('?')[1]}` : '')
    // what a refused import of a file brought (?inline, ?raw) watches, so lysark dev loads the page again once it changes
    const watching: string[] = []
    const context = { resolve: async (id: string, from: string) => ({ id: at(from, id) }), error, addWatchFile: (file: string) => watching.push(file) }
    // code and text as Vite resolves them
    expect(await resolveId.call(context, './shared/parts.ts', importer)).toEqual({ id: slash(join(scenes, 'shared/parts.ts')) })
    expect(await resolveId.call(context, './models/jaw.urdf?raw', importer)).toEqual({ id: `${slash(join(scenes, 'models/jaw.urdf'))}?raw` })
    // a file with ?inline is made here, whatever its type: its bytes as a data: URL, a model's typed as its format.
    // Its id ends so no plugin that goes by a file's ending (Vite's JSON, its CSS) takes the module
    const marker = slash(join(scenes, 'models/marker.glb'))
    expect(await resolveId.call(context, './models/marker.glb?inline', importer)).toBe(`\0lysark-inline:${marker}.lysark.js`)
    const watched: string[] = []
    const made = await load.call({ addWatchFile: (file: string) => watched.push(file), error }, `\0lysark-inline:${marker}.lysark.js`)
    expect(made).toBe(`export default ${JSON.stringify(`data:model/gltf-binary;base64,${readFileSync(marker).toString('base64')}`)}`)
    expect(watched).toEqual([marker])
    const limits = slash(join(scenes, 'models/limits.json'))
    expect(await resolveId.call(context, './models/limits.json?inline', importer)).toBe(`\0lysark-inline:${limits}.lysark.js`)
    expect(await load.call({ addWatchFile: () => undefined, error }, `\0lysark-inline:${limits}.lysark.js`)).toBe(
      `export default ${JSON.stringify(`data:application/octet-stream;base64,${Buffer.from('{}').toString('base64')}`)}`,
    )
    expect(await load.call({}, '/elsewhere.ts')).toBeNull()
    // only what an import of scene code asked for: never a file anyone names in an address to lysark dev
    const secret = slash(join(root, 'secret.txt'))
    writeFileSync(secret, 'SECRET')
    expect(await load.call({ addWatchFile: () => undefined, error }, `\0lysark-inline:${secret}.lysark.js`)).toBeNull()
    // a model is checked as a scene file's is, as it is served
    const loads = { addWatchFile: () => undefined, error }
    const jaw = slash(join(scenes, 'models/jaw.glb'))
    expect(await resolveId.call(context, './models/jaw.glb?inline', importer)).toBe(`\0lysark-inline:${jaw}.lysark.js`)
    await expect(load.call(loads, `\0lysark-inline:${jaw}.lysark.js`)).rejects.toThrow(
      /^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/models\/jaw\.glb: .+ \(docs\/course-scenes\.md, "Files a scene brings"\)$/,
    )
    await expect(resolveId.call(context, './models/big.glb?inline', importer)).rejects.toThrow(/which is 5\.000001 MB/)
    expect(watching).toEqual([slash(join(scenes, 'models/big.glb'))])
    // and again each time it is served: lysark dev loads a changed file again without resolving its import again
    const just = slash(join(scenes, 'models/just.glb'))
    writeFileSync(just, readFileSync(marker))
    expect(await resolveId.call(context, './models/just.glb?inline', importer)).toBe(`\0lysark-inline:${just}.lysark.js`)
    expect(await load.call(loads, `\0lysark-inline:${just}.lysark.js`)).toMatch(/^export default "data:model\/gltf-binary;base64,/)
    writeFileSync(just, Buffer.alloc(6_000_000))
    await expect(load.call(loads, `\0lysark-inline:${just}.lysark.js`)).rejects.toThrow(/imports lysark\/scenes\/models\/just\.glb, which is 6\.0 MB/)
    // a text file too, as the second plugin sees Vite's module of it
    const urdf = slash(join(scenes, 'models/jaw.urdf'))
    const transform = code.transform as (this: unknown, source: string, id: string) => null
    await resolveId.call(context, './models/jaw.urdf?raw', importer)
    expect(transform.call({ error }, 'export default "<robot/>"', `${urdf}?raw`)).toBeNull()
    writeFileSync(urdf, Buffer.from([0x3c, 0xff, 0x3e]))
    expect(() => transform.call({ error }, 'export default "<\ufffd>"', `${urdf}?raw`)).toThrow(/imports lysark\/scenes\/models\/jaw\.urdf as text \(\?raw\), but it isn't UTF-8/)
    writeFileSync(urdf, '<robot/>')
    // code with ?inline is its bytes too, which never run: nothing of it to check
    const parts = slash(join(scenes, 'shared/parts.ts'))
    expect(await resolveId.call(context, './shared/parts.ts?inline', importer)).toBe(`\0lysark-inline:${parts}.lysark.js`)
    expect(await load.call(loads, `\0lysark-inline:${parts}.lysark.js`)).toBe(`export default ${JSON.stringify('data:application/octet-stream;base64,')}`)
    // the course's own code counts as a file a scene brings
    writeFileSync(join(scenes, 'shared', 'table.ts'), Buffer.alloc(5_000_001, 32))
    await expect(resolveId.call(context, './shared/table.ts', importer)).rejects.toThrow(
      /^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/shared\/table\.ts, which is 5\.000001 MB: a file of the course's a scene imports, its code too/,
    )
    // and as Vite makes it JavaScript: the scene's own file, which the lecture imports, not scene code, and code that grew in lysark dev
    expect(() => transform.call({ error }, '', slash(join(scenes, 'shared/table.ts')))).toThrow(
      /^lysark\/scenes\/shared\/table\.ts is 5\.000001 MB: the course's code a scene runs, the scene's own file too, may be at most 5 MB/,
    )
    expect(transform.call({ error, parse: parseAst }, 'export default 1', slash(importer))).toBeNull()
    // each file refused as it loaded or its import resolved, watched: lysark dev loads the page again once it changes
    expect(watching).toEqual([slash(join(scenes, 'models/big.glb')), slash(join(scenes, 'shared/table.ts'))])
    await expect(resolveId.call(context, './models/jaw.glb?url', `${importer}?t=1`)).rejects.toThrow(/as an address \(\?url\)/)
    // an address on the network, or anything Vite leaves out of the lecture file
    const network = /^lysark\/scenes\/gripper\.ts imports (https:\/\/cdn\.example\.org\/lib\.js|\/\/cdn\.example\.org\/lib\.js|lib), which isn't in the lecture file/
    const outside = { resolve: async (id: string) => ({ id, external: true }), error }
    await expect(resolveId.call(outside, 'https://cdn.example.org/lib.js', importer)).rejects.toThrow(network)
    await expect(resolveId.call(outside, '//cdn.example.org/lib.js', importer)).rejects.toThrow(network)
    await expect(resolveId.call(outside, 'lib', importer)).rejects.toThrow(network)

    // the engine's scenes, and the rest of the course, are Vite's alone
    const elsewhere = { resolve: vi.fn(), error }
    const helper = join(root, 'lysark', 'helper.ts')
    expect(await resolveId.call(elsewhere, './models/big.glb?url', join(ENGINE, 'src', 'robotics', 'scenes', 'arm.ts'))).toBeNull()
    expect(await resolveId.call(elsewhere, './big.glb?url', join(root, 'lectures', 'a', 'slides.md'))).toBeNull()
    expect(await resolveId.call(elsewhere, './scenes/shared/parts.ts?worker', helper)).toBeNull()
    // nor what a file brought as text or bytes asks for: in lysark dev, Vite's ?raw module asks for the file it watches
    expect(await resolveId.call(elsewhere, urdf, `${urdf}?raw`)).toBeNull()
    expect(await resolveId.call(elsewhere, './x.glb', `${parts}?raw`)).toBeNull()
    expect(await resolveId.call(elsewhere, './x.glb', `${parts}?inline`)).toBeNull()
    expect(elsewhere.resolve).not.toHaveBeenCalled()
    // but the course's own code a scene imports is a scene's, wherever it is in the course: its imports are checked too
    expect(await resolveId.call(context, '../helper.ts', importer)).toEqual({ id: slash(helper) })
    await expect(resolveId.call(context, './scenes/shared/parts.ts?worker', helper)).rejects.toThrow(
      /^lysark\/helper\.ts imports lysark\/scenes\/shared\/parts\.ts as a worker/,
    )
    expect(await resolveId.call(context, './scenes/models/marker.glb?inline', helper)).toBe(`\0lysark-inline:${marker}.lysark.js`)
    // not a package's, nor the engine's
    const lib = join(root, 'node_modules', 'lib', 'index.js')
    expect(await resolveId.call({ resolve: async () => ({ id: slash(lib) }), error }, 'lib', importer)).toEqual({ id: slash(lib) })
    expect(await resolveId.call(elsewhere, './x.glb?url', lib)).toBeNull()
    expect(await resolveId.call({ resolve: async () => ({ id: slash(join(ENGINE, 'src', 'api.ts')) }), error }, 'lysark/api', importer)).toEqual({
      id: slash(join(ENGINE, 'src', 'api.ts')),
    })
    expect(await resolveId.call(elsewhere, './scene/models.ts?worker', join(ENGINE, 'src', 'api.ts'))).toBeNull()
  })

  it("bring a model whose look the scene's code decides, and name it from the course, not the disk", async () => {
    const root = course({ 'gripper.ts': '', 'gripper.yaml': 'anchors: [jaw]\n' })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    mkdirSync(join(scenes, 'models'))
    // metallic, as Blender leaves metallicFactor out at 1: the stage would show it near black, and the scene can give it a material
    writeFileSync(join(scenes, 'models', 'steel.glb'), new Uint8Array(glb({ meshes: [{ material: 0 }], materials: [{ name: 'steel' }] })))
    const sizes = [2048, 2048, 2048, 2048, 64]
    const photos = glb({
      meshes: sizes.map((_, k) => ({ uvs: true, material: k })),
      materials: sizes.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k } } })),
      textures: sizes.map((side, k) => ({ bytes: jpeg(side, side, { mark: k }), mimeType: 'image/jpeg' })),
    })
    writeFileSync(join(scenes, 'models', 'photos.glb'), new Uint8Array(photos))
    writeFileSync(join(scenes, 'models', 'broken.stl'), new Uint8Array(binaryStl([[[0, 0, 0], [1, 0, 0], [Number.NaN, 1, 0]], ...UNIT_CUBE])))
    const [files] = sceneFilesPlugin({ courseRoot: root })
    const resolveId = files.resolveId as (this: unknown, id: string, importer?: string) => Promise<unknown>
    const load = files.load as (this: unknown, id: string) => Promise<string | null>
    const error = (message: string) => {
      throw new Error(message)
    }
    const context = { resolve: async (id: string) => ({ id: `${slash(join(scenes, id.split('?')[0]))}?${id.split('?')[1]}` }), error }
    const importer = join(scenes, 'gripper.ts')
    /** the module made of a model the scene brings, as the build resolves and loads it */
    const brought = async (id: string) => load.call({ addWatchFile: () => undefined, error }, (await resolveId.call(context, id, importer)) as string)
    expect(await brought('models/steel.glb?inline')).toMatch(/^export default "data:model\/gltf-binary;base64,/)
    const total = brought('models/photos.glb?inline')
    await expect(total).rejects.toThrow(
      /^lysark\/scenes\/gripper\.ts imports lysark\/scenes\/models\/photos\.glb: the model has 16,781,312 pixels of textures in all .* and export again \(docs/,
    )
    const message = await total.catch((thrown: Error) => thrown.message)
    expect(message).not.toContain(slash(root))
    expect(message).not.toMatch(/material:/)
    // with no unit to read it in, points that aren't numbers are still refused
    await expect(brought('models/broken.stl?inline')).rejects.toThrow(
      "lysark/scenes/gripper.ts imports lysark/scenes/models/broken.stl: the model's points aren't all numbers: export it again",
    )
  })

  it("refuse what their code asks for as it runs, which no import shows the build", () => {
    const problem = (code: string) => sceneCodeProblem(parseAst(code) as never)
    expect(problem("const url = new URL('./x.bin', import.meta.url).href")).toMatch(/^uses import\.meta\.url, a file's address/)
    expect(problem('const here = import.meta.url')).toMatch(/^uses import\.meta\.url/)
    expect(problem("const w = new Worker(new URL('./w.ts', import.meta.url), { type: 'module' })")).toMatch(/^starts a worker \(new Worker\)/)
    expect(problem('const w = new Worker(address)')).toMatch(/^starts a worker \(new Worker\), which loads its code from a file of its own/)
    expect(problem('const w = new self.SharedWorker(address)')).toMatch(/^starts a worker \(new SharedWorker\)/)
    expect(problem("const m = await import('./more.ts')")).toMatch(/^imports code as it runs \(import\(\)\)/)
    expect(problem('const m = await import(where)')).toMatch(/^imports code as it runs/)
    expect(problem("import * as lib from 'https://cdn.example.org/lib.js'")).toMatch(/^imports https:\/\/cdn\.example\.org\/lib\.js, an address on the network/)
    expect(problem("export { x } from '//cdn.example.org/lib.js'")).toMatch(/^imports \/\/cdn\.example\.org\/lib\.js/)
    // what only reads like one: a comment, a string, a name of its own, import.meta's other parts
    expect(problem("// new Worker(new URL('./w.ts', import.meta.url))\nconst text = 'import(\"x\") new Worker()'")).toBeNull()
    expect(problem("class Worker {}\nconst plain = new Map()\nconst env = import.meta.env\nimport { x } from './y.ts'")).toBeNull()
    // a Worker of the file's own, made: a class, an import, a parameter; and a library's, whose files the build would make beside the page
    expect(problem('class Worker { run() {} }\nnew Worker().run()')).toBeNull()
    expect(problem("import { Worker } from './jobs.ts'\nexport const job = new Worker()")).toBeNull()
    expect(problem('export const make = (Worker) => new Worker()')).toBeNull()
    expect(problem("import * as threads from 'threads'\nexport const pool = new threads.Worker('x')")).toBeNull()
    expect(problem('const self = { Worker: class {} }\nexport const w = new self.Worker()')).toBeNull()
    expect(problem('export const w = new globalThis.Worker(address)')).toMatch(/^starts a worker \(new Worker\)/)
  })

  it('are checked by a real build, through a link to the course too', async () => {
    const root = course({
      'one.ts': [
        "import limits from './models/limits.json?inline'",
        "import marker from './models/marker.glb?inline'",
        "import notes from './models/notes.txt?raw'",
        "import { helper } from '../helper.ts'",
        'export default { limits, marker, notes, helper }',
      ].join('\n'),
      'one.yaml': 'anchors: [a]\n',
      'models/limits.json': '{"a":1}',
      'models/notes.txt': 'hello',
    })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    writeFileSync(join(scenes, 'models', 'marker.glb'), readFileSync(join(ENGINE, 'test', 'course', 'lectures', 'looks', 'models', 'marker.glb')))
    writeFileSync(join(root, 'lysark', 'helper.ts'), "import worker from './scenes/models/notes.txt?inline'\nexport const helper = worker\n")
    // two links to each other, made by mistake somewhere in the course (junctions on Windows): no place of the course's
    mkdirSync(join(root, 'lectures'))
    symlinkSync(join(root, 'lectures', 'b'), join(root, 'lectures', 'a'), 'junction')
    symlinkSync(join(root, 'lectures', 'a'), join(root, 'lectures', 'b'), 'junction')
    /** the built code, or the build's error */
    const built = async (courseRoot: string, entry: string) => {
      const { build } = await import('vite')
      try {
        const out = await build({
          configFile: false,
          root: courseRoot,
          cacheDir: join(root, '.vite'),
          logLevel: 'silent',
          plugins: [sceneFilesPlugin({ courseRoot })],
          build: { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'out' } },
        })
        const outputs = (Array.isArray(out) ? out : [out]) as Array<{ output: Array<{ type: string; fileName: string; code?: string }> }>
        const chunks = outputs.flatMap((o) => o.output)
        return { files: chunks.map((c) => c.fileName), code: chunks.map((c) => c.code ?? '').join('\n') }
      } catch (thrown) {
        return { error: (thrown as Error).message }
      }
    }
    const data = (type: string, text: string | Buffer) => `data:${type};base64,${Buffer.from(text).toString('base64')}`
    const out = await built(root, join(scenes, 'one.ts'))
    expect(out).toMatchObject({ files: ['out.mjs'] })
    expect(out.code).toContain(data('application/octet-stream', '{"a":1}'))
    expect(out.code).toContain(data('model/gltf-binary', readFileSync(join(scenes, 'models', 'marker.glb'))))
    expect(out.code).toContain('"hello"')
    // the helper's own import, as the scene's
    expect(out.code).toContain(data('application/octet-stream', 'hello'))

    // through a link to the course (a junction on Windows), Vite's ids are the real paths
    const link = join(mkdtempSync(join(tmpdir(), 'lysark-link-')), 'course')
    temp.push(join(link, '..'))
    symlinkSync(root, link, 'junction')
    const linked = await built(link, join(link, COURSE_SCENE_FOLDER, 'one.ts'))
    expect(linked.code).toContain(data('model/gltf-binary', readFileSync(join(scenes, 'models', 'marker.glb'))))
    writeFileSync(join(scenes, 'two.ts'), "import address from './models/marker.glb?url'\nexport default address\n")
    expect((await built(link, join(link, COURSE_SCENE_FOLDER, 'two.ts'))).error).toMatch(
      /lysark\/scenes\/two\.ts imports lysark\/scenes\/models\/marker\.glb as an address \(\?url\)/,
    )

    // and the code itself, after Vite has made it JavaScript and before it turns import.meta.url and workers into files
    writeFileSync(join(scenes, 'three.ts'), "const where: string = new URL('./models/notes.txt', import.meta.url).href\nexport default where\n")
    expect((await built(root, join(scenes, 'three.ts'))).error).toMatch(/lysark\/scenes\/three\.ts uses import\.meta\.url, a file's address/)
    writeFileSync(join(scenes, 'four.ts'), "export const start = (): Worker => new Worker(new URL('./one.ts', import.meta.url))\n")
    expect((await built(root, join(scenes, 'four.ts'))).error).toMatch(/lysark\/scenes\/four\.ts starts a worker \(new Worker\)/)
    // code brought with ?inline is its bytes, which never run: what it would ask for isn't asked
    writeFileSync(join(scenes, 'five.ts'), "import source from './three.ts?inline'\nexport default source\n")
    const five = await built(root, join(scenes, 'five.ts'))
    expect(five.code).toContain(data('application/octet-stream', readFileSync(join(scenes, 'three.ts'))))
    expect(five.code).not.toContain('import.meta.url')

    // code behind a link deeper in the course is the course's own all the same (a junction on Windows)
    const shared = mkdtempSync(join(tmpdir(), 'lysark-shared-'))
    temp.push(shared)
    writeFileSync(join(shared, 'where.ts'), "export const where: string = new URL('./x.bin', import.meta.url).href\n")
    mkdirSync(join(root, 'lysark', 'lib'))
    symlinkSync(shared, join(root, 'lysark', 'lib', 'shared'), 'junction')
    writeFileSync(join(scenes, 'six.ts'), "import { where } from '../lib/shared/where.ts'\nexport default where\n")
    expect((await built(root, join(scenes, 'six.ts'))).error).toMatch(/lysark\/lib\/shared\/where\.ts uses import\.meta\.url/)
    // a scene's own file, which the lecture imports, holds to the limit of the code it imports
    writeFileSync(join(scenes, 'seven.ts'), `export default ${JSON.stringify('A'.repeat(5_000_000))}\n`)
    expect((await built(root, join(scenes, 'seven.ts'))).error).toMatch(
      /lysark\/scenes\/seven\.ts is 5\.00002 MB: the course's code a scene runs, the scene's own file too, may be at most 5 MB/,
    )
  }, 30_000)

  it('are served by lysark dev as by the build, and a file refused at first loads the page again once it changes', async () => {
    const root = course({
      'one.ts': "import notes from './models/notes.txt?raw'\nexport default notes\n",
      'two.ts': "import marker from './models/marker.glb?inline'\nexport default marker\n",
      'three.ts': "import arm from './models/arm.urdf?raw'\nexport default arm\n",
      'four.ts': "import legs from './models/legs.urdf?raw'\nexport default legs\n",
      'five.ts': 'export default (',
      'six.ts': "import big from '../lib/big.ts'\nexport default big\n",
      'models/notes.txt': 'hello',
      'models/marker.glb': 'not a model',
    })
    const scenes = join(root, COURSE_SCENE_FOLDER)
    // text as Windows PowerShell 5.1 writes it, UTF-16
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('<robot/>', 'utf16le')])
    writeFileSync(join(scenes, 'models', 'arm.urdf'), utf16)
    writeFileSync(join(scenes, 'models', 'legs.urdf'), utf16)
    // course code a scene imports, too large: 5.1 MB
    mkdirSync(join(root, 'lysark', 'lib'))
    writeFileSync(join(root, 'lysark', 'lib', 'big.ts'), `export default 1\n//${'x'.repeat(5_100_000 - 20)}\n`)
    // what imports a scene's code in lysark dev, as the scenes module does
    writeFileSync(join(root, 'lecture.ts'), "import four from './lysark/scenes/four.ts'\nimport five from './lysark/scenes/five.ts'\nexport default [four, five]\n")
    const model = readFileSync(join(ENGINE, 'test', 'course', 'lectures', 'looks', 'models', 'marker.glb'))
    const { createServer } = await import('vite')
    const server = await createServer({
      configFile: false,
      root,
      cacheDir: join(root, '.vite'),
      logLevel: 'silent',
      appType: 'custom',
      server: { middlewareMode: true, ws: false, watch: null },
      plugins: [sceneFilesPlugin({ courseRoot: root })],
    })
    // what lysark dev tells the page, Vite's reloads and the plugin's
    const told: string[] = []
    server.ws.send = ((payload: { type: string }) => void told.push(payload.type)) as typeof server.ws.send
    try {
      /** a module as the page asks for it, and the modules it imports, as their addresses name them */
      const serve = async (url: string) => {
        const code = (await server.transformRequest(url))!.code
        const imports = [...code.matchAll(/from "([^"]+)"/g)].map(([, at]) =>
          at.replace(/^\/@id\/__x00__/, '\0').replace(/\?import&/, '?').replace(/\?import$/, ''),
        )
        return { code, imports }
      }
      const failure = async (url: string) => (await serve(url).then(() => null, (error: Error) => error.message))?.split('\n')[0]
      /** what lysark dev tells the page once the file changes: the plugin's at once, Vite's once its update has run */
      const change = async (file: string, bytes: string | Buffer) => {
        told.length = 0
        writeFileSync(join(scenes, file), bytes)
        server.watcher.emit('change', join(scenes, file))
        await new Promise((done) => setTimeout(done, 500))
        return [...told]
      }

      // a text file in lysark/scenes, which Vite's ?raw module watches: not refused as an import of the scene's
      const one = await serve('/lysark/scenes/one.ts')
      expect(one.imports).toHaveLength(1)
      expect((await serve(one.imports[0])).code).toBe('export default "hello"')

      // refused at its first load, so it isn't in Vite's graph, then made right
      const two = await serve('/lysark/scenes/two.ts')
      expect(await failure(two.imports[0])).toMatch(/imports lysark\/scenes\/models\/marker\.glb: the model isn't a binary glTF 2\.0 file/)
      expect(await change('models/marker.glb', model)).toEqual(['full-reload'])
      expect((await serve(two.imports[0])).code).toMatch(/^export default "data:model\/gltf-binary;base64,/)
      // refused as its import was resolved, then made right
      expect(await failure('/lysark/scenes/three.ts')).toMatch(/imports lysark\/scenes\/models\/arm\.urdf as text \(\?raw\), but it is UTF-16 text/)
      expect(await change('models/arm.urdf', '<robot/>')).toEqual(['full-reload'])
      expect((await serve((await serve('/lysark/scenes/three.ts')).imports[0])).code).toBe('export default "<robot/>"')
      // once in Vite's graph, a change is Vite's own to reload, once
      expect(await change('models/marker.glb', 'not a model')).toEqual(['full-reload'])
      expect(await failure(two.imports[0])).toMatch(/the model isn't a binary glTF 2\.0 file/)
      expect(await change('models/marker.glb', model)).toEqual(['full-reload'])
      expect(await change('models/arm.urdf', utf16)).toEqual(['full-reload'])
      // Vite reads the scene's imports again, as it loads the scene again
      expect(await failure('/lysark/scenes/three.ts')).toMatch(/but it is UTF-16 text/)
      // a scene's code as lysark dev loads it, an import of a module Vite has analysed, whose first making
      // failed, so Vite never analysed it and its update stops there: its import refused, then brought
      // another way, as the message says; a syntax error, then put right. (One the page asks for itself,
      // as the scenes above, Vite reloads on its own)
      expect((await serve('/lecture.ts')).imports).toEqual(['/lysark/scenes/four.ts', '/lysark/scenes/five.ts'])
      expect(await failure('/lysark/scenes/four.ts')).toMatch(/imports lysark\/scenes\/models\/legs\.urdf as text \(\?raw\)/)
      expect(await change('four.ts', "import legs from './models/legs.urdf?inline'\nexport default legs\n")).toEqual(['full-reload'])
      expect((await serve('/lysark/scenes/four.ts')).imports).toHaveLength(1)
      expect(await failure('/lysark/scenes/five.ts')).toBeDefined()
      expect(await change('five.ts', 'export default 5\n')).toEqual(['full-reload'])
      expect((await serve('/lysark/scenes/five.ts')).code).toMatch(/export default 5/)
      // once analysed, Vite's own, once: broken, and put right again
      expect(await change('five.ts', 'export default (')).toEqual(['full-reload'])
      expect(await change('five.ts', 'export default 6\n')).toEqual(['full-reload'])
      // the course's code a scene imports, refused for its size as its import resolved, then made smaller
      expect(await failure('/lysark/scenes/six.ts')).toMatch(/imports lysark\/lib\/big\.ts, which is 5\.1 MB/)
      expect(await change('../lib/big.ts', 'export default 1\n')).toEqual(['full-reload'])
      expect((await serve('/lysark/scenes/six.ts')).imports).toHaveLength(1)
      // and a file never refused, which no module is: nothing to load again
      expect(await change('models/other.txt', 'x')).toEqual([])
    } finally {
      await server.close()
    }
  }, 30_000)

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

describe("a course's own widgets (docs/course-widgets.md)", () => {
  const temp: string[] = []
  afterAll(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
  /** a course whose lysark/widgets has these files */
  const course = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'lysark-course-'))
    temp.push(root)
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, COURSE_WIDGET_FOLDER, path, '..'), { recursive: true })
      writeFileSync(join(root, COURSE_WIDGET_FOLDER, path), text)
    }
    return root
  }
  const METER = 'params:\n  bind: { type: channel, required: true }\n'
  /** the build's compiles, the scenes and widgets as before the plugin made in the test */
  const reset = () => {
    useScenes(engineScenes(ENGINE))
    useWidgetDescriptions(engineWidgets(ENGINE))
  }

  it("are read from the course's lysark/widgets, by path from the course, and marked as the course's", () => {
    expect(courseWidgets(TEST_COURSE)).toEqual([
      {
        type: 'gauge',
        path: 'lysark/widgets/gauge.yaml',
        params: [
          { name: 'bind', type: 'channel', fields: ['measured', 'setpoint', 'error'], required: true },
          { name: 'range', type: 'range', required: true },
          { name: 'label', type: 'text' },
        ],
        course: true,
      },
    ])
    expect(courseWidgets(join(TEST_COURSE, 'lectures'))).toEqual([])
    expect(courseWidgets(ENGINE)).toEqual([])
  })

  it("hold to the rules of the course's scenes: each .ts a widget, its description beside it", () => {
    expect(() => courseWidgets(course({ 'meter.ts': '' }))).toThrow(
      'lysark/widgets/meter.ts has no meter.yaml beside it: each .ts in lysark/widgets is a widget, and its description says what slides ' +
        'may write in it (docs/course-widgets.md). Code the widgets share goes in a folder inside lysark/widgets.',
    )
    expect(() => courseWidgets(course({ 'meter.yaml': METER }))).toThrow(
      "lysark/widgets/meter.yaml has no meter.ts beside it: a widget's code is beside its description (docs/course-widgets.md)",
    )
    expect(() => courseWidgets(course({ 'meter.TS': '', 'meter.yaml': METER }))).toThrow(
      "lysark/widgets/meter.TS: a widget's code ends in .ts, in lower case (docs/course-widgets.md)",
    )
    // code they share in a folder, and a .d.ts, aren't widgets
    expect(courseWidgets(course({ 'meter.ts': '', 'meter.yaml': METER, 'shared/draw.ts': '', 'files.d.ts': '' })).map((d) => d.type)).toEqual(['meter'])
    // a description's own mistake, with its line, by its path from the course
    expect(() => courseWidgets(course({ 'meter.ts': '', 'meter.yaml': 'params:\n  bind: { type: chanel }\n' }))).toThrow(
      /^lysark\/widgets\/meter\.yaml, line 2: /,
    )
  })

  it('take the place of an engine widget of their type, described or checked by code, which the build warns about', () => {
    const mine = (type: string) => ({ type, path: `lysark/widgets/${type}.yaml`, params: [], course: true as const })
    expect(engineCodeWidgetTypes()).toEqual(['slider', 'curve', 'path', 'toggle', 'transport', 'compare', 'jointgraph'])
    const { widgets, replaced } = mergeWidgets(engineWidgets(ENGINE), [mine('curve'), mine('gauge'), mine('plot'), mine('slider')])
    expect(widgets.map((d) => d.path)).toEqual(['lysark/widgets/curve.yaml', 'lysark/widgets/gauge.yaml', 'lysark/widgets/plot.yaml', 'lysark/widgets/slider.yaml'])
    expect(replaced).toEqual(['plot', 'slider', 'curve'])

    const root = course({ 'curve.ts': '', 'curve.yaml': METER, 'plot.ts': '', 'plot.yml': METER })
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: root })
    try {
      const warn = vi.fn()
      ;(plugin.configResolved as (config: unknown) => void)({ logger: { warn } })
      expect(warn.mock.calls).toEqual([
        ["lysark/widgets/plot.yml takes the place of the engine's widget 'plot': slides with a 'plot' widget get the course's (docs/course-widgets.md)"],
        ["lysark/widgets/curve.yaml takes the place of the engine's widget 'curve': slides with a 'curve' widget get the course's (docs/course-widgets.md)"],
      ])
      // the editor runtime gets the course's builders, from its folder
      const load = plugin.load as (id: string) => string
      const at = (name: string) => JSON.stringify(slash(join(root, 'lysark', 'widgets', name)))
      expect(load(`\0${WIDGETS_MODULE}`)).toBe(`import widget0 from ${at('curve.ts')}\nimport widget1 from ${at('plot.ts')}\nexport const widgets = { "curve": widget0, "plot": widget1 }`)
      // the build's compiles check a curve by the course's description, not robotics', and a lecture with one carries no robotics
      const { slides } = compileLecture('---\nscene: arm\nwidgets:\n  - type: curve\n    bind: joint1\n---\n')
      expect(slides[0].widgets).toEqual([{ type: 'curve', bind: 'joint1' }])
      expect(modulesUsedBy(slides)).toEqual([])
      expect(() => compileLecture('---\nscene: arm\nwidgets:\n  - type: curve\n    bind: joint1\n    profile: cubic\n---\n')).toThrow(
        "slides: slide 1 curve widget has unknown key 'profile'",
      )
      // robotics' other widgets are its own still
      expect(modulesUsedBy(compileLecture('---\nscene: arm\nwidgets:\n  - type: jointgraph\n---\n').slides)).toEqual([ENGINE_MODULES[0]])
    } finally {
      reset()
    }
    // the slider's check is code, and a course's slider is checked by its description instead
    const slider = scenesPlugin({ engineRoot: ENGINE, courseRoot: course({ 'slider.ts': '', 'slider.yaml': 'params:\n  bind: { type: channel, required: true }\n  step: { type: number }\n' }) })
    try {
      expect(slider.name).toBe('lysark-scenes')
      const { slides } = compileLecture('---\nscene: arm\nwidgets:\n  - type: slider\n    bind: joint1\n    step: 0.1\n---\n')
      expect(slides[0].widgets).toEqual([{ type: 'slider', bind: 'joint1', step: 0.1 }])
      expect(() => compileLecture('---\nscene: arm\nwidgets:\n  - type: slider\n    bind: joint1\n    pid: { kp: 1 }\n---\n')).toThrow(
        "slides: slide 1 slider widget has unknown key 'pid'",
      )
    } finally {
      reset()
    }
  })

  it("bring files, and are refused what a scene is, said of a widget", async () => {
    const root = course({ 'meter.yaml': METER, 'meter.ts': "import worker from './count.ts?worker'\nexport default worker\n", 'count.ts': '' })
    const widgets = join(root, COURSE_WIDGET_FOLDER)
    const shown = (file: string) => slash(relative(root, file))
    expect(sceneImportProblem(`${slash(join(widgets, 'count.ts'))}?url`, join(widgets, 'meter.ts'), shown, 'widget')).toBe(
      "lysark/widgets/meter.ts imports lysark/widgets/count.ts as an address (?url), which is the dev server's in lysark dev and a data: URL in " +
        'the lecture file, so the widget would run one way in dev and another in the lecture file (loadModel reads only a data: URL): ' +
        'import it with ?inline (its bytes, as a data: URL, for a model or an image) or ?raw (its text) (docs/course-widgets.md, "Files a widget brings")',
    )
    expect(sceneCodeProblem(parseAst('new Worker("x.js")') as never, 'widget')).toBe(
      "starts a worker (new Worker), which loads its code from a file of its own, and a lecture file opened from disk can't start one: a widget's code runs in the page",
    )
    // and in a build, the widget's file as the lecture imports it
    const { build } = await import('vite')
    const out = await build({
      configFile: false,
      root,
      cacheDir: join(root, '.vite'),
      logLevel: 'silent',
      plugins: [sceneFilesPlugin({ courseRoot: root })],
      build: { write: false, minify: false, lib: { entry: join(widgets, 'meter.ts'), formats: ['es'], fileName: 'out' } },
    }).then(
      () => null,
      (thrown: Error) => thrown.message,
    )
    expect(out).toContain(
      "lysark/widgets/meter.ts imports lysark/widgets/count.ts as a worker, which a lecture file opened from disk can't start: a widget's code runs in the page (docs/course-widgets.md, \"Files a widget brings\")",
    )
  })

  /** the error a build of `entry` in the course gives, or null */
  const buildError = async (root: string, entry: string) => {
    const { build } = await import('vite')
    return build({
      configFile: false,
      root,
      cacheDir: join(root, '.vite'),
      logLevel: 'silent',
      plugins: [sceneFilesPlugin({ courseRoot: root })],
      build: { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'out' } },
    }).then(
      () => null,
      (thrown: Error) => thrown.message,
    )
  }

  it('are checked though a link from elsewhere in the course leads into their folder (a junction on Windows)', async () => {
    const root = course({ 'meter.yaml': METER, 'meter.ts': 'export default () => null\n', 'shared/count.ts': "export const start = () => new Worker('x.js')\n" })
    const widgets = join(root, COURSE_WIDGET_FOLDER)
    mkdirSync(join(root, 'lectures'))
    // the link's place, longer than lysark/widgets', is a widget's as what it leads to is
    symlinkSync(join(widgets, 'shared'), join(root, 'lectures', 'shared'), 'junction')
    expect(await buildError(root, join(widgets, 'shared', 'count.ts'))).toMatch(
      /shared\/count\.ts starts a worker \(new Worker\), which loads its code from a file of its own, and a lecture file opened from disk can't start one: a widget's code runs in the page/,
    )
    // a link inside lysark/scenes that leads into lysark/widgets (in a course of its own, as the link
    // above would name the folder first): the code there is a widget's still, as the widget's own
    // builder imports it
    const other = course({
      'meter.yaml': METER,
      'meter.ts': "import { start } from './shared/count.ts'\nexport default start\n",
      'shared/count.ts': "export const start = () => new Worker('x.js')\n",
    })
    mkdirSync(join(other, COURSE_SCENE_FOLDER))
    symlinkSync(join(other, COURSE_WIDGET_FOLDER, 'shared'), join(other, COURSE_SCENE_FOLDER, 'wshared'), 'junction')
    expect(await buildError(other, join(other, COURSE_WIDGET_FOLDER, 'meter.ts'))).toMatch(
      /count\.ts starts a worker \(new Worker\).*: a widget's code runs in the page/,
    )
  }, 30_000)

  it('are checked through such a link when the course itself is reached through one (a junction on Windows)', async () => {
    const base = mkdtempSync(join(tmpdir(), 'lysark-jcourse-'))
    temp.push(base)
    const real = join(base, 'real-course')
    const widgets = join(real, COURSE_WIDGET_FOLDER)
    mkdirSync(join(widgets, 'shared'), { recursive: true })
    writeFileSync(join(widgets, 'meter.yaml'), METER)
    writeFileSync(join(widgets, 'meter.ts'), 'export default () => null\n')
    writeFileSync(join(widgets, 'shared', 'count.ts'), "export const start = () => new Worker('x.js')\n")
    const linked = join(base, 'jcourse')
    symlinkSync(real, linked, 'junction')
    // the link names the folder through the course's link; what it leads to is the real folder,
    // which the course's lysark/widgets, as given, isn't
    mkdirSync(join(real, 'lectures'))
    symlinkSync(join(linked, COURSE_WIDGET_FOLDER, 'shared'), join(real, 'lectures', 'shared'), 'junction')
    expect(await buildError(linked, join(linked, COURSE_WIDGET_FOLDER, 'shared', 'count.ts'))).toMatch(
      /count\.ts starts a worker \(new Worker\).*: a widget's code runs in the page/,
    )
  }, 30_000)

  // a link to a widget's or a scene's own file, elsewhere in the course: Windows only lets an
  // administrator, or developer mode, make a link to a file, so there the test says so and stops
  const fileLinks = (() => {
    const dir = mkdtempSync(join(tmpdir(), 'lysark-filelink-'))
    temp.push(dir)
    writeFileSync(join(dir, 'a.ts'), '')
    try {
      symlinkSync(join(dir, 'a.ts'), join(dir, 'b.ts'), 'file')
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error
      return false
    }
  })()
  it.runIf(fileLinks)("are checked though a link to their file is elsewhere in the course, as a scene's are", async () => {
    const worker = "export default () => new Worker('x.js')\n"
    const root = course({ 'meter.yaml': METER, 'meter.ts': worker })
    mkdirSync(join(root, COURSE_SCENE_FOLDER))
    writeFileSync(join(root, COURSE_SCENE_FOLDER, 'cart.ts'), worker)
    writeFileSync(join(root, COURSE_SCENE_FOLDER, 'cart.yaml'), 'anchors: [cart]\n')
    mkdirSync(join(root, 'lectures'))
    symlinkSync(join(root, COURSE_WIDGET_FOLDER, 'meter.ts'), join(root, 'lectures', 'meter.ts'), 'file')
    symlinkSync(join(root, COURSE_SCENE_FOLDER, 'cart.ts'), join(root, 'lectures', 'cart.ts'), 'file')
    expect(await buildError(root, join(root, COURSE_WIDGET_FOLDER, 'meter.ts'))).toMatch(/meter\.ts starts a worker \(new Worker\).*: a widget's code runs in the page/)
    expect(await buildError(root, join(root, COURSE_SCENE_FOLDER, 'cart.ts'))).toMatch(/cart\.ts starts a worker \(new Worker\).*: a scene's code runs in the page/)
  }, 30_000)
})

describe("a course's own scripts (docs/course-scripts.md)", () => {
  const temp: string[] = []
  afterAll(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
  /** a course whose lysark/scripts has these files */
  const course = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), 'lysark-course-'))
    temp.push(root)
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(root, COURSE_SCRIPT_FOLDER, path, '..'), { recursive: true })
      writeFileSync(join(root, COURSE_SCRIPT_FOLDER, path), text)
    }
    return root
  }
  /** the build's compiles, the scenes, widgets and scripts as before the plugin made in the test */
  const reset = () => {
    useScenes(engineScenes(ENGINE))
    useWidgetDescriptions(engineWidgets(ENGINE))
    useScriptDescriptions([])
  }

  it("are read from the course's lysark/scripts, by path from the course; the engine has none", () => {
    expect(courseScripts(TEST_COURSE)).toEqual([
      {
        name: 'sway',
        path: 'lysark/scripts/sway.yaml',
        drives: ['x'],
        params: [
          { name: 'amplitude', type: 'number', default: 0.2, atLeast: 0, unit: 'm' },
          { name: 'period', type: 'number', default: 2, above: 0, unit: 'seconds' },
        ],
      },
    ])
    expect(courseScripts(join(TEST_COURSE, 'lectures'))).toEqual([])
    expect(courseScripts(ENGINE)).toEqual([])
    expect(scriptCodePath(courseScripts(TEST_COURSE)[0], '/course')).toBe('/course/lysark/scripts/sway.ts')
  })

  it("hold to the rules of the course's scenes: each .ts a script, its description beside it", () => {
    expect(() => courseScripts(course({ 'wave.ts': '' }))).toThrow(
      'lysark/scripts/wave.ts has no wave.yaml beside it: each .ts in lysark/scripts is a script, and its description says the joints ' +
        'it drives and the settings slides may give it (docs/course-scripts.md). Code the scripts share goes in a folder inside lysark/scripts.',
    )
    expect(() => courseScripts(course({ 'wave.yaml': '' }))).toThrow(
      "lysark/scripts/wave.yaml has no wave.ts beside it: a script's code is beside its description (docs/course-scripts.md)",
    )
    expect(() => courseScripts(course({ 'wave.TS': '', 'wave.yaml': '' }))).toThrow("lysark/scripts/wave.TS: a script's code ends in .ts, in lower case (docs/course-scripts.md)")
    // code they share in a folder, and a .d.ts, aren't scripts
    expect(courseScripts(course({ 'wave.ts': '', 'wave.yaml': '', 'shared/maths.ts': '', 'files.d.ts': '' })).map((d) => d.name)).toEqual(['wave'])
    // a description's own mistake, with its line, by its path from the course
    expect(() => courseScripts(course({ 'wave.ts': '', 'wave.yaml': 'drive: [x]\n' }))).toThrow(
      "lysark/scripts/wave.yaml, line 1: 'drive' isn't part of a script's description. Did you mean 'drives'? It has: drives, params",
    )
  })

  it("are what the build checks a slide's script: by, and give the editor runtime every script with the joints it drives", () => {
    const root = course({ 'wave.ts': '', 'wave.yaml': 'drives: [joint1]\nparams:\n  height: { type: number, default: 0.1 }\n', 'still.ts': '', 'still.yaml': '' })
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: root })
    try {
      const load = plugin.load as (id: string) => string
      const resolve = plugin.resolveId as (id: string) => string | null
      expect(resolve(SCRIPTS_MODULE)).toBe(`\0${SCRIPTS_MODULE}`)
      expect(resolve(SCRIPT_DESCRIPTIONS_MODULE)).toBe(`\0${SCRIPT_DESCRIPTIONS_MODULE}`)
      const at = (name: string) => JSON.stringify(slash(join(root, 'lysark', 'scripts', name)))
      expect(load(`\0${SCRIPTS_MODULE}`)).toBe(
        `import script0 from ${at('still.ts')}\nimport script1 from ${at('wave.ts')}\n` +
          'export const scripts = { "still": { script: script0, drives: [] }, "wave": { script: script1, drives: ["joint1"] } }',
      )
      expect(JSON.parse(load(`\0${SCRIPT_DESCRIPTIONS_MODULE}`).replace('export const descriptions = ', '')).map((d: { name: string }) => d.name)).toEqual([
        'still',
        'wave',
      ])
      const { slides } = compileLecture('---\nscene: arm\nscript: wave\n---\n')
      expect(slides[0].script).toEqual({ name: 'wave', height: 0.1 })
      expect(() => compileLecture('---\nscene: arm\njoints: { joint1: 0.2 }\nscript: wave\n---\n')).toThrow(
        /^slides\.md, line 3: slide 1 sets the joint 'joint1' in joints:, which its script 'wave' drives \(lysark\/scripts\/wave\.yaml\)/,
      )
      // a script uses no engine module
      expect(modulesUsedBy(slides)).toEqual([])
    } finally {
      reset()
    }
    // without the folder, the course has none, and the editor runtime's module gives none
    const none = scenesPlugin({ engineRoot: ENGINE, courseRoot: course({}) })
    try {
      expect((none.load as (id: string) => string)(`\0${SCRIPTS_MODULE}`)).toBe('export const scripts = {  }')
      expect(() => compileLecture('---\nscene: arm\nscript: wave\n---\n')).toThrow(/but the course has no scripts: a script is lysark\/scripts\/wave\.ts/)
    } finally {
      reset()
    }
  })

  it('start lysark dev afresh when a description changes, comes or goes, or a script comes or goes', () => {
    const plugin = scenesPlugin({ engineRoot: ENGINE, courseRoot: TEST_COURSE })
    try {
      let changed: (event: string, file: string) => void = () => undefined
      const added: string[] = []
      const restart = vi.fn(async () => undefined)
      const server = { watcher: { add: (folder: string) => added.push(folder), on: (_: string, handler: typeof changed) => (changed = handler) }, restart }
      ;(plugin.configureServer as (server: unknown) => void)(server)
      const scripts = join(TEST_COURSE, 'lysark', 'scripts')
      expect(added).toContain(slash(scripts))
      const restarts = (event: string, file: string) => {
        restart.mockClear()
        changed(event, file)
        return restart.mock.calls.length
      }
      expect(restarts('change', join(scripts, 'sway.yaml'))).toBe(1)
      expect(restarts('add', join(scripts, 'wave.ts'))).toBe(1)
      expect(restarts('unlink', join(scripts, 'sway.ts'))).toBe(1)
      // a change in a script's code is Vite's own, and code the scripts share isn't a script
      expect(restarts('change', join(scripts, 'sway.ts'))).toBe(0)
      expect(restarts('add', join(scripts, 'shared', 'maths.ts'))).toBe(0)
    } finally {
      reset()
    }
  })

  it('bring files, and are refused what a scene is, said of a script', async () => {
    const root = course({ 'wave.yaml': '', 'wave.ts': "import worker from './count.ts?worker'\nexport default worker\n", 'count.ts': '' })
    const scripts = join(root, COURSE_SCRIPT_FOLDER)
    const shown = (file: string) => slash(relative(root, file))
    expect(sceneImportProblem(`${slash(join(scripts, 'count.ts'))}?url`, join(scripts, 'wave.ts'), shown, 'script')).toMatch(
      /^lysark\/scripts\/wave\.ts imports lysark\/scripts\/count\.ts as an address \(\?url\).*so the script would run one way in dev.*\(docs\/course-scripts\.md, "Files a script brings"\)$/,
    )
    expect(sceneCodeProblem(parseAst('new Worker("x.js")') as never, 'script')).toBe(
      "starts a worker (new Worker), which loads its code from a file of its own, and a lecture file opened from disk can't start one: a script's code runs in the page",
    )
    // and in a build, the script's file as the lecture imports it
    const { build } = await import('vite')
    const out = await build({
      configFile: false,
      root,
      cacheDir: join(root, '.vite'),
      logLevel: 'silent',
      plugins: [sceneFilesPlugin({ courseRoot: root })],
      build: { write: false, minify: false, lib: { entry: join(scripts, 'wave.ts'), formats: ['es'], fileName: 'out' } },
    }).then(
      () => null,
      (thrown: Error) => thrown.message,
    )
    expect(out).toContain(
      "lysark/scripts/wave.ts imports lysark/scripts/count.ts as a worker, which a lecture file opened from disk can't start: a script's code runs in the page (docs/course-scripts.md, \"Files a script brings\")",
    )
  }, 30_000)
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
