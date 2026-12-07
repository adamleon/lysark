import { afterEach, describe, expect, it } from 'vitest'
import { compileLecture } from './compile-slides'
import { useModules, usedModules } from './modules'
import { allSlideKeys, useSlideKeys, type SlideKey } from './slide-keys'

/** the modules' keys the tests start with (src/test-setup.ts): robotics' trajectory */
const modules = usedModules()
const withModules = (...keys: SlideKey[]) => useSlideKeys([...modules.slideKeys!, ...keys])

/** a module's key for the tests: `note:` carries its text, its line, and the line of its own `at:` */
const note: SlideKey = {
  name: 'note',
  sceneOnly: false,
  nested: true,
  parse: (raw, { slideNo, lineOf }) => {
    if (typeof raw !== 'object' || raw === null) throw new Error(`slide ${slideNo} note must be a mapping`)
    return { ...raw, line: lineOf('note'), atLine: lineOf('note.at') }
  },
}

/** a compiled slide's values by name, for the keys the tests add */
const given = (slide: object) => slide as Record<string, unknown>

describe('slide keys', () => {
  afterEach(() => useModules([modules]))

  it("takes a module's key after the engine's, and carries its value under its name right after anchored", () => {
    withModules(note)
    const { slides } = compileLecture('---\nid: a\nnote:\n  text: hi\n  at: top\n---\n# A\n', {})
    expect(given(slides[0]).note).toEqual({ text: 'hi', at: 'top', line: 3, atLine: 5 })
    expect(Object.keys(slides[0])).toEqual(['id', 'title', 'scene', 'layout', 'effective', 'widgets', 'anchored', 'note', 'fragments'])
  })

  it("lists a module's keys among a slide's keys, and its scene-only ones among those a slide without a scene can't have", () => {
    withModules(note, { name: 'pin', sceneOnly: true, parse: () => true })
    expect(() => compileLecture('---\nid: a\nnots: 1\n---\n# A\n', {})).toThrow(
      "slides.md, line 3: slide 1 has the key 'nots', which a slide doesn't have. Did you mean 'note'? " +
        "A slide's keys are: id, scene, layout, joints, camera, widgets, anchored, idle, script, trajectory, note, pin.",
    )
    expect(() => compileLecture('---\nid: a\npin: yes\n---\n# A\n', {})).toThrow(
      'slides: scene-less slide 1 cannot declare joints, camera, widgets, anchored, idle, script, trajectory, or pin (spec §3)',
    )
    const { slides } = compileLecture('---\nscene: arm\npin: yes\n---\n# A\n', {})
    expect(given(slides[0]).pin).toBe(true)
  })

  it('make a compile before the modules are given fail on their keys, never leave them out', () => {
    useModules([])
    expect(() => compileLecture('---\nscene: agilus\ntrajectory: { from: {}, to: {} }\n---\n# A\n', {})).toThrow(
      "slides.md, line 3: slide 1 has the key 'trajectory', which a slide doesn't have.",
    )
  })

  it("won't let a module take a key the engine has", () => {
    expect(() => allSlideKeys([{ ...note, name: 'pin' }])).not.toThrow()
    expect(() => allSlideKeys([{ ...note, name: 'trajectory' }])).toThrow("the slide key 'trajectory' is there twice")
    withModules({ ...note, name: 'idle' })
    expect(() => allSlideKeys([{ ...note, name: 'idle' }])).toThrow("the slide key 'idle' is there twice")
    withModules({ ...note, name: 'camera' })
    expect(() => allSlideKeys([])).toThrow("the slide key 'camera' is there twice")
  })

  it("won't let a module take a field the compiler writes itself, which it would overwrite or lose", () => {
    for (const name of ['title', 'columns', 'effective', 'render', 'fragments']) {
      withModules({ ...note, name })
      expect(() => compileLecture('# A\n', {})).toThrow(`the slide key '${name}' is a field the compiler writes itself`)
    }
  })
})
