import { afterEach, describe, expect, it } from 'vitest'
import { compileLecture } from './compile-slides'
import { useModules, usedModules } from './modules'
import { allWidgetCheckers, useWidgetCheckers, type WidgetChecker } from './widget-checkers'
import type { WidgetSpec } from '../engine/slide-types'

/** the modules' widgets the tests start with (src/test-setup.ts): robotics' six */
const modules = usedModules()
const withModules = (...checkers: WidgetChecker[]) => useWidgetCheckers([...modules.widgets!, ...checkers])

const slide = (widget: string) => `---\nscene: arm\nwidgets:\n  - ${widget}\n---\n# A\n`

/** a module's widget for the tests: `gauge` carries its label */
const gauge: WidgetChecker = {
  type: 'gauge',
  check: (raw) => ({ type: 'gauge', label: raw.label }) as unknown as WidgetSpec,
}

describe('widget checkers', () => {
  afterEach(() => useModules([modules]))

  it('read each widget by its type, and name every type when one has none', () => {
    expect(compileLecture(slide('{ type: plot, bind: joint1 }'), {}).slides[0].widgets).toEqual([{ type: 'plot', bind: 'joint1', window: 6 }])
    expect(() => compileLecture(slide('{ type: gauge, bind: joint1 }'), {})).toThrow(
      "slides: unknown widget type 'gauge' on slide 1 (supports: slider, plot, curve, path, toggle, transport, compare, jointgraph)",
    )
  })

  it('need a bind for slider and plot, and for no other type', () => {
    expect(() => compileLecture(slide('{ type: slider }'), {})).toThrow("slides: widget on slide 1 is missing 'bind'")
    expect(() => compileLecture(slide('{ type: plot, bind: "" }'), {})).toThrow("slides: widget on slide 1 is missing 'bind'")
    expect(compileLecture(slide('{ type: path }'), {}).slides[0].widgets).toEqual([{ type: 'path' }])
  })

  it("take a module's types after the engine's, and none twice", () => {
    withModules(gauge)
    expect(compileLecture(slide('{ type: gauge, label: Fart }'), {}).slides[0].widgets).toEqual([{ type: 'gauge', label: 'Fart' }])
    expect(() => compileLecture(slide('{ type: dial }'), {})).toThrow(/\(supports: slider, plot, .*, jointgraph, gauge\)$/)
    withModules({ ...gauge, type: 'plot' })
    expect(() => allWidgetCheckers([{ ...gauge, type: 'plot' }])).toThrow("the widget type 'plot' is there twice")
  })

  it("let a course's described widget take the place of the engine's or a module's of its type (docs/course-widgets.md)", () => {
    const slider: WidgetChecker = { type: 'slider', check: () => ({ type: 'slider' }) as unknown as WidgetSpec }
    const plot: WidgetChecker = { type: 'plot', check: () => ({ type: 'plot' }) as unknown as WidgetSpec }
    const mine = (type: string): WidgetChecker => ({ type, check: () => ({ type, mine: true }) as unknown as WidgetSpec })
    const types = (checkers: WidgetChecker[]) => checkers.map((checker) => checker.type)
    // the engine's, the course's, then the modules', each type once
    expect(types(allWidgetCheckers([slider, plot], [mine('gauge')]))).toEqual(['slider', 'plot', 'gauge', 'curve', 'path', 'toggle', 'transport', 'compare', 'jointgraph'])
    const taken = allWidgetCheckers([slider, plot], [mine('plot'), mine('curve'), mine('slider')])
    expect(types(taken)).toEqual(['plot', 'curve', 'slider', 'path', 'toggle', 'transport', 'compare', 'jointgraph'])
    for (const type of ['plot', 'curve', 'slider']) expect(taken.find((checker) => checker.type === type)!.check({}, 1, { channel: () => undefined })).toEqual({ type, mine: true })
    // two of the course's with one type are still twice
    expect(() => allWidgetCheckers([slider], [mine('gauge'), mine('gauge')])).toThrow("the widget type 'gauge' is there twice")
  })
})
