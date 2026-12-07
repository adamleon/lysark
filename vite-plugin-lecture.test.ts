import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deckModuleCode, lectureTitle, listLectures } from './vite-plugin-lecture'
import { lecturesIn } from './scripts/lectures.mjs'
import { useScenes } from './src/scenes/catalogue'
import { engineScenes } from './vite-plugin-scenes'
import { useWidgetDescriptions, widgetDescriptions } from './src/compiler/widget-descriptions'
import { scriptDescriptions, useScriptDescriptions } from './src/compiler/script-descriptions'

describe('deckModuleCode', () => {
  let lecture: string
  const ENGINE = '/engine'
  /** the deck module of a lecture whose scene file has these objects, and whose slides run `scene` */
  const deck = (scene: string | null, objects: string) => {
    writeFileSync(join(lecture, 'slides.md'), scene ? `---\nscene: ${scene}\n---\n# x\n` : '---\nid: a\n---\n# x\n')
    writeFileSync(join(lecture, 'scenes', 'arm.yaml'), `base: arm\nobjects:\n${objects}`)
    return deckModuleCode(ENGINE, lecture)
  }

  beforeAll(() => {
    lecture = mkdtempSync(join(tmpdir(), 'lysark-deck-'))
    mkdirSync(join(lecture, 'scenes'))
  })
  afterAll(() => rmSync(lecture, { recursive: true, force: true }))

  it('imports the model loader, with the models, when a scene the slides run has a model', () => {
    const code = deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n  part:\n    model: models/part.stl\n    parent: table\n')
    expect(code).toContain(`import slides, { models } from ${JSON.stringify(join(lecture, 'slides.md').replace(/\\/g, '/'))}`)
    expect(code).toContain('import { modelLoader } from "/engine/src/scene/models.ts"')
    expect(code).toMatch(/defineDeck\(\{ scenes: \{ "arm": scene0 \}, slides, objects: .*"model":\{"src":"models\/part\.stl".*, models: modelLoader\(models\), modules: \[\], described: /)
  })

  it('carries what the description of each scene it runs says, for lysark check to compare', () => {
    const code = deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n')
    const described = JSON.parse(/described: (\{.*\}) \}\)$/.exec(code)![1])
    expect(described).toEqual({
      arm: {
        path: 'src/robotics/scenes/arm.yaml',
        joints: [
          { name: 'joint1', min: -3.1416, max: 3.1416 },
          { name: 'joint2', min: -1.9, max: 1.9 },
          { name: 'joint3', min: -2.4, max: 2.4 },
        ],
        channels: [],
        anchors: ['base', 'end_effector'],
      },
    })
    expect(code).toContain('import scene0 from "/engine/src/robotics/scenes/arm.ts"')
  })

  it("imports a course's own scene from the course's folder, and carries its description's path from there", () => {
    const descriptions = engineScenes(import.meta.dirname)
    const arm = descriptions.find((d) => d.name === 'arm')!
    useScenes([...descriptions.filter((d) => d.name !== 'arm'), { ...arm, path: 'lysark/scenes/arm.yaml', course: true }])
    try {
      writeFileSync(join(lecture, 'slides.md'), '---\nscene: arm\n---\n# x\n')
      const code = deckModuleCode(ENGINE, lecture, '/course')
      expect(code).toContain('import scene0 from "/course/lysark/scenes/arm.ts"')
      expect(JSON.parse(/described: (\{.*\}) \}\)$/.exec(code)![1]).arm.path).toBe('lysark/scenes/arm.yaml')
      // the engine's own code still comes from the engine
      expect(code).toContain('import { defineDeck } from "/engine/src/engine/deck.ts"')
    } finally {
      useScenes(descriptions)
    }
  })

  it("brings the engine's modules its slides use, for the page to install, and no other (docs/features.md)", () => {
    writeFileSync(join(lecture, 'slides.md'), '---\nscene: arm\nwidgets:\n  - { type: path }\n---\n# x\n')
    const code = deckModuleCode(ENGINE, lecture)
    expect(code).toContain('import module0 from "/engine/src/robotics/runtime.ts"')
    expect(code).toContain(', modules: [module0], described: ')
    for (const without of [deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n'), deck(null, '  table:\n    box: [0.4, 0.3, 0.4]\n')]) {
      expect(without).not.toContain('robotics/runtime.ts')
      expect(without).toContain(', modules: [], described: ')
    }
  })

  it('carries the builders of the described widgets its slides have, and no other (docs/widgets.md)', () => {
    writeFileSync(join(lecture, 'slides.md'), '---\nscene: arm\nwidgets:\n  - { type: plot, bind: joint1 }\n  - { type: slider, bind: joint2 }\n---\n# x\n')
    const code = deckModuleCode(ENGINE, lecture)
    expect(code).toContain('import widget0 from "/engine/src/overlay/widgets/plot.ts"')
    expect(code).toContain(', widgets: { "plot": widget0 }, modules: [], described: ')
    for (const without of [deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n'), deck(null, '  table:\n    box: [0.4, 0.3, 0.4]\n')]) {
      expect(without).not.toContain('widgets/plot.ts')
      expect(without).not.toContain('widgets: {')
    }
  })

  it("imports a course's own widget's builder from the course's folder, in place of the engine's of its type (docs/course-widgets.md)", () => {
    const before = widgetDescriptions()
    const plot = before.find((d) => d.type === 'plot')!
    useWidgetDescriptions([...before.filter((d) => d !== plot), { ...plot, path: 'lysark/widgets/plot.yaml', course: true }])
    try {
      writeFileSync(join(lecture, 'slides.md'), '---\nscene: arm\nwidgets:\n  - { type: plot, bind: joint1 }\n---\n# x\n')
      const code = deckModuleCode(ENGINE, lecture, '/course')
      expect(code).toContain('import widget0 from "/course/lysark/widgets/plot.ts"')
      expect(code).not.toContain('/engine/src/overlay/widgets/plot.ts')
      expect(code).toContain(', widgets: { "plot": widget0 }, modules: [], described: ')
    } finally {
      useWidgetDescriptions(before)
    }
  })

  it("carries the course's scripts its slides run, from the course's folder, with the joints each drives, and no other (docs/course-scripts.md)", () => {
    const before = scriptDescriptions()
    useScriptDescriptions([
      { name: 'other', path: 'lysark/scripts/other.yaml', drives: [], params: [] },
      { name: 'wave', path: 'lysark/scripts/wave.yaml', drives: ['joint1'], params: [] },
    ])
    try {
      writeFileSync(join(lecture, 'slides.md'), '---\nscene: arm\nscript: wave\n---\n# x\n---\nscene: arm\nscript: { name: wave }\n---\n# y\n')
      const code = deckModuleCode(ENGINE, lecture, '/course')
      expect(code).toContain('import script0 from "/course/lysark/scripts/wave.ts"')
      expect(code).not.toContain('other')
      expect(code).toMatch(/\}, scripts: \{ "wave": \{ script: script0, drives: \["joint1"\] \} \}, modules: \[\], described: /)
      // a lecture without one carries none, and its file is as it was
      for (const without of [deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n'), deck(null, '')]) {
        expect(without).not.toContain('scripts')
        expect(without).not.toContain('import script')
      }
    } finally {
      useScriptDescriptions(before)
    }
  })

  it('carries no model loader for a lecture without models, or with them only in a scene no slide runs', () => {
    for (const code of [deck('arm', '  table:\n    box: [0.4, 0.3, 0.4]\n'), deck(null, '  part:\n    model: models/part.stl\n')]) {
      expect(code).not.toContain('modelLoader')
      expect(code).not.toContain('{ models }')
      expect(code).toMatch(/^import slides from /m)
    }
  })
})

describe("a course's lectures, as lysark dev lists them and the CLI finds them", () => {
  it('are the folders with a slides.md, through a link too, passing over a loop of links or a link to nothing', () => {
    const root = mkdtempSync(join(tmpdir(), 'lysark-lectures-'))
    try {
      const lectures = join(root, 'lectures')
      mkdirSync(join(lectures, 'one'), { recursive: true })
      writeFileSync(join(lectures, 'one', 'slides.md'), '# One\n')
      mkdirSync(join(lectures, 'notes'))
      mkdirSync(join(root, 'elsewhere'))
      writeFileSync(join(root, 'elsewhere', 'slides.md'), '# Two\n')
      // junctions on Windows, which need no rights: to a lecture, to each other, and to nothing
      symlinkSync(join(root, 'elsewhere'), join(lectures, 'two'), 'junction')
      symlinkSync(join(lectures, 'b'), join(lectures, 'a'), 'junction')
      symlinkSync(join(lectures, 'a'), join(lectures, 'b'), 'junction')
      symlinkSync(join(root, 'nowhere'), join(lectures, 'gone'), 'junction')
      expect(lecturesIn(root).map((lecture: { name: string }) => lecture.name)).toEqual(['one', 'two'])
      expect(listLectures(lectures).map((lecture) => [lecture.name, lecture.title])).toEqual([
        ['one', 'One'],
        ['two', 'Two'],
      ])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('lectureTitle', () => {
  it('takes the first heading in a slide body', () => {
    expect(lectureTitle('---\nid: a\n---\n# Baneplanlegging\n\n## Sub', 'fb')).toBe('Baneplanlegging')
  })

  it('skips YAML comments in frontmatter and headings in code fences', () => {
    const text = '---\n# a yaml comment\nid: a\n---\n```\n# not a title\n```\n# Real title'
    expect(lectureTitle(text, 'fb')).toBe('Real title')
  })

  it('ignores a byte-order mark', () => {
    expect(lectureTitle('﻿---\nid: a\n# comment\n---\n# Real', 'fb')).toBe('Real')
  })

  it('strips markdown emphasis and math dollars', () => {
    expect(lectureTitle('---\n---\n# PID & *tuning*: $x$', 'fb')).toBe('PID & tuning: x')
  })

  it('falls back to the folder name', () => {
    expect(lectureTitle('---\nid: a\n---\nno heading', 'fallback')).toBe('fallback')
  })
})
