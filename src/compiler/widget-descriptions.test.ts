import { describe, expect, it } from 'vitest'
import type { PlotWidgetSpec } from '../engine/slide-types'
import type { WidgetBuilder } from '../overlay/widgets'
import type buildPlot from '../overlay/widgets/plot'
import plotYaml from '../overlay/widgets/plot.yaml?raw'
import { describedChecker, readWidgetDescription, readWidgetDescriptions } from './widget-descriptions'

const read = (text: string) => readWidgetDescription('src/overlay/widgets/gauge.yaml', text)

describe("a widget's description", () => {
  it("reads plot's parameters in their order, with their options", () => {
    expect(readWidgetDescription('src/overlay/widgets/plot.yaml', plotYaml)).toEqual({
      type: 'plot',
      path: 'src/overlay/widgets/plot.yaml',
      params: [
        { name: 'bind', type: 'channel', fields: ['measured', 'setpoint', 'error'], required: true },
        { name: 'label', type: 'text' },
        { name: 'range', type: 'range' },
        { name: 'window', type: 'number', above: 0, default: 6, unit: 'seconds' },
      ],
    })
  })

  it("names the fields of plot's spec, the one its builder takes (a field added to one and not the other fails here)", () => {
    // a type error when plot.ts stops taking the spec; a type import, so uPlot stays out of the test
    const takes = (build: typeof buildPlot): WidgetBuilder<PlotWidgetSpec> => build
    expect(takes).toBeTypeOf('function')
    // a type error when the spec gains a field this doesn't give
    const every: Required<PlotWidgetSpec> = { type: 'plot', bind: 'joint2', label: 'q', range: [0, 1], window: 6 }
    const { params } = readWidgetDescription('src/overlay/widgets/plot.yaml', plotYaml)
    expect(params.map((param) => param.name)).toEqual(Object.keys(every).filter((key) => key !== 'type'))
  })

  it('names the line of what is wrong in it', () => {
    expect(() => read('parms:\n  a: { type: text }\n')).toThrow("src/overlay/widgets/gauge.yaml, line 1: 'parms' isn't part of a widget's description. Did you mean 'params'? It has: params")
    expect(() => read('params:\n  a: { type: text }\n  b: { type: numbr }\n')).toThrow(
      "gauge.yaml, line 3: the parameter 'b' has no type 'numbr'. Did you mean 'number'? They are: text, number, range, channel",
    )
    // the example in docs/widgets.md
    expect(() => readWidgetDescription('src/overlay/widgets/plot.yaml', plotYaml.replace('type: number', 'type: numbr'))).toThrow(
      "src/overlay/widgets/plot.yaml, line 6: the parameter 'window' has no type 'numbr'. Did you mean 'number'?",
    )
    expect(() => read('params:\n  type: { type: text }\n')).toThrow("line 2: 'type' is the widget's type")
    expect(() => read('params:\n  __proto__: { type: text }\n')).toThrow("line 2: a parameter can't be named '__proto__'")
    expect(() => read('params:\n  a: { type: text, unit: m }\n')).toThrow("line 2: a text parameter says type, required, default (got 'unit' on 'a')")
    expect(() => read('params:\n  a: { type: number, above: 0, atLeast: 1 }\n')).toThrow("line 2: the parameter 'a' has 'above' or 'atLeast', not both")
    expect(() => read('params:\n  a: { type: number, above: 0, default: 0 }\n')).toThrow("line 2: the default of 'a' must be a positive number")
    expect(() => read('params:\n  a: { type: text, required: true, default: x }\n')).toThrow("the parameter 'a' is required, so it has no default")
    expect(() => read('params:\n  a: { type: channel, fields: [] }\n')).toThrow("'fields' on 'a' is a list of words")
    expect(() => read('params:\n  a: text\n')).toThrow("line 2: the parameter 'a' needs its type: a: { type: number }")
    expect(() => readWidgetDescription('src/overlay/widgets/Gauge.yaml', 'params:\n')).toThrow("a widget's type, its file's name, is lower-case")
  })

  it("is its file's type, which no other description has", () => {
    expect(read('params:\n').params).toEqual([])
    expect(() => readWidgetDescriptions({ 'a/gauge.yaml': 'params:\n', 'b/gauge.yml': 'params:\n' })).toThrow(
      "a/gauge.yaml and b/gauge.yml are both the widget 'gauge': a widget's type is its own",
    )
  })
})

describe("a described widget's checker", () => {
  /** a slide whose scene has every channel */
  const none = { channel: () => undefined }
  const gauge = describedChecker(
    read(
      'params:\n' +
        '  source: { type: channel, required: true }\n' +
        '  title: { type: text, default: Gauge }\n' +
        '  scale: { type: range }\n' +
        '  speed: { type: number, atLeast: 1, unit: m/s }\n' +
        '  step: { type: number }\n',
    ),
  )

  it('gives the type, then the parameters in the order of the description, with defaults', () => {
    const spec = gauge.check({ step: 2, source: 'joint1', type: 'gauge' }, 1, none)
    expect(spec).toEqual({ type: 'gauge', source: 'joint1', title: 'Gauge', step: 2 })
    expect(Object.keys(spec)).toEqual(['type', 'source', 'title', 'step'])
  })

  it("checks a channel parameter's name against the slide's scene, without its field, under the parameter's key", () => {
    const named: string[][] = []
    const checking = { channel: (name: string, key: string) => void named.push([name, key]) }
    gauge.check({ type: 'gauge', source: 'joint1' }, 1, checking)
    expect(named).toEqual([['joint1', 'source']])
    const plot = describedChecker(read('params:\n  bind: { type: channel, fields: [setpoint], required: true }\n'))
    plot.check({ type: 'plot', bind: 'joint2.setpoint' }, 1, checking)
    expect(named[1]).toEqual(['joint2', 'bind'])
  })

  it('refuses what the description does not allow, in words that say why', () => {
    expect(() => gauge.check({ type: 'gauge' }, 3, none)).toThrow("slides: widget on slide 3 is missing 'source'")
    expect(() => gauge.check({ type: 'gauge', source: 'j1', colour: 'red' }, 3, none)).toThrow("slides: slide 3 gauge widget has unknown key 'colour'")
    expect(() => gauge.check({ type: 'gauge', source: 'j1.error' }, 3, none)).toThrow("slides: slide 3 gauge source takes no field ('.error')")
    expect(() => gauge.check({ type: 'gauge', source: 'j1', title: 5 }, 3, none)).toThrow('slides: slide 3 gauge title must be text')
    expect(() => gauge.check({ type: 'gauge', source: 'j1', scale: [0] }, 3, none)).toThrow('slides: slide 3 gauge scale must be [min, max]')
    expect(() => gauge.check({ type: 'gauge', source: 'j1', speed: 0.5 }, 3, none)).toThrow('slides: slide 3 gauge speed must be a number of m/s, at least 1')
    expect(() => gauge.check({ type: 'gauge', source: 'j1', step: 'x' }, 3, none)).toThrow('slides: slide 3 gauge step must be a number')
  })

  it("reads what the slide wrote, never what every object has: a course's parameter may be named 'constructor' (docs/course-widgets.md)", () => {
    const meter = describedChecker(readWidgetDescription('lysark/widgets/meter.yaml', 'params:\n  constructor: { type: text, default: hi }\n  valueOf: { type: number, required: true }\n  toString: { type: text }\n'))
    const spec = meter.check({ type: 'meter', valueOf: 2 }, 1, none)
    expect(spec).toEqual({ type: 'meter', constructor: 'hi', valueOf: 2 })
    expect(Object.keys(spec)).toEqual(['type', 'constructor', 'valueOf'])
    expect(meter.check({ type: 'meter', valueOf: 2, constructor: 'there', toString: 'x' }, 1, none)).toEqual({
      type: 'meter',
      constructor: 'there',
      valueOf: 2,
      toString: 'x',
    })
    expect(() => meter.check({ type: 'meter' }, 4, none)).toThrow("slides: widget on slide 4 is missing 'valueOf'")
  })
})
