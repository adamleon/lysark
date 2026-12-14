import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ANCHORED_KEYS,
  CAMERA_KEYS,
  compileLecture,
  ENGINE_CODE_WIDGET_TYPES,
  IDLE_KEYS,
  PID_KEYS,
  SLIDER_KEYS,
  slideKeys,
  SPRING_KEYS,
  VECTOR_KEYS,
} from './src/compiler/compile-slides'
import { IMAGE_TYPES } from './src/compiler/image-types'
import { MEDIA_TYPES } from './src/compiler/media-types'
import { scriptDescriptions, useScriptDescriptions } from './src/compiler/script-descriptions'
import { DEFAULT_SETTINGS } from './src/course/course-settings'
import { BUILT_IN_KEYS, SCENE_ONLY_BUILT_INS } from './src/compiler/slide-keys'
import { moduleWidgetCheckers } from './src/compiler/widget-checkers'
import { widgetDescriptions } from './src/compiler/widget-descriptions'
import { layoutNames } from './src/engine/layouts'
import type { CompiledSlide } from './src/engine/slide-types'
import { TRAJECTORY_KEYS, WIDGET_KEYS } from './src/robotics/compile'
import { PROFILES } from './src/robotics/time-scaling'
import { sceneChannels, sceneDescription, sceneJoints, sceneNames, useScenes } from './src/scenes/catalogue'
import { deckModuleCode, lectureTitle } from './vite-plugin-lecture'
import { courseScenes, courseScripts } from './vite-plugin-scenes'

/**
 * docs/slides.md, the reference for a lecture's slides.md, held to the code: each of its tables
 * lists what the compiler, the catalogue and the modules have, in their order, with which keys
 * are required and their defaults; each of its examples and quoted messages is what the compiler
 * makes of it; and what it says the build stops at, or lets through, it does. Its tables are found
 * by the first cell of their header row ("Slide key", "`camera:` key", …), so the doc can be
 * reworded around them; a sentence that states a fact the code has is held by its words (`says`),
 * so rewording it means rewording its check. What a value means (that `swing.error` is the
 * setpoint less the value) is the doc's to say, and isn't held.
 */

const ROOT = dirname(fileURLToPath(import.meta.url))
const DOC = readFileSync(join(ROOT, 'docs/slides.md'), 'utf8').replace(/\r\n/g, '\n')
const LINES = DOC.split('\n').map((line) => line.trim())

const cellsOf = (line: string): string[] =>
  line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
/** a cell's name without its backticks: `` `camera` `` is camera */
const bare = (cell: string): string => /^`([^`]+)`$/.exec(cell)?.[1] ?? cell
/** the names written in backticks in a text, in order */
const codes = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1])
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** the rows (as cells) of the one table in the doc whose header row starts with this cell */
function table(header: string): string[][] {
  const at = LINES.flatMap((line, i) => (line.startsWith('|') && cellsOf(line)[0] === header ? [i] : []))
  expect(at, `docs/slides.md has one table headed "${header}"`).toHaveLength(1)
  const rows: string[][] = []
  for (let i = at[0] + 2; i < LINES.length && LINES[i].startsWith('|'); i++) rows.push(cellsOf(LINES[i]))
  return rows
}
const names = (header: string): string[] => table(header).map((row) => bare(row[0]))
/** the cell of a row, by the row's name and the column's number */
function cell(header: string, name: string, column = 1): string {
  const row = table(header).find((r) => bare(r[0]) === name)
  expect(row, `the table "${header}" in docs/slides.md has a row for ${name}`).toBeDefined()
  return row![column]
}
/** the doc says a default exactly, ending its cell or its sentence: not `Without it, 0.55` or `6 minutes` */
function saysDefault(text: string, value: string, lead = 'Without it,'): void {
  expect(text.split(lead), `"${lead}" once in: ${text}`).toHaveLength(2)
  expect(text).toMatch(new RegExp(`${escape(lead)} ${escape(value)}(?=\\s*$|\\.\\s)`))
}
/** the doc's text with its line breaks and indents as single spaces */
const PROSE = DOC.replace(/\s+/g, ' ')
/** the doc says this, word for word (its line breaks aside) */
const says = (words: string): void => expect(PROSE, `docs/slides.md says: ${words}`).toContain(words)
const TOKENS = new MarkdownIt().parse(DOC, {})
/** the doc's headings as markdown-it reads them (not a # line in a code block): level, text, line */
const HEADINGS = TOKENS.flatMap((token, i) =>
  token.type === 'heading_open' ? [{ level: Number(token.tag.slice(1)), text: TOKENS[i + 1].content, line: token.map![0] }] : [],
)
/** the text of a section, from its heading to the next heading of its level or above */
function section(heading: string): string {
  const level = /^#+/.exec(heading)![0].length
  const at = HEADINGS.findIndex((h) => h.level === level && h.text === heading.slice(level + 1))
  expect(at, `docs/slides.md has the heading ${heading}`).toBeGreaterThanOrEqual(0)
  const end = HEADINGS.find((h, i) => i > at && h.level <= level)
  return LINES.slice(HEADINGS[at].line + 1, end?.line).join('\n')
}

/** every code block in the doc, as markdown-it reads it (indented or nested ones too) */
const BLOCKS = TOKENS.filter((token) => token.type === 'fence' || token.type === 'code_block').map((token) => ({
  info: token.info.trim(),
  content: token.content,
}))
const blocks = (info: string): string[] => BLOCKS.filter((b) => b.info === info).map((b) => b.content)

/**
 * The widget that drives each of a trajectory's controls. No list in the code says it: the path
 * widget sets the fraction `control: slider` reads, and the transport runs the time `control: time`
 * reads (src/robotics/trajectory/feature.ts). The doc says it twice, and the test holds the two
 * together.
 */
const CONTROL_WIDGETS: Record<string, string> = { time: 'transport', slider: 'path' }

/** a scene's code, next to its description */
const sceneCode = (name: string): string => readFileSync(join(ROOT, sceneDescription(name)!.path.replace(/\.ya?ml$/, '.ts')), 'utf8')
/** the engine's scenes that solve for their joints: their code makes an IK solver (src/robotics/ik.ts) */
const ikScenes = (): string[] => ENGINE_SCENES.map((d) => d.name).filter((name) => /\bcreateIkSolver\(/.test(sceneCode(name)))
/** the engine's scenes a toggle works on: their code can swap which robot is solid (`setSolid`) */
const toggleScenes = (): string[] => ENGINE_SCENES.map((d) => d.name).filter((name) => /\bsetSolid\b/.test(sceneCode(name)))
/**
 * What a widget type needs besides its keys, as the Widget type table's Needs column says it: the
 * control that drives it, the scene a toggle works on, and a trajectory for the joint graph (whose
 * builder gives no widget without the trajectory's samples, src/robotics/trajectory/widgets.ts).
 * A type not here needs a channel if its `bind` is required, and nothing else.
 */
const NEEDS = (): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(CONTROL_WIDGETS).map(([control, widget]) => [widget, `\`control: ${control}\``])),
  toggle: toggleScenes().map((name) => `\`${name}\``).join(', '),
  jointgraph: 'a `trajectory:`',
})

const compile = (source: string): CompiledSlide[] => compileLecture(source).slides
const fails = (source: string): string => {
  try {
    compileLecture(source)
  } catch (error) {
    return (error as Error).message
  }
  throw new Error(`expected this to stop the build:\n${source}`)
}
const one = (settings: string, text = ''): CompiledSlide => compile(`---\n${settings}\n---\n${text}\n`)[0]
const html = (slide: CompiledSlide): string => slide.fragments.join('')

// the engine's scenes, as the test setup gives them, to restore after a test adds the test course's
const ENGINE_SCENES = sceneNames().map((name) => sceneDescription(name)!)
afterEach(() => {
  useScenes(ENGINE_SCENES)
  useScriptDescriptions([])
})
/** the test course's scenes (cart) and script (sway), which the script example uses */
function withTestCourse(): void {
  useScenes([...ENGINE_SCENES, ...courseScenes(join(ROOT, 'test/course'))])
  useScriptDescriptions(courseScripts(join(ROOT, 'test/course')))
}

/** the deck generator, which the build runs, on a lecture of this slides.md */
function build(slides: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'slides-doc-'))
  try {
    writeFileSync(join(dir, 'slides.md'), slides)
    return deckModuleCode(ROOT, dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe("docs/slides.md: a slide's settings", () => {
  it('lists every slide key, in the order the compiler names them, and which need a scene', () => {
    const keys = [...BUILT_IN_KEYS, ...slideKeys().map((key) => key.name)]
    expect(names('Slide key')).toEqual(keys)
    const said = /A slide's keys are: ([^.]+)\./.exec(fails('---\nzzz: 1\n---\n'))
    expect(said?.[1].split(', ')).toEqual(keys)
    const sceneOnly = new Set([...SCENE_ONLY_BUILT_INS, ...slideKeys().filter((key) => key.sceneOnly).map((key) => key.name)])
    for (const key of keys) expect(cell('Slide key', key), key).toBe(sceneOnly.has(key) ? 'yes' : 'no')
    for (const key of sceneOnly) {
      // a widget is checked before the slide's scene, so it must be a widget
      const value = key === 'widgets' ? '[{ type: plot, bind: x }]' : '{}'
      expect(fails(`---\n${key}: ${value}\n---\n`), key).toMatch(/scene-less slide 1 cannot declare/)
    }
    expect(compile('---\nwidgets: []\n---\n')).toHaveLength(1)
  })

  it('says which carry on to the next slide of the run, and the rest are the slide its own', () => {
    withTestCourse()
    const carries = Object.fromEntries(names('Slide key').map((key) => [key, cell('Slide key', key, 2)]))
    for (const [key, value] of Object.entries(carries)) expect(['yes', 'no'], key).toContain(value)
    // a first slide with every key but script (its joint can't be set by the slide that runs it),
    // then a slide that sets none; and the same for script, on the test course's cart
    const first = [
      'id: first',
      'scene: arm',
      'layout: center',
      'joints: { joint1: 0.1 }',
      'camera: { distance: 2 }',
      'widgets: [{ type: slider, bind: joint1 }]',
      'anchored: [{ anchor: base, content: a }]',
      'idle: { joint1: { amp: 0.1, freq: 1 } }',
      'trajectory: { from: { joint2: 0 }, to: { joint2: 0.2 }, profile: cubic, duration: 1 }',
    ]
    expect([...first.map((line) => line.split(':')[0]), 'script'].sort()).toEqual([...names('Slide key')].sort())
    const [, next] = compile(`---\n${first.join('\n')}\n---\n---\nscene: arm\n---\n`)
    const [, afterScript] = compile('---\nscene: cart\nscript: sway\n---\n---\nscene: cart\n---\n')
    const kept: Record<string, boolean> = {
      id: next.id === 'first',
      scene: false, // the next slide names its own; one without a scene has none (below)
      layout: next.layout !== 'panel',
      joints: next.effective.joints?.joint1 === 0.1,
      camera: next.effective.camera?.distance === 2,
      widgets: next.widgets.length > 0,
      anchored: next.anchored.length > 0,
      idle: 'idle' in next,
      script: 'script' in afterScript,
      trajectory: 'trajectory' in next,
    }
    for (const key of names('Slide key')) expect(kept[key] ? 'yes' : 'no', key).toBe(carries[key])
    says('the slides after it in the same run of the scene keep it')
    // a slide key is never required, so the table says so of none
    for (const row of table('Slide key')) expect(row.join(' '), row[0]).not.toContain('Required')
    expect(compile('---\nscene: arm\n---\n---\n---\n')[1].scene).toBeUndefined()
  })

  it("says where look: and render: belong", () => {
    expect(fails('---\nlook: toon\n---\n')).toContain('docs/looks.md')
    expect(fails('---\nrender: {}\n---\n')).toContain('docs/render-settings.md')
    says('`look:` and `render:` say where they belong')
  })

  it('lists the layouts, panel first, which a slide without one has', () => {
    expect(names('`layout:` value')).toEqual(layoutNames())
    for (const name of layoutNames()) expect(cell('`layout:` value', name).includes('the default'), name).toBe(name === 'panel')
    expect(compile('---\n---\n')[0].layout).toBe('panel')
    says("A slide with no `layout:` is `panel`; it doesn't carry on.")
    expect(compile('---\nlayout: center\n---\n---\n---\n')[1].layout).toBe('panel')
  })

  it("says a scene's name must be one there is, capital letters too", () => {
    expect(() => build('---\nscene: Arm\n---\n')).toThrow(/uses unknown scene 'Arm'\. Available scenes: agilus/)
    expect(build('---\nscene: arm\n---\n')).toContain('arm')
  })

  it('lists the keys of camera:, its spring, anchored:, a vector, idle: and trajectory:', () => {
    expect(names('`camera:` key')).toEqual(CAMERA_KEYS)
    expect(names('`spring:` key')).toEqual(SPRING_KEYS)
    expect(names('`anchored:` key')).toEqual(ANCHORED_KEYS)
    expect(names('`vector:` key')).toEqual(VECTOR_KEYS)
    expect(names('`idle:` key')).toEqual(IDLE_KEYS)
    expect(names('`trajectory:` key')).toEqual(TRAJECTORY_KEYS)
    expect(cell('`camera:` key', 'distance')).toMatch(/Not with `offset`$/)
    expect(fails('---\nscene: arm\ncamera: { offset: [1, 1, 1], distance: 2 }\n---\n')).toMatch(/both offset and distance/)
    expect(one('scene: arm\ncamera: { lookAt: base, distance: 2 }').effective.camera?.distance).toBe(2)
  })

  it('gives the defaults the compiler fills in', () => {
    const slide = one(
      'scene: arm\nanchored: [{ anchor: base, vector: { joints: [joint1] } }]\nidle: { joint1: { amp: 0.1, freq: 1 } }\n' +
        'trajectory: { from: { joint2: 0 }, to: { joint2: 1 }, profile: cubic, duration: 1 }',
    )
    const vector = slide.anchored[0] as unknown as { offset: number[]; digits: number; symbolHtml: string }
    saysDefault(cell('`anchored:` key', 'offset'), `\`[${vector.offset.join(', ')}]\``)
    saysDefault(cell('`vector:` key', 'digits'), String(vector.digits))
    saysDefault(cell('`vector:` key', 'symbol'), '`q`')
    expect(vector.symbolHtml).toContain('<mi>q</mi>')
    const idle = (slide as unknown as { idle: Record<string, { phase: number }> }).idle
    saysDefault(cell('`idle:` key', 'phase'), String(idle.joint1.phase))
    const trajectory = (slide as unknown as { trajectory: { control: string; dwell: number; space: string; trace: string[] } }).trajectory
    saysDefault(cell('`trajectory:` key', 'control'), `\`${trajectory.control}\``)
    saysDefault(cell('`trajectory:` key', 'dwell'), String(trajectory.dwell))
    expect(cell('`trajectory:` key', 'space')).toContain(`\`${trajectory.space}\`, straight in the joints (the default)`)
    expect(trajectory.trace).toEqual([])
    saysDefault(cell('`trajectory:` key', 'trace'), 'none')
    // the camera's spring without one is the camera controller's own
    const controller = readFileSync(join(ROOT, 'src/scene/camera-controller.ts'), 'utf8')
    const spring = /new SpringDamper\(\{ omega: ([\d.]+), zeta: ([\d.]+) \}\)/.exec(controller)
    expect(spring).not.toBeNull()
    saysDefault(cell('`spring:` key', 'omega'), spring![1], 'Without a spring,')
    saysDefault(cell('`spring:` key', 'zeta'), spring![2], 'Without a spring,')
    // a slide's id, the media limit and how long the camera follows a moving anchor
    expect(compile('---\n---\n---\n---\n').map((s) => s.id)).toEqual(['slide-1', 'slide-2'])
    says('Without one, a slide is `slide-<n>`, its number.')
    says(`up to \`media-limit\` megabytes a lecture, ${DEFAULT_SETTINGS.mediaLimit} unless the course`)
    const follow = /export const FOLLOW_SECONDS = ([\d.]+)/.exec(readFileSync(join(ROOT, 'src/features/camera.ts'), 'utf8'))
    expect(follow).not.toBeNull()
    says(`it follows for ${follow![1]} s and then stays`)
  })

  it("names every value of a trajectory's control, space and trace that the compiler takes, and no other", () => {
    const valuesIn = (message: string): string[] => [...message.matchAll(/'([a-z]+)'/g)].map((m) => m[1])
    const base = 'from: { joint1: 0 }, to: { joint1: 1 }, profile: cubic, duration: 1'
    for (const [key, bad] of [
      ['control', 'control: nope'],
      ['space', 'space: nope'],
      ['trace', 'trace: [nope]'],
    ]) {
      const values = valuesIn(fails(`---\nscene: arm\ntrajectory: { ${base}, ${bad} }\n---\n`))
      expect(values.length, key).toBeGreaterThan(1)
      // the cell names the values, and for control the widgets that drive them (slider is both)
      const said = codes(cell('`trajectory:` key', key))
      const widgets = key === 'control' ? Object.values(CONTROL_WIDGETS) : []
      expect([...new Set(said)].filter((code) => values.includes(code)).sort(), key).toEqual([...values].sort())
      expect(said.filter((code) => !values.includes(code)), key).toEqual(widgets)
      for (const value of values) {
        const written = key === 'trace' ? `trace: [${value}]` : `${key}: ${value}`
        expect(compile(`---\nscene: arm\ntrajectory: { ${base}, ${written} }\n---\n`), `${key}: ${value}`).toHaveLength(1)
      }
    }
    for (const [control, widget] of Object.entries(CONTROL_WIDGETS)) {
      expect(cell('`trajectory:` key', 'control'), widget).toContain(`\`${control}\`, the \`${widget}\` widget`)
      expect(cell('Widget type', widget, 2), widget).toBe(`\`control: ${control}\``)
    }
    // space: task and trace need a scene that solves for its joints, as the Scene table says
    const ik = /`space: task` and `trace` need a scene that can solve for its joints: ([^.]+)\./.exec(PROSE)
    expect(ik).not.toBeNull()
    expect(codes(ik![1]).sort()).toEqual(ikScenes().sort())
    // "Required, but for control: slider"
    expect(cell('`trajectory:` key', 'profile')).toMatch(/Required, but for `control: slider`/)
    expect(cell('`trajectory:` key', 'duration')).toMatch(/Required, but for `control: slider`/)
    expect(one('scene: arm\ntrajectory: { from: { joint1: 0 }, to: { joint1: 1 }, control: slider }').trajectory).toBeDefined()
  })
})

/**
 * Which keys a table marks "Required": a setting with only those compiles, and without any one
 * of them it doesn't. `wrap` puts a setting (as YAML) on a slide, `samples` has a value for each
 * key the doc may mark required, and `extra` what a setting needs besides (an anchored label's
 * content, which is one of two keys).
 */
const REQUIRED: { header: string; wrap: (yaml: string) => string; samples: Record<string, unknown>; extra?: Record<string, unknown> }[] = [
  { header: '`camera:` key', wrap: (y) => `scene: arm\ncamera: ${y}`, samples: {} },
  { header: '`spring:` key', wrap: (y) => `scene: arm\ncamera: { spring: ${y} }`, samples: {} },
  { header: '`anchored:` key', wrap: (y) => `scene: arm\nanchored: [${y}]`, samples: { anchor: 'base' }, extra: { content: 'a' } },
  { header: '`vector:` key', wrap: (y) => `scene: arm\nanchored: [{ anchor: base, vector: ${y} }]`, samples: { joints: ['joint1'] } },
  { header: '`idle:` key', wrap: (y) => `scene: arm\nidle: { joint1: ${y} }`, samples: { amp: 0.1, freq: 1 } },
  {
    header: '`trajectory:` key',
    wrap: (y) => `scene: arm\ntrajectory: ${y}`,
    samples: { from: { joint1: 0 }, to: { joint1: 1 }, profile: 'cubic', duration: 1 },
  },
  { header: '`slider` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'slider', bind: 'joint1' } },
  { header: '`pid:` key', wrap: (y) => `scene: arm\nwidgets: [{ type: slider, bind: joint1, pid: ${y} }]`, samples: {} },
  { header: '`plot` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'plot', bind: 'joint1' } },
  { header: '`curve` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'curve', profile: 'cubic' } },
  { header: '`path` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'path' } },
  { header: '`toggle` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'toggle', labels: ['a', 'b'] } },
  { header: '`transport` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'transport' } },
  {
    header: '`compare` key',
    wrap: (y) => `scene: arm\nwidgets: [${y}]`,
    samples: { type: 'compare', profiles: ['cubic', 'quintic'], labels: ['a', 'b'] },
  },
  { header: '`jointgraph` key', wrap: (y) => `scene: arm\nwidgets: [${y}]`, samples: { type: 'jointgraph' } },
]

describe('docs/slides.md: what is required', () => {
  it('marks exactly the keys a setting or a widget needs as Required', () => {
    for (const { header, wrap, samples, extra = {} } of REQUIRED) {
      // a widget's type is always there; the doc says what it is rather than "Required"
      const required = names(header).filter((key) => key === 'type' || cell(header, key).includes('Required'))
      for (const key of required) expect(samples, `${header}: a sample value for ${key}`).toHaveProperty(key)
      const only = Object.fromEntries(required.map((key) => [key, samples[key]]))
      expect(() => one(wrap(JSON.stringify({ ...only, ...extra }))), `${header} with only ${required.join(', ')}`).not.toThrow()
      for (const key of required.filter((k) => k !== 'type')) {
        const { [key]: _left, ...without } = only
        expect(() => one(wrap(JSON.stringify({ ...without, ...extra }))), `${header} without ${key}`).toThrow()
      }
    }
    // a label has its content or a vector, not both and not neither
    expect(() => one('scene: arm\nanchored: [{ anchor: base }]')).toThrow(/exactly one of 'content' or 'vector'/)
    expect(() => one("scene: arm\nanchored: [{ anchor: base, content: a, vector: { joints: [joint1] } }]")).toThrow(/exactly one/)
  })
})

describe('docs/slides.md: widget types', () => {
  /** the keys of a widget type, where the compiler has them */
  function keysOf(type: string): readonly string[] {
    if (type === 'slider') return SLIDER_KEYS
    const described = widgetDescriptions().find((d) => d.type === type)
    if (described) return ['type', ...described.params.map((param) => param.name)]
    const robotics = WIDGET_KEYS[type]
    if (robotics) return robotics
    throw new Error(`the widget type '${type}' has no list of keys this test knows: add where its keys are`)
  }

  it('lists every widget type, in the order the compiler names them', () => {
    const types = [
      ...ENGINE_CODE_WIDGET_TYPES,
      ...widgetDescriptions().map((d) => d.type),
      ...moduleWidgetCheckers().map((c) => c.type),
    ]
    expect(names('Widget type')).toEqual(types)
    const said = /\(supports: ([^)]+)\)/.exec(fails('---\nscene: arm\nwidgets: [{ type: zzz }]\n---\n'))
    expect(said?.[1].split(', ')).toEqual(types)
  })

  it('says what each widget type needs', () => {
    const needs = NEEDS()
    for (const type of names('Widget type')) {
      const bind = names(`\`${type}\` key`).includes('bind') && cell(`\`${type}\` key`, 'bind').includes('Required')
      expect(cell('Widget type', type, 2), type).toBe(needs[type] ?? (bind ? 'a channel' : ''))
    }
  })

  it("lists each type's keys, and the slider's pid", () => {
    for (const type of names('Widget type')) {
      expect(names(`\`${type}\` key`), type).toEqual(keysOf(type))
      expect(cell(`\`${type}\` key`, 'type'), type).toBe(`\`${type}\``)
    }
    expect(names('`pid:` key')).toEqual(PID_KEYS)
  })

  it("gives the plot's fields and its window's default from its description", () => {
    const plot = widgetDescriptions().find((d) => d.type === 'plot')!
    const bind = plot.params.find((param) => param.name === 'bind')!
    const said = codes(cell('`plot` key', 'bind'))
    expect([...said].sort()).toEqual(['swing', ...(bind.fields ?? []).map((field) => `swing.${field}`)].sort())
    for (const name of said) expect(one(`scene: pendulum\nwidgets: [{ type: plot, bind: ${name} }]`).widgets).toHaveLength(1)
    const window = plot.params.find((param) => param.name === 'window')!
    saysDefault(cell('`plot` key', 'window'), String(window.default))
  })

  it("gives curve's and compare's curves when a slide doesn't say", () => {
    const [curve, compare] = one(
      'scene: arm\nwidgets: [{ type: curve, profile: cubic }, { type: compare, profiles: [cubic, quintic], labels: [a, b] }]',
    ).widgets as unknown as [{ show: string[] }, { quantities: string[] }]
    expect(curve.show).toEqual(['s', 'v', 'a'])
    expect(compare.quantities).toEqual(['s', 'v', 'a'])
    for (const [header, key] of [
      ['`curve` key', 'show'],
      ['`compare` key', 'quantities'],
    ]) {
      expect(codes(cell(header, key)).slice(0, 3), key).toEqual(['s', 'v', 'a'])
      saysDefault(cell(header, key), 'all three')
    }
  })

  it('lists the profiles', () => {
    expect(names('Profile')).toEqual(Object.keys(PROFILES))
  })
})

describe("docs/slides.md: the engine's scenes", () => {
  it('lists every scene, its anchors, what objects hang on, and which solve for their joints', () => {
    expect(names('Scene')).toEqual(sceneNames())
    for (const name of sceneNames()) {
      const description = sceneDescription(name)!
      expect(codes(cell('Scene', name, 2)), name).toEqual(description.anchors)
      const parents = cell('Scene', name, 3)
      expect(description.parents.length ? codes(parents) : parents, name).toEqual(description.parents.length ? description.parents : 'none')
      // a scene solves for its joints when its code makes an IK solver (src/robotics/ik.ts),
      // which the trajectory and the editor find as the built scene's `ik`; a test can't build a
      // scene (it needs a DOM), so it reads the code. A description key would be surer (handover)
      expect(cell('Scene', name, 4), name).toBe(ikScenes().includes(name) ? 'yes' : 'no')
      // a cell that speaks of joints says how many, as a number word: "six joints"
      const what = cell('Scene', name, 1)
      if (/joint/.test(what)) {
        const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
        const count = /^(?:.*\W)?(\w+) joints$/.exec(what)
        expect(count, `${name}: "<number> joints" at the end of: ${what}`).not.toBeNull()
        expect(NUMBERS.indexOf(count![1]) + 1, name).toBe(sceneJoints(name).length)
      }
    }
    // the anchors bullet names every scene's anchors, and each anchor it gives a scene is that scene's
    const bullet = /\*\*Anchors\*\* are ([^*]+?)- \*\*/.exec(PROSE)
    expect(bullet).not.toBeNull()
    const anchors = new Set(sceneNames().flatMap((name) => sceneDescription(name)!.anchors))
    expect(new Set(codes(bullet![1]).filter((code) => !sceneNames().includes(code) && !code.endsWith(':')))).toEqual(anchors)
    // each anchor but the robots' `base` is given its scene ("`tool0` on `agilus`", "on `pendulum`
    // its `pivot` and `bob`"), and the scene has it
    const paired = new Set<string>(['base'])
    for (const m of bullet![1].matchAll(/`([\w-]+)` on `([\w-]+)`/g)) {
      expect(sceneDescription(m[2])?.anchors, m[0]).toContain(m[1])
      paired.add(m[1])
    }
    for (const m of bullet![1].matchAll(/on `([\w-]+)` its `([\w-]+)` and `([\w-]+)`/g)) {
      expect(sceneDescription(m[1])?.anchors, m[0]).toEqual(expect.arrayContaining([m[2], m[3]]))
      paired.add(m[2]).add(m[3])
    }
    expect(paired).toEqual(anchors)
  })

  it("lists each scene's channels in order, with the joints' limits", () => {
    for (const name of sceneNames()) {
      const header = `\`${name}\` channel`
      expect(names(header), name).toEqual(sceneChannels(name))
      for (const joint of sceneJoints(name)) {
        const limits = /^(-?[\d.]+) to (-?[\d.]+)$/.exec(cell(header, joint.name))
        expect(limits, `${name} ${joint.name}`).not.toBeNull()
        expect(Math.abs(Number(limits![1]) - joint.min), `${name} ${joint.name} min`).toBeLessThan(0.0005)
        expect(Math.abs(Number(limits![2]) - joint.max), `${name} ${joint.name} max`).toBeLessThan(0.0005)
      }
      const others = sceneChannels(name)!.filter((channel) => !sceneJoints(name).some((joint) => joint.name === channel))
      for (const channel of others) {
        expect(cell(header, channel), `${name} ${channel}`).toContain('not a joint a pose sets')
        // a ghost channel is the second robot's joint of the same name (agilus-duo.ts)
        const ghost = /^ghost_(.+)$/.exec(channel)
        if (ghost) expect(cell(header, channel), channel).toContain(`the second robot's \`${ghost[1]}\``)
      }
    }
  })
})

describe('docs/slides.md: the file and the text', () => {
  it('lists the image and media files the build takes', () => {
    expect(names('Image file')).toEqual(Object.keys(IMAGE_TYPES))
    // the type, as its MIME type names it: JPEG is image/jpeg, SVG image/svg+xml
    for (const [ext, mime] of Object.entries(IMAGE_TYPES)) expect(cell('Image file', ext).toLowerCase(), ext).toBe(mime.replace(/^image\/|\+xml$/g, ''))
    expect(names('Media file')).toEqual(Object.keys(MEDIA_TYPES))
    for (const [ext, kinds] of Object.entries(MEDIA_TYPES)) {
      // "video (…), or audio (…)": each part names one kind, in MEDIA_TYPES' order
      const parts = cell('Media file', ext).split(', or ')
      expect(parts.map((part) => /^(video|audio) \([^()]+\)$/.exec(part)?.[1]), ext).toEqual(Object.keys(kinds))
    }
  })

  it('reads titles as it says', () => {
    const slides = compile('---\nid: first\n---\nNo heading.\n\n---\n---\n### **Bold** `code` $x$ ##\n')
    expect(slides.map((slide) => slide.title)).toEqual(['first', 'Bold code x'])
    // an indented heading, or one underlined, shows but isn't the title
    expect(one('id: a', '  ## Indented').title).toBe('a')
    expect(html(one('id: a', '  ## Indented'))).toContain('<h2>Indented</h2>')
    expect(one('id: a', 'Underlined\n===').title).toBe('a')
    expect(lectureTitle('---\n---\n## Not this\n\n---\n---\n# The **lecture**\n', 'folder')).toBe('The lecture')
    expect(lectureTitle('---\n---\n## Only this\n', 'folder')).toBe('folder')
    // a # at the end goes from a slide's title, not from the lecture's
    expect(one('', '## Programming in C#').title).toBe('Programming in C')
    expect(html(one('', '## Programming in C#'))).toContain('<h2>Programming in C#</h2>')
    expect(lectureTitle('---\n---\n# Programming in F#\n', 'folder')).toBe('Programming in F#')
    says('and a `#` at its end too (`## C#` is titled C)')
    says('An indented heading, or one underlined with `===`, shows but isn\'t the title.')
  })

  it("is right about --- lines and code blocks", () => {
    expect(compile('---\n---\n```\n---\n```\n')).toHaveLength(1)
    // a code block showing a fence line: the --- after it starts a slide, which here never ends
    expect(fails('---\n---\n````md\n```\n---\n```\n````\n')).toMatch(/unterminated frontmatter block/)
    // a fence line after spaces counts too: in an indented code block, a --- after it is a rule
    const indented = one('', 'Text.\n\n    ```\n---\n')
    expect(html(indented)).toContain('<hr>')
    says('any line that starts with ```` ``` ```` or `~~~`, after any spaces, opens or closes a code block')
    // between two lines a block shows: a --- starts a slide, a # line is the title, a pause a step
    const shows = (inside: string): string => `---\n---\nIntro.\n\n\`\`\`\`md\n\`\`\`py\n${inside}\n\`\`\`\n\`\`\`\`\n`
    expect(fails(shows('---'))).toMatch(/unterminated frontmatter block/)
    expect(compile(shows('# a comment'))[0].title).toBe('a comment')
    expect(compile(shows('# a comment').replace('Intro.', '## Title'))[0].title).toBe('Title')
    expect(lectureTitle(shows('# a comment').replace('Intro.', '## Title'), 'folder')).toBe('a comment')
    says("a `#` line can be the slide's title or the lecture's")
    expect(lectureTitle(shows('# a comment'), 'folder')).toBe('a comment')
    expect(compile(shows('<!-- pause -->'))[0].fragments).toHaveLength(2)
    // an odd number: the slides after it run in, past a later ordinary block too, to the end here
    const odd = '---\n---\n## One\n\n````md\n```\n````\n\n---\n---\n## Two\n\n```py\nx = 1\n```\n\n---\n---\n## Three\n'
    expect(compile(odd)).toHaveLength(1)
    expect(html(compile(odd)[0])).toContain('<h2>Three</h2>')
    says('until a `---` with an even number of such lines before it in all')
  })

  it('is right about math in code, reference links in steps and columns, and links with math', () => {
    expect(html(one('', 'A `cost $x$` b'))).not.toContain('katex')
    expect(html(one('', '```\ncost $x$\n```'))).not.toContain('katex')
    expect(html(one('', 'Text.\n\n    cost $x$ here'))).toContain('katex')
    expect(html(one('', '- item\n\n  ```\n  cost $x$\n  ```'))).toContain('katex')
    expect(html(one('', '```\ncost $x$\n````'))).toContain('katex')
    expect(html(one('', '```\ncost $x$\n  ```'))).toContain('katex')
    expect(html(one('', '```\ncost $x$'))).toContain('katex')
    expect(html(one('', '~~~\ncost $x$\n~~~'))).not.toContain('katex')
    expect(html(one('', 'A \\$ sign'))).toContain('A $ sign')
    expect(html(one('', 'See [docs][d].\n\n[d]: https://example.org'))).toContain('<a href="https://example.org">docs</a>')
    expect(html(one('', 'See [docs][d].\n<!-- pause -->\n[d]: https://example.org'))).toContain('[docs][d]')
    expect(html(one('', '<!-- column -->\nSee [docs][d].\n<!-- column -->\nMore.\n\n[d]: https://example.org'))).toContain('[docs][d]')
    expect(html(one('', '[x]($a$)'))).not.toContain('href="$a$"')
  })

  it('stops the build at the HTML it lists', () => {
    const SAMPLES: Record<string, string> = {
      '<source>': '<video src="v.mp4"><source src="v.mp4"></video>',
      '<track>': '<video src="v.mp4"><track src="v.vtt"></video>',
      '<iframe>': '<iframe src="https://example.org"></iframe>',
      '<embed>': '<embed src="a.swf">',
      '<object>': '<object data="a.pdf"></object>',
      '<image>': '<svg><image href="a.png"/></svg>',
      'url()': '<div style="background: url(a.png)"></div>',
      srcset: '<img src="a.png" srcset="a.png 2x">',
    }
    const sentence = /([^.]*) stop the build: the lecture file/.exec(section('## The text').replace(/\n\s*/g, ' '))
    expect(sentence).not.toBeNull()
    // where a url() stops it, and which it lets through, said in between
    const WHERE = 'in a tag (a `style=`, an SVG `fill=`) unless it is a `data:` one or an SVG `#id`'
    expect(sentence![1]).toContain(`a CSS \`url()\` ${WHERE},`)
    expect(codes(sentence![1].replace(WHERE, ''))).toEqual(Object.keys(SAMPLES))
    for (const [name, sample] of Object.entries(SAMPLES)) expect(() => compile(`---\n---\n${sample}\n`), name).toThrow()
    expect(() => compile('---\n---\n<svg><rect fill="url(other.svg#g)"/></svg>\n')).toThrow()
    expect(compile('---\n---\n<div style="background: url(data:image/png;base64,AA)"></div>\n')).toHaveLength(1)
    expect(compile('---\n---\n<svg><rect style="fill: url(#g)"/></svg>\n')).toHaveLength(1)
  })
})

describe('docs/slides.md: its examples and messages', () => {
  it('has code blocks of three kinds only: whole files, settings and messages', () => {
    expect(BLOCKS.map((b) => b.info).filter((info) => !['markdown', 'yaml', 'text'].includes(info))).toEqual([])
  })

  it('compiles every example, each slide on a scene the catalogue has', () => {
    withTestCourse()
    const files = blocks('markdown')
    const settings = blocks('yaml')
    expect(files.length).toBeGreaterThan(0)
    expect(settings.length).toBeGreaterThan(10)
    for (const yaml of settings) expect(yaml, 'a settings example is the settings alone').not.toMatch(/^---/m)
    const each = settings.map((yaml) => compile(`---\n${yaml}---\n## An example\n`))
    for (const [i, slides] of each.entries()) expect(slides, settings[i]).toHaveLength(1)
    const slides = [...files.map((text) => compile(text)), ...each].flat()
    // each slide works as shown: on a scene there is, and with what its widgets and trajectory need
    type Shown = CompiledSlide & { trajectory?: { control: string; space: string; trace: string[] } }
    for (const slide of slides as Shown[]) {
      if (slide.scene !== undefined) expect(sceneNames()).toContain(slide.scene)
      const t = slide.trajectory
      if (t && (t.space === 'task' || t.trace.length)) expect(ikScenes(), slide.id).toContain(slide.scene)
      for (const widget of slide.widgets as unknown as { type: string }[]) {
        const control = Object.keys(CONTROL_WIDGETS).find((c) => CONTROL_WIDGETS[c] === widget.type)
        if (control) expect(t?.control, `${slide.id}: ${widget.type}`).toBe(control)
        if (widget.type === 'jointgraph') expect(t, `${slide.id}: jointgraph`).toBeDefined()
        if (widget.type === 'toggle') expect(toggleScenes(), `${slide.id}: toggle`).toContain(slide.scene)
      }
    }
    expect(scriptDescriptions().map((s) => s.name)).toContain('sway')
  })

  it('quotes each message as the build gives it', () => {
    // a source for each message the doc quotes; one it quotes that isn't here fails below
    const sources = [
      '---\n---\n# Title\n\n---\nid: two\nlayout: centre\n---\n',
      '---\n---\n\n---\n---\n\n---\n---\n\n---\nscene: arm\ncamera: { lookat: base }\n---\n',
    ]
    const messages = sources.map(fails)
    const quoted = blocks('text').map((text) => text.trim())
    expect(quoted.length).toBeGreaterThan(0)
    expect(quoted).toEqual(messages)
    // the first names the line, the second doesn't, as the doc's sentences before them say
    expect(messages[0]).toMatch(/^slides\.md, line 7: slide 2 /)
    expect(messages[1]).toMatch(/^slides: slide 4 /)
    says("names the line in `slides.md`, the slide's number, and what to write instead:")
    says('name the slide but not the line:')
  })

  it("is right about the YAML reader's messages", () => {
    // line 7 of the file is the second line of the slide's settings
    expect(fails('---\n---\n# Title\n\n---\nscene: arm\nscene: pendulum\n---\n')).toMatch(/at line 2\b/)
    for (const settings of ['scene:arm', 'id: a\nscene:arm', 'scene:arm\nid: a', 'scene: arm\ncamera: { distance:2 }']) {
      expect(fails(`---\n${settings}\n---\n`), settings).not.toMatch(/space/)
    }
    says("whose line 1 is the slide's first settings line, the one after its `---`")
    // indented under a value, it is joined to the value: a text one builds, any other refuses it
    expect(one('id: intro\n  layout:center').id).toBe('intro layout:center')
    expect(fails('---\nlayout: center\n  id:x\n---\n')).toMatch(/layout: center id:x, which isn't a layout/)
    // or the YAML reader refuses it (a quoted value, one in { } or [ ], one with a comment after it)
    for (const settings of [
      'id: "intro"\n  scene:arm',
      'scene: arm\ncamera: { distance: 2 }\n  joints:x',
      'scene: arm\nwidgets: [{ type: plot, bind: joint1 }]\n  x:y',
      'id: intro # the first\n  scene:arm',
    ]) {
      const message = fails(`---\n${settings}\n---\n`)
      expect(message, settings).toMatch(/at line \d/)
      expect(message, settings).not.toMatch(/space/)
    }
    says(
      "Indented under a value, it is either refused by the YAML reader or joined to that value, and then refused by the value's own check, or, under a text value like `id:`, built without a word.",
    )
  })
})

describe("docs/slides.md: what the build doesn't check yet", () => {
  // each builds today; when the build refuses one, take it out of the doc's list. Each test names
  // the words of its line in the doc, and the doc has a line for each test and no more
  const LIST = section("## What the build doesn't check yet").replace(/\s+/g, ' ')
  const said = (words: string): void => expect(LIST, `the doc's line with ${words}`).toContain(words)
  // the words that start each of its lines, in order; each test below holds one
  const LINES_SAID = [
    'A heading inside an HTML comment',
    '`space: task` or `trace:`',
    'A `path` widget without',
    '`idle:`, `script:` and `trajectory:`',
    '`scene: ""` builds',
    'A code block that shows a',
    'HTML that names a file in other ways',
  ]

  it(`has ${LINES_SAID.length} lines, each held by a test below`, () => {
    // its list's items, as markdown-it reads them, whatever their marks
    const heading = HEADINGS.find((h) => h.text === "What the build doesn't check yet")!
    const next = HEADINGS.find((h) => h.line > heading.line && h.level <= heading.level)
    const items = TOKENS.filter((t) => t.type === 'list_item_open' && t.map![0] > heading.line && (!next || t.map![0] < next.line))
      .map((t) => LINES.slice(t.map![0], t.map![1]).join(' ').replace(/\s+/g, ' '))
    expect(items).toHaveLength(LINES_SAID.length)
    for (const [i, words] of LINES_SAID.entries()) {
      expect(items.filter((item) => item.includes(words)), words).toHaveLength(1)
      expect(items[i], words).toContain(words)
    }
  })

  it('takes a heading in a comment as the title, the slide\'s and the lecture\'s', () => {
    said('A heading inside an HTML comment')
    const source = '---\n---\n<!--\n# Draft\n-->\n# Shown\n'
    expect(compile(source)[0].title).toBe('Draft')
    expect(lectureTitle(source, 'folder')).toBe('Draft')
  })

  it("builds space: task and trace: on a scene that can't solve for its joints", () => {
    said('`space: task` or `trace:`')
    const trajectory = '{ from: { swing: 0 }, to: { swing: 1 }, profile: cubic, duration: 1, space: task, trace: [task] }'
    expect(compile(`---\nscene: pendulum\ntrajectory: ${trajectory}\n---\n`)).toHaveLength(1)
  })

  it('builds the widgets that need a trajectory, or agilus-duo, without them', () => {
    said('A `path` widget without')
    // each widget the line names, and what it needs, as the Widget type table says
    const needs = NEEDS()
    said(`A \`path\` widget without a ${needs.path} trajectory`)
    said(`a \`transport\` without a ${needs.transport} one`)
    said('a `jointgraph` without a trajectory')
    said(`a \`toggle\` outside ${needs.toggle} does nothing`)
    const widgets = '[{ type: path }, { type: transport }, { type: jointgraph }, { type: toggle, labels: [a, b] }]'
    expect(compile(`---\nscene: arm\nwidgets: ${widgets}\n---\n`)).toHaveLength(1)
    // and with a trajectory that another control drives
    for (const [control, widget] of Object.entries(CONTROL_WIDGETS)) {
      for (const other of ['auto', 'time', 'slider'].filter((c) => c !== control)) {
        const trajectory = `{ from: { joint1: 0 }, to: { joint1: 1 }, profile: cubic, duration: 1, control: ${other} }`
        expect(compile(`---\nscene: arm\ntrajectory: ${trajectory}\nwidgets: [{ type: ${widget} }]\n---\n`), `${widget}, ${other}`).toHaveLength(1)
      }
    }
  })

  it('builds idle:, script: and trajectory: on the same joint', () => {
    said('`idle:`, `script:` and `trajectory:`')
    withTestCourse()
    const trajectory = '{ from: { x: 0 }, to: { x: 0.3 }, profile: cubic, duration: 1 }'
    expect(compile(`---\nscene: cart\nidle: { x: { amp: 0.1, freq: 1 } }\nscript: sway\ntrajectory: ${trajectory}\n---\n`)).toHaveLength(1)
  })

  it('builds scene: "", in the compiler and the deck generator', () => {
    said('`scene: ""` builds')
    expect(compile('---\nscene: ""\n---\n')[0].scene).toBe('')
    expect(() => build('---\nscene: ""\n---\n')).not.toThrow()
  })

  it('cuts a code block that shows a fence line, and can run the slides after it into its own', () => {
    said('A code block that shows a')
    said("what it shows can be the slide's title, a step or a new slide")
    const source = '---\n---\n## Fences\n\n````md\n```\n````\n\n---\nscene: arm\n---\n## Next\n\n---\n---\n## Third\n'
    const slides = compile(source)
    expect(slides).toHaveLength(1)
    expect(html(slides[0])).toContain('<h2>Third</h2>')
  })

  it('builds HTML that names a file in other ways', () => {
    said('HTML that names a file in other ways')
    for (const sample of [
      '<link rel="stylesheet" href="x.css">',
      '<svg><use href="sprite.svg#a"/></svg>',
      '<style>@import "x.css";</style>',
      '<style>.x { background: url(x.png) }</style>',
      '<a href="notes.pdf">notes</a>',
      '<div title="a > b" style="background: url(x.png)"></div>',
    ]) {
      expect(compile(`---\n---\n${sample}\n`), sample).toHaveLength(1)
    }
  })
})
