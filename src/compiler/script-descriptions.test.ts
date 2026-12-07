import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compileSlides } from './compile-slides'
import { readScriptDescription, readScriptDescriptions, SCRIPT_KEY, scriptDescriptions, useScriptDescriptions } from './script-descriptions'

const SWAY = `drives: [joint_2]
params:
  amplitude: { type: number, default: 0.2, atLeast: 0 }
  period: { type: number, above: 0, unit: seconds }
  label: { type: text }
  watch: { type: channel, fields: [error] }
`
const read = (text: string, path = 'lysark/scripts/sway.yaml') => readScriptDescription(path, text)
const problem = (fn: () => unknown): string => {
  try {
    fn()
    return 'no error'
  } catch (err) {
    return (err as Error).message
  }
}

describe("a script's description (docs/course-scripts.md)", () => {
  it('reads the joints it drives and its settings, as a widget reads its parameters', () => {
    expect(read(SWAY)).toEqual({
      name: 'sway',
      path: 'lysark/scripts/sway.yaml',
      drives: ['joint_2'],
      params: [
        { name: 'amplitude', type: 'number', default: 0.2, atLeast: 0 },
        { name: 'period', type: 'number', above: 0, unit: 'seconds' },
        { name: 'label', type: 'text' },
        { name: 'watch', type: 'channel', fields: ['error'] },
      ],
    })
  })

  it('takes an empty file, or either part alone, as nothing of that part', () => {
    expect(read('')).toEqual({ name: 'sway', path: 'lysark/scripts/sway.yaml', drives: [], params: [] })
    expect(read('# nothing yet\n').drives).toEqual([])
    expect(read('drives: [a, b]\n')).toMatchObject({ drives: ['a', 'b'], params: [] })
    expect(read('params:\n  k: { type: number }\n')).toMatchObject({ drives: [] })
    expect(read('drives:\nparams:\n').drives).toEqual([])
  })

  it('refuses what a description is not, at its line', () => {
    expect(problem(() => read('drives: [x]\nparam:\n  k: { type: number }\n'))).toBe(
      "lysark/scripts/sway.yaml, line 2: 'param' isn't part of a script's description. Did you mean 'params'? It has: drives, params",
    )
    expect(problem(() => read('drives: x\n'))).toBe("lysark/scripts/sway.yaml, line 1: 'drives' is the list of the joints the script moves: drives: [x]")
    expect(problem(() => read('drives:\n  - x\n  - 3\n'))).toBe("lysark/scripts/sway.yaml, line 3: 'drives' is the list of the joints the script moves: drives: [x]")
    expect(problem(() => read('drives: [x, x]\n'))).toBe("lysark/scripts/sway.yaml, line 1: the joint 'x' is in 'drives' twice")
    expect(problem(() => read('params:\n  name: { type: text }\n'))).toBe(
      "lysark/scripts/sway.yaml, line 2: 'name' is the script's name, which a slide writes in script: { name: … }: a setting can't be named so",
    )
    expect(problem(() => read('params:\n  __proto__: { type: text }\n'))).toMatch(/can't be named '__proto__'/)
    expect(problem(() => read('params: [a]\n'))).toBe(
      "lysark/scripts/sway.yaml, line 1: 'params' is the script's settings by name, each with its type: amplitude: { type: number }",
    )
    expect(problem(() => read('[a, b]\n'))).toBe("lysark/scripts/sway.yaml, line 1: a script's description is a YAML mapping with 'drives' and 'params'")
    expect(problem(() => read('params:\n  k: { type: number, max: 1 }\n'))).toMatch(/a number parameter says type, required, default, above, atLeast, unit \(got 'max' on 'k'\)/)
    expect(problem(() => read('', 'lysark/scripts/Sway.yaml'))).toBe(
      "lysark/scripts/Sway.yaml: a script's name, its file's name, is lower-case letters, digits and dashes, starting with a letter",
    )
    expect(problem(() => readScriptDescriptions({ 'lysark/scripts/sway.yaml': '', 'lysark/scripts/sway.yml': '' }))).toBe(
      "lysark/scripts/sway.yaml and lysark/scripts/sway.yml are both the script 'sway': a script's name is its own",
    )
  })
})

describe('the slide key script: (docs/course-scripts.md)', () => {
  const before = scriptDescriptions()
  beforeEach(() => useScriptDescriptions(readScriptDescriptions({ 'lysark/scripts/sway.yaml': SWAY, 'lysark/scripts/still.yaml': '' })))
  afterEach(() => useScriptDescriptions(before))

  const POSES = 'base: agilus\nposes:\n  home: [0, 0, 0, 0, 0, 0]\n  wrist: { joint_4: 1.2 }\n'
  const deck = (...frontmatters: string[]) => frontmatters.map((f, i) => `---\n${f}\n---\n# S${i + 1}\n`).join('')
  const compile = (...frontmatters: string[]) => compileSlides(deck(...frontmatters), { 'scenes/celle.yaml': POSES })
  const fails = (...frontmatters: string[]) => problem(() => compile(...frontmatters))

  it('runs a script by name, or by name with its settings, defaults filled in, in the description\'s order', () => {
    const [a, b] = compile('scene: agilus\nscript: still', 'scene: agilus\nscript: { period: 2, name: sway, watch: joint_1.error }')
    expect(a.script).toEqual({ name: 'still' })
    expect(b.script).toEqual({ name: 'sway', amplitude: 0.2, period: 2, watch: 'joint_1.error' })
    expect(Object.keys(b.script!)).toEqual(['name', 'amplitude', 'period', 'watch'])
  })

  it("a slide without one carries none, as before", () => {
    const [slide] = compile('scene: agilus')
    expect('script' in slide).toBe(false)
  })

  it('refuses a name the course has no script of, guessing, and says how to make one when it has none', () => {
    expect(fails('scene: agilus\nscript: swya')).toBe(
      "slides.md, line 3: slide 1 runs the script 'swya', which the course doesn't have. Did you mean 'sway'? Its scripts are: still, sway.",
    )
    expect(fails('scene: agilus\nscript:\n  name: nope\n  period: 1')).toMatch(/^slides\.md, line 4: slide 1 runs the script 'nope'/)
    useScriptDescriptions([])
    expect(fails('scene: agilus\nscript: sway')).toBe(
      "slides.md, line 3: slide 1 runs the script 'sway', but the course has no scripts: a script is lysark/scripts/sway.ts, with sway.yaml beside it (docs/course-scripts.md).",
    )
  })

  it('runs one script: a list, a number, or a mapping without its name is refused', () => {
    const one = 'runs one script: script: sway, or script: { name: sway, amplitude: 0.3 }'
    expect(fails('scene: agilus\nscript: [sway, still]')).toBe(`slides.md, line 3: slide 1 ${one}`)
    expect(fails('scene: agilus\nscript: 3')).toBe(`slides.md, line 3: slide 1 ${one}`)
    expect(fails('scene: agilus\nscript: { period: 2 }')).toBe(`slides.md, line 3: slide 1 ${one}`)
    expect(fails('scene: agilus\nscript:\n  name: 3\n  period: 2')).toBe(`slides.md, line 4: slide 1 ${one}`)
  })

  it('checks the settings against the description, at their lines', () => {
    expect(fails('scene: agilus\nscript:\n  name: sway\n  period: 2\n  amplitud: 0.1')).toBe(
      "slides.md, line 6: slide 1's script 'sway' has no setting 'amplitud'. Did you mean 'amplitude'? Its settings are: amplitude, period, label, watch (lysark/scripts/sway.yaml).",
    )
    expect(fails('scene: agilus\nscript: { name: still, k: 1 }')).toBe(
      "slides.md, line 3: slide 1's script 'still' has no setting 'k'. It has no settings (lysark/scripts/still.yaml).",
    )
    expect(fails('scene: agilus\nscript:\n  name: sway\n  period: 0')).toBe(
      "slides.md, line 5: slide 1's script 'sway' period must be a positive number of seconds",
    )
    expect(fails('scene: agilus\nscript:\n  name: sway\n  period: 1\n  watch: joint_9')).toMatch(
      /^slides\.md, line 6: slide 1's script: names the channel 'joint_9', which the scene 'agilus' doesn't have\./,
    )
    // a setting named as Object's own methods are is one the slide doesn't give
    expect(fails('scene: agilus\nscript: { name: sway, constructor: 1, period: 1 }')).toMatch(/has no setting 'constructor'/)
  })

  it('a required setting is there', () => {
    useScriptDescriptions(readScriptDescriptions({ 'lysark/scripts/sway.yaml': 'params:\n  period: { type: number, required: true }\n' }))
    expect(fails('scene: agilus\nscript: sway')).toBe("slides.md, line 3: slide 1's script 'sway' needs the setting 'period' (lysark/scripts/sway.yaml)")
  })

  it('only on a slide with a scene', () => {
    expect(fails('script: still')).toBe(
      'slides: scene-less slide 1 cannot declare joints, camera, widgets, anchored, idle, script, or trajectory (spec §3)',
    )
  })

  it("the joints it drives are the slide's scene's", () => {
    useScriptDescriptions(readScriptDescriptions({ 'lysark/scripts/sway.yaml': 'drives: [joint_22]\n' }))
    expect(fails('scene: agilus\nscript: sway')).toMatch(
      /^slides\.md, line 3: slide 1's script 'sway' \(lysark\/scripts\/sway\.yaml, drives:\) names the channel 'joint_22', which the scene 'agilus' doesn't have\. Did you mean 'joint_2'\?/,
    )
  })

  it('refuses a driven joint the slide sets itself in joints:, at its line, but not one the slides before set (the answer 4)', () => {
    expect(fails('scene: agilus\njoints:\n  joint_1: 0.1\n  joint_2: 0.5\nscript: sway')).toBe(
      "slides.md, line 5: slide 1 sets the joint 'joint_2' in joints:, which its script 'sway' drives (lysark/scripts/sway.yaml). " +
        'Leave it to the script, or set it on the slide before: the script starts from the joints the slides before set.',
    )
    // carried over from the slide before: the pose the script starts from
    const [, second] = compile('scene: agilus\njoints: { joint_2: 0.5 }', 'scene: agilus\njoints: { joint_1: 0.1 }\nscript: sway')
    expect(second.effective.joints).toEqual({ joint_1: 0.1, joint_2: 0.5 })
    expect(second.script?.name).toBe('sway')
  })

  it('refuses a named pose that sets a driven joint, saying how to name it instead; one that does not is taken', () => {
    expect(problem(() => compileSlides(deck('scene: celle\njoints: home\nscript: sway'), { 'scenes/celle.yaml': POSES }))).toBe(
      "slides.md, line 3: slide 1 has joints: home, and the pose 'home' sets the joint 'joint_2', which its script 'sway' drives (lysark/scripts/sway.yaml). " +
        'A pose the panel saves sets every joint: name it on the slide before, as the script starts from the joints the slides before set.',
    )
    const [slide] = compileSlides(deck('scene: celle\njoints: wrist\nscript: sway'), { 'scenes/celle.yaml': POSES })
    expect(slide.effective.joints).toEqual({ joint_4: 1.2 })
  })

  it("tells the panel the joints the script drives, and the note their sliders show", () => {
    expect(SCRIPT_KEY.drives!({ name: 'sway' })).toEqual(['joint_2'])
    expect(SCRIPT_KEY.drives!({ name: 'gone' })).toEqual([])
    // the joints the panel has sliders for, which it gives (src/editor/slide-motion.ts drivenJoints)
    expect(SCRIPT_KEY.drivesNote!({ name: 'sway' }, ['joint_2'])).toBe("The script 'sway' drives joint_2, so it can't be posed here.")
    expect(SCRIPT_KEY.drivesNote!({ name: 'sway' }, ['a', 'b', 'c'])).toBe("The script 'sway' drives a, b and c, so they can't be posed here.")
    expect(SCRIPT_KEY.moves).toBeUndefined()
  })
})
