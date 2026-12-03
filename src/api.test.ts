import { describe, expect, it } from 'vitest'
import * as three from 'three'
import * as api from './api'
import apiText from './api.ts?raw'

/**
 * `lysark/api`'s names (docs/api.md). The engine's tags version them: removing
 * or renaming one is a major tag, adding one a minor tag. A change here is a
 * change to that promise, so it says which tag the release needs.
 */
const VALUES = [
  'PID',
  'PidChannel',
  'THREE',
  'buildStage',
  'channelNamed',
  'createSlider',
  'disposeSceneGraph',
  'inLanguage',
  'sceneColor',
  'themeColor',
  'themeFont',
]

const TYPES = [
  'CompiledSlide',
  'EngineHost',
  'EngineModule',
  'Feature',
  'Features',
  'GainDefaults',
  'PidChannelOptions',
  'PidParams',
  'SceneInstance',
  'SceneModule',
  'Slider',
  'SliderOptions',
  'SlideEntry',
  'SlideTargets',
  'WidgetBuilder',
  'WidgetBuilders',
  'WidgetContext',
  'WidgetHandle',
  'WidgetSpec',
  'WidgetSpecs',
]

/**
 * the names api.ts exports, as values and as types only, from its text (types
 * leave nothing at run time to list), and every `export` that isn't one of the
 * two forms read here (`export * as X from`, `export [type] { ... } from`): one
 * such as `export type * from` or an `export interface` would add names this
 * can't list, so api.ts is to use these two forms only
 */
function exported(text: string): { values: string[]; types: string[]; unread: string[] } {
  const values: string[] = []
  const types: string[] = []
  const read = new Set<number>()
  for (const m of text.matchAll(/^export \* as (\w+) from '[^']+'/gm)) {
    values.push(m[1])
    read.add(m.index)
  }
  for (const m of text.matchAll(/^export (type )?\{([^}]*)\} from '[^']+'/gm)) {
    read.add(m.index)
    for (const raw of m[2].split(',').map((s) => s.trim()).filter(Boolean)) {
      const name = raw.replace(/^type /, '').split(/\s+as\s+/).pop()!
      ;(m[1] || raw.startsWith('type ') ? types : values).push(name)
    }
  }
  const unread = [...text.matchAll(/^export\b.*$/gm)].filter((m) => !read.has(m.index)).map((m) => m[0])
  return { values: values.sort(), types: types.sort(), unread }
}

describe('lysark/api', () => {
  it('exports the pinned names', () => {
    const { values, types, unread } = exported(apiText)
    expect(unread).toEqual([])
    expect(values).toEqual([...VALUES].sort())
    expect(types).toEqual([...TYPES].sort())
  })

  it('reads every export form it allows, and no other', () => {
    const text = "export * as T from 't'\nexport { a, type B } from './a'\nexport type {\n  C,\n  D as E,\n} from './c'\n"
    expect(exported(text)).toEqual({ values: ['T', 'a'], types: ['B', 'C', 'E'], unread: [] })
    for (const other of ["export type * from './x'", "export * from './x'", 'export interface X {}', 'export type X = number', 'export const x = 1']) {
      expect(exported(`${other}\n`).unread, other).toEqual([other])
    }
  })

  it('has every value it names', () => {
    expect(Object.keys(api).sort()).toEqual([...VALUES].sort())
    for (const name of VALUES) expect(api[name as keyof typeof api], name).toBeDefined()
  })

  it('hands out the engine’s own three.js', () => {
    expect(api.THREE.Mesh).toBe(three.Mesh)
  })
})
