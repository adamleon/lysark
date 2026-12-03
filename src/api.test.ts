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

/** the names api.ts exports, as values and as types only, from its text (types leave nothing at run time to list) */
function exported(text: string): { values: string[]; types: string[] } {
  const values: string[] = []
  const types: string[] = []
  for (const m of text.matchAll(/^export \* as (\w+) from/gm)) values.push(m[1])
  for (const m of text.matchAll(/^export (type )?\{([^}]*)\} from/gm)) {
    for (const raw of m[2].split(',').map((s) => s.trim()).filter(Boolean)) {
      const name = raw.replace(/^type /, '').split(/\s+as\s+/).pop()!
      ;(m[1] || raw.startsWith('type ') ? types : values).push(name)
    }
  }
  return { values: values.sort(), types: types.sort() }
}

describe('lysark/api', () => {
  it('exports the pinned names', () => {
    const { values, types } = exported(apiText)
    expect(values).toEqual([...VALUES].sort())
    expect(types).toEqual([...TYPES].sort())
  })

  it('has every value it names', () => {
    expect(Object.keys(api).sort()).toEqual([...VALUES].sort())
    for (const name of VALUES) expect(api[name as keyof typeof api], name).toBeDefined()
  })

  it('hands out the engine’s own three.js', () => {
    expect(api.THREE.Mesh).toBe(three.Mesh)
  })
})

describe('the name lysark/api', () => {
  it('is this file, in the one copy the engine runs', async () => {
    const named = await import('lysark/api')
    expect(named.PidChannel).toBe(api.PidChannel)
    expect(named.THREE).toBe(api.THREE)
  })
})
