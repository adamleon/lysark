import { afterEach, describe, expect, it } from 'vitest'
import { compileLecture } from './compile-slides'
import { allWidgetCheckers, useWidgetCheckers, type WidgetChecker } from './widget-checkers'
import type { WidgetSpec } from '../engine/slide-types'

const slide = (widget: string) => `---\nscene: arm\nwidgets:\n  - ${widget}\n---\n# A\n`

/** a module's widget for the tests: `gauge` carries its label */
const gauge: WidgetChecker = {
  type: 'gauge',
  check: (raw) => ({ type: 'gauge', label: raw.label }) as unknown as WidgetSpec,
}

describe('widget checkers', () => {
  afterEach(() => useWidgetCheckers([]))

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
    useWidgetCheckers([gauge])
    expect(compileLecture(slide('{ type: gauge, label: Fart }'), {}).slides[0].widgets).toEqual([{ type: 'gauge', label: 'Fart' }])
    expect(() => compileLecture(slide('{ type: dial }'), {})).toThrow(/\(supports: slider, plot, .*, jointgraph, gauge\)$/)
    useWidgetCheckers([{ ...gauge, type: 'plot' }])
    expect(() => allWidgetCheckers([{ ...gauge, type: 'plot' }])).toThrow("the widget type 'plot' is there twice")
  })
})
