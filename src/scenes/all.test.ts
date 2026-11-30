import { describe, expect, it } from 'vitest'
import { ALL_SCENES } from './all'
import { SCENE_FILES, SCENE_NAMES } from './registry'

describe('scene lists', () => {
  it('ALL_SCENES matches the registry, and each key is the module id', () => {
    expect(Object.keys(ALL_SCENES).sort()).toEqual([...SCENE_NAMES].sort())
    for (const [name, module] of Object.entries(ALL_SCENES)) expect(module.id).toBe(name)
  })

  it('SCENE_FILES names a file for every scene, the one the build imports', () => {
    expect(Object.keys(SCENE_FILES).sort()).toEqual([...SCENE_NAMES].sort())
    // every .ts file under src/, by its path from the engine's folder (this folder's own come as ./x.ts)
    const files = new Set(
      Object.keys(import.meta.glob('../**/*.ts')).map((key) => key.replace(/^\.\//, 'src/scenes/').replace(/^\.\.\//, 'src/')),
    )
    for (const path of Object.values(SCENE_FILES)) expect(files.has(path), path).toBe(true)
  })
})
