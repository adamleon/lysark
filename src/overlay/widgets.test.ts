import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SceneInstance } from '../engine/scene-types'
import type { WidgetSpec } from '../engine/slide-types'
import { WidgetBuilders } from './widgets'

afterEach(() => vi.restoreAllMocks())

describe('WidgetBuilders', () => {
  it('builds each widget with the builder added for its type, and the context', () => {
    const scene = { channels: {} } as unknown as SceneInstance
    let wakes = 0
    const widgets = new WidgetBuilders({ scene: () => scene, wake: () => wakes++ })
    const el = {} as HTMLElement
    widgets.add('plot', (spec, ctx) => {
      ctx.wake()
      return ctx.scene() === scene && spec.bind === 'joint2.error' ? { el } : null
    })
    widgets.add('curve', () => null)
    expect(widgets.build({ type: 'plot', bind: 'joint2.error' })?.el).toBe(el)
    expect(wakes).toBe(1)
    expect(widgets.build({ type: 'curve', profile: 'cubic' } as WidgetSpec)).toBeNull()
    expect(widgets.types).toEqual(['plot', 'curve'])
  })

  it('takes one builder per type, and says when a lecture has a widget nothing builds', () => {
    const widgets = new WidgetBuilders({ scene: () => null, wake: () => undefined })
    widgets.add('slider', () => null)
    expect(() => widgets.add('slider', () => null)).toThrow("the widget type 'slider' has a builder already")
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(widgets.build({ type: 'plot', bind: 'x' })).toBeNull()
    expect(error).toHaveBeenCalledWith("widget 'plot': this lecture file has nothing that builds it")
  })

  it("lets a course's widget take the place of the engine's or a module's of its type (docs/course-widgets.md)", () => {
    const widgets = new WidgetBuilders({ scene: () => null, wake: () => undefined })
    const el = {} as HTMLElement
    widgets.add('slider', () => null)
    widgets.add('curve', () => null)
    widgets.add('curve', () => ({ el }), true)
    widgets.add('gauge' as WidgetSpec['type'], () => ({ el }), true)
    expect(widgets.build({ type: 'curve' } as WidgetSpec)?.el).toBe(el)
    expect(widgets.types).toEqual(['slider', 'curve', 'gauge'])
  })
})
