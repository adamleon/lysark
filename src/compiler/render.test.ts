import { describe, expect, it } from 'vitest'
import { compileLecture } from './compile-slides'
import { DEFAULT_RENDER, renderValue } from './render-types'
import { readTheme, themeCss } from '../course/theme-file'

/** a lecture with one slide that names the scene file `scenes/lit.yaml` */
const lecture = (sceneFile: string) =>
  compileLecture('---\nid: a\nscene: lit\n---\ntext\n\n---\nid: b\nscene: arm\n---\nmore\n', { 'scenes/lit.yaml': sceneFile })

describe("the renderer's settings (docs/render-settings.md)", () => {
  it('checks each value, saying what it can be', () => {
    expect(renderValue('tone-mapping', 'ACES')).toEqual({ value: 'aces' })
    expect(renderValue('tone-mapping', 'filmic')).toEqual({
      problem: "tone-mapping is 'filmic', which isn't one of three.js's. They are: none, linear, reinhard, cineon, aces, agx, neutral (none is the default)",
    })
    expect(renderValue('tone-mapping', 'agz')).toMatchObject({ problem: expect.stringContaining("Did you mean 'agx'?") })
    expect(renderValue('exposure', 1.2)).toEqual({ value: 1.2 })
    expect(renderValue('exposure', '0.8')).toEqual({ value: 0.8 })
    expect(renderValue('exposure', 0)).toMatchObject({ problem: expect.stringContaining('give a number above 0') })
    expect(renderValue('shadows', 'off')).toEqual({ value: 'off' })
    expect(renderValue('shadows', false)).toEqual({ value: 'off' })
    expect(renderValue('shadows', 'soft')).toEqual({ problem: "shadows is 'soft': give on or off" })
    expect(renderValue('pixel-ratio', 1.5)).toEqual({ value: 1.5 })
    expect(renderValue('pixel-ratio', 8)).toMatchObject({ problem: expect.stringContaining('from 0.5 to 4') })
  })

  it("has the look before them as its defaults: no tone mapping, exposure 1, shadows, at most 2 device pixels per pixel, no named look", () => {
    expect(DEFAULT_RENDER).toEqual({ 'tone-mapping': 'none', exposure: 1, shadows: 'on', 'pixel-ratio': 2, look: 'none' })
  })

  it('checks a look by its name (docs/looks.md)', () => {
    expect(renderValue('look', 'none')).toEqual({ value: 'none' })
    expect(renderValue('look', ' None ')).toEqual({ value: 'none' })
    expect(renderValue('look', 'nane')).toEqual({
      problem: "look is 'nane': 'nane' isn't one of the engine's looks. Did you mean 'none'? They are: none, toon, outline (none is the default); two apart by a space, such as 'toon outline', draw both",
    })
    expect(renderValue('look', 'none none')).toEqual({ problem: "look is 'none none': 'none' is there twice" })
    // two looks, in the order they nest, however they are written
    expect(renderValue('look', 'toon outline')).toEqual({ value: 'toon outline' })
    expect(renderValue('look', 'Outline  toon')).toEqual({ value: 'toon outline' })
    expect(renderValue('look', 'toon none')).toEqual({ problem: "look is 'toon none': none is no look, so it goes alone" })
    // a number, a mapping (which the files' readers hand over as undefined), nothing
    for (const raw of [3, undefined, null, '']) expect(renderValue('look', raw)).toMatchObject({ problem: expect.stringContaining("give a look's name.") })
  })

  it('takes a look in theme.yaml and in a scene file, and points a slide that names one to its scene file', () => {
    expect(themeCss(readTheme('render:\n  look: none\n'))).toBe('/* lysark/theme.yaml */\n:root {\n  --render-look: none;\n}\n')
    expect(lecture('base: arm\nrender:\n  look: none\n').slides[0].render).toEqual({ look: 'none' })
    expect(() => lecture('base: arm\nrender:\n  look: tooon\n')).toThrow("scenes/lit.yaml, line 3: look is 'tooon': 'tooon' isn't one of the engine's looks.")
    expect(() => compileLecture('---\nscene: arm\nlook: none\n---\n# A\n', {})).toThrow(
      "slides.md, line 3: slide 1 has the key 'look', which a slide doesn't have. " +
        "A slide's keys are: id, scene, layout, joints, camera, widgets, anchored, idle, script, trajectory. " +
        "A slide's look comes from its scene: give the slide a scene file with the look under render: (docs/looks.md).",
    )
    expect(() => compileLecture('---\nscene: arm\nrender: { shadows: off }\n---\n# A\n', {})).toThrow(
      "A slide's render settings come from its scene: give the slide a scene file with them under render: (docs/render-settings.md).",
    )
    // a key named like one of every object's own says nothing more
    for (const key of ['constructor', 'toString', '__proto__']) {
      expect(() => compileLecture(`---\nscene: arm\n${key}: 1\n---\n# A\n`, {})).toThrow(
        new RegExp(`has the key '${key}', which a slide doesn't have\\. A slide's keys are: [a-z, ]+\\.$`),
      )
    }
  })

  it("reads a course's settings from theme.yaml as tokens, the same on screen and in the PDF", () => {
    const theme = readTheme('render:\n  tone-mapping: aces\n  exposure: 1.2\n  pixel-ratio: 1.5\n')
    expect(theme.render).toEqual({ 'tone-mapping': 'aces', exposure: 1.2, 'pixel-ratio': 1.5 })
    expect(themeCss(theme)).toBe(
      '/* lysark/theme.yaml */\n:root {\n  --render-tone-mapping: aces;\n  --render-exposure: 1.2;\n  --render-pixel-ratio: 1.5;\n}\n',
    )
    expect(() => readTheme('render:\n  tonemapping: aces\n')).toThrow(
      "lysark/theme.yaml, line 2: 'tonemapping' isn't a render setting. Did you mean 'tone-mapping'? They are: tone-mapping, exposure, shadows, pixel-ratio, look",
    )
    expect(() => readTheme('render:\n  exposure: bright\n')).toThrow("lysark/theme.yaml, line 2: exposure is 'bright': give a number above 0")
  })

  it("gives a slide its scene file's settings, and leaves the slides of other scenes the course's", () => {
    const out = lecture('base: arm\nrender:\n  shadows: off\n  tone-mapping: agx\n')
    expect(out.slides[0].render).toEqual({ shadows: 'off', 'tone-mapping': 'agx' })
    expect(out.slides[1].render).toBeUndefined()
    expect(lecture('base: arm\n').slides[0].render).toBeUndefined()
  })

  it('names the line of a mistake in a scene file', () => {
    expect(() => lecture('base: arm\nrender:\n  shadow: off\n')).toThrow(
      "scenes/lit.yaml, line 3: 'shadow' isn't a render setting. Did you mean 'shadows'? They are: tone-mapping, exposure, shadows, pixel-ratio, look",
    )
    expect(() => lecture('base: arm\nrender:\n  pixel-ratio: 10\n')).toThrow("scenes/lit.yaml, line 3: pixel-ratio is '10': give a number from 0.5 to 4")
    expect(() => lecture('base: arm\nrender: dark\n')).toThrow("scenes/lit.yaml, line 2: 'render' is the renderer's settings under it")
  })
})
