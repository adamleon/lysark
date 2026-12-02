import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compileLecture } from './src/compiler/compile-slides'
import { sceneDescription, sceneNames } from './src/scenes/catalogue'
import {
  ENGINE_MODULES,
  MODULES_COMPILE,
  MODULES_EDITOR,
  MODULES_RUNTIME,
  engineModuleCompiles,
  engineModuleEditors,
  engineModuleRuntimes,
  engineScenes,
  scenesPlugin,
} from './vite-plugin-scenes'
import robotics from './src/robotics/compile'

const ENGINE = import.meta.dirname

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

describe("the engine's modules", () => {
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
  it("runs every engine scene and labels each of the scene's anchors, so lysark check compares them all", () => {
    const text = readFileSync(join(ENGINE, 'test', 'course', 'lectures', 'every-scene', 'slides.md'), 'utf8')
    const { slides } = compileLecture(text, {})
    const run = slides.filter((slide) => slide.scene !== undefined)
    expect(run.map((slide) => slide.scene).sort()).toEqual(sceneNames())
    for (const slide of run) {
      expect(slide.anchored.map((label) => label.anchor), slide.scene).toEqual(sceneDescription(slide.scene!)!.anchors)
    }
    expect(slides.at(-1)!.scene).toBeUndefined()
  })
})
