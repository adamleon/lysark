import { afterEach, describe, expect, it } from 'vitest'
import { compileLecture } from './compile-slides'
import { allSlideKeys, useSlideKeys, type SlideKey } from './slide-keys'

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
  afterEach(() => useSlideKeys([]))

  it("takes a module's key after the engine's, and carries its value under its name right after anchored", () => {
    useSlideKeys([note])
    const { slides } = compileLecture('---\nid: a\nnote:\n  text: hi\n  at: top\n---\n# A\n', {})
    expect(given(slides[0]).note).toEqual({ text: 'hi', at: 'top', line: 3, atLine: 5 })
    expect(Object.keys(slides[0])).toEqual(['id', 'title', 'scene', 'layout', 'effective', 'widgets', 'anchored', 'note', 'fragments'])
  })

  it("lists a module's keys among a slide's keys, and its scene-only ones among those a slide without a scene can't have", () => {
    useSlideKeys([note, { name: 'pin', sceneOnly: true, parse: () => true }])
    expect(() => compileLecture('---\nid: a\nnots: 1\n---\n# A\n', {})).toThrow(
      "slides.md, line 3: slide 1 has the key 'nots', which a slide doesn't have. Did you mean 'note'? " +
        "A slide's keys are: id, scene, layout, joints, camera, widgets, anchored, idle, trajectory, note, pin.",
    )
    expect(() => compileLecture('---\nid: a\npin: yes\n---\n# A\n', {})).toThrow(
      'slides: scene-less slide 1 cannot declare joints, camera, widgets, anchored, idle, trajectory, or pin (spec §3)',
    )
    const { slides } = compileLecture('---\nscene: arm\npin: yes\n---\n# A\n', {})
    expect(given(slides[0]).pin).toBe(true)
  })

  it("won't let a module take a key the engine has", () => {
    expect(() => allSlideKeys([{ ...note, name: 'idle' }])).not.toThrow()
    useSlideKeys([{ ...note, name: 'idle' }])
    expect(() => allSlideKeys([{ ...note, name: 'idle' }])).toThrow("the slide key 'idle' is there twice")
    useSlideKeys([{ ...note, name: 'camera' }])
    expect(() => allSlideKeys([])).toThrow("the slide key 'camera' is there twice")
  })
})
