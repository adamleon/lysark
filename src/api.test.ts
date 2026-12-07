import { describe, expect, it } from 'vitest'
import * as three from 'three'
import ts from 'typescript'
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
  'loadModel',
  'parseBinding',
  'readField',
  'sceneColor',
  'themeColor',
  'themeFont',
]

const TYPES = [
  'ChannelField',
  'CompiledSlide',
  'EngineHost',
  'EngineModule',
  'Feature',
  'Features',
  'GainDefaults',
  'ParsedBinding',
  'PidChannelOptions',
  'PidParams',
  'SceneInstance',
  'SceneModule',
  'Script',
  'ScriptEntry',
  'ScriptSpec',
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
 * the names api.ts exports, as values and as types only, read with
 * TypeScript's parser (types leave nothing at run time to list), and every
 * statement that isn't one of the two forms read here (`export * as X from`,
 * `export [type] { ... } from`), wherever it sits on its line: one such as
 * `export type * from` or an `export interface` would add names this can't
 * list, so api.ts holds these two forms and nothing else
 */
function exported(text: string): { values: string[]; types: string[]; unread: string[] } {
  const values: string[] = []
  const types: string[] = []
  const unread: string[] = []
  const file = ts.createSourceFile('api.ts', text, ts.ScriptTarget.Latest)
  for (const statement of file.statements) {
    const reexport = ts.isExportDeclaration(statement) && statement.moduleSpecifier ? statement : undefined
    const clause = reexport?.exportClause
    if (reexport && clause && ts.isNamespaceExport(clause) && !reexport.isTypeOnly) values.push(clause.name.text)
    else if (reexport && clause && ts.isNamedExports(clause)) {
      for (const element of clause.elements) (reexport.isTypeOnly || element.isTypeOnly ? types : values).push(element.name.text)
    } else unread.push(statement.getText(file))
  }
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
      // not at the start of its line: indented, after a comment, or second on a line
      expect(exported(`  ${other}\n`).unread, other).toEqual([other])
      expect(exported(`/* a note */ ${other}\n`).unread, other).toEqual([other])
      expect(exported(`export { a } from './a'; ${other}\n`), other).toEqual({ values: ['a'], types: [], unread: [other] })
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
