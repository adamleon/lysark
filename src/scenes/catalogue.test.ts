import { describe, expect, it } from 'vitest'
import { descriptions } from 'virtual:lysark-scene-descriptions'
import { modules } from 'virtual:lysark-scenes'
import { sceneDescription, sceneJoints, sceneModulePath, sceneNames, useScenes } from './catalogue'

/** every source file under src/, as text, by its path from the engine's folder */
const SOURCES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../**/*.ts', { query: '?raw', import: 'default', eager: true })).map(([key, text]) => [
    key.replace(/^\.\.\//, 'src/').replace(/^\.\//, 'src/scenes/'),
    text,
  ]),
)

/** the names in a scene's `anchors: { … }` */
function anchorsIn(source: string): string[] {
  const block = /\banchors: \{([^}]*)\}/.exec(source)
  if (!block) throw new Error("no 'anchors: { … }' in the scene's source")
  return block[1]
    .split(',')
    .map((entry) => entry.split(':')[0].trim())
    .filter((name) => name !== '')
}

describe('the scene catalogue', () => {
  it("has the engine's scenes, from their descriptions (src/test-setup.ts fills it)", () => {
    expect(sceneNames()).toEqual(['agilus', 'agilus-duo', 'arm', 'pendulum'])
    expect(sceneJoints('pendulum')).toEqual([{ name: 'swing', min: -2.6, max: 2.6 }])
    expect(sceneJoints('nope')).toEqual([])
    expect(sceneDescription('nope')).toBeUndefined()
    expect(sceneModulePath('arm')).toBe('src/robotics/scenes/arm.ts')
  })

  it("has each scene's code beside its description, and the code's id is the scene's name", () => {
    for (const { name, path } of descriptions) {
      expect(SOURCES[sceneModulePath(name)!], `${path}: no ${sceneModulePath(name)} beside it`).toBeDefined()
      expect(modules[name]?.id, name).toBe(name)
    }
    expect(Object.keys(modules).sort()).toEqual(sceneNames())
  })

  it("names the anchors each scene's code has", () => {
    for (const { name, anchors } of descriptions) expect(anchors, name).toEqual(anchorsIn(SOURCES[sceneModulePath(name)!]))
  })

  it("agrees with the pendulum's constants", () => {
    const swing = /swing: new PidChannel\(\{[\s\S]*?min: (-?[\d.]+),\s*max: (-?[\d.]+)/.exec(SOURCES['src/scenes/pendulum.ts'])!
    expect(sceneJoints('pendulum')).toEqual([{ name: 'swing', min: Number(swing[1]), max: Number(swing[2]) }])
  })

  it('is what it was last given', () => {
    try {
      useScenes([{ name: 'only', path: 'x/only.yaml', joints: [], channels: [], anchors: ['a'], parents: ['a'] }])
      expect(sceneNames()).toEqual(['only'])
      expect(sceneModulePath('only')).toBe('x/only.ts')
    } finally {
      useScenes(descriptions)
    }
  })
})
