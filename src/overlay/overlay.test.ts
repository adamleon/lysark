import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FrameLoop } from '../engine/frame-loop'
import type { CompiledSlide, WidgetSpec } from '../engine/slide-types'
import { Overlay, WidgetError, type WidgetHandle } from './overlay'

// The tests run without a DOM; the overlay only needs these few parts of an element.
class FakeElement {
  className = ''
  innerHTML = ''
  dataset: Record<string, string> = {}
  style = { setProperty: () => undefined }
  readonly children: FakeElement[] = []
  private readonly classes = new Set<string>()
  readonly classList = {
    add: (name: string) => this.classes.add(name),
    remove: (name: string) => this.classes.delete(name),
    toggle: (name: string, on: boolean) => (on ? this.classes.add(name) : this.classes.delete(name)),
  }
  appendChild(el: FakeElement): FakeElement {
    this.children.push(el)
    return el
  }
  append(...els: FakeElement[]): void {
    for (const el of els) this.appendChild(el)
  }
  remove(): void {}
  querySelectorAll(): FakeElement[] {
    return []
  }
}

const PLOT: WidgetSpec = { type: 'plot', bind: 'joint2.error' }

function slide(id: string): CompiledSlide {
  return { id, title: id, layout: 'panel', effective: {}, widgets: [PLOT], anchored: [], fragments: [`<h1>${id}</h1>`] } as unknown as CompiledSlide
}

/** a context whose every widget is `widget`, a fresh one each time the slide is built */
function builds(widget: () => Omit<WidgetHandle, 'el'>) {
  return { createWidget: () => ({ el: new FakeElement() as unknown as HTMLElement, ...widget() }) }
}

const TOFIXED = "Cannot read properties of undefined (reading 'toFixed')"

/** the timers the overlay set (its fade), which run only when the test says the fade is over */
let timers: Map<number, () => void>

/** the fade is over: the timers set run */
function fadeOver(): void {
  const due = [...timers.values()]
  timers.clear()
  for (const run of due) run()
}

beforeEach(() => {
  timers = new Map()
  let id = 0
  vi.stubGlobal('window', {
    setTimeout: (run: () => void) => {
      timers.set(++id, run)
      return id
    },
    clearTimeout: (n: number) => timers.delete(n),
  })
  vi.stubGlobal('document', { createElement: () => new FakeElement() })
  vi.stubGlobal('requestAnimationFrame', () => 0)
})

afterEach(() => vi.unstubAllGlobals())

describe('Overlay', () => {
  it("stops a slide's widgets as its text starts to fade, and ticks the next slide's once its text is in", () => {
    const ticked: string[] = []
    const disposed: string[] = []
    const widget = (name: string) => () => ({ onFrame: () => void ticked.push(name), dispose: () => void disposed.push(name) })
    const overlay = new Overlay(new FakeElement() as unknown as HTMLElement)
    overlay.show(slide('a'), 1, builds(widget('a'))) // the first slide: shown at once
    overlay.tick(1)
    expect(ticked).toEqual(['a'])
    overlay.show(slide('b'), 1, builds(widget('b')))
    overlay.tick(2) // a's text fades out: its plot stands still, as its video stops
    overlay.tick(3)
    expect(ticked).toEqual(['a'])
    fadeOver() // b's text is in
    expect(disposed).toEqual(['a'])
    overlay.tick(4)
    expect(ticked).toEqual(['a', 'b'])
  })

  it('leaves nothing of the slide before for the frame loop to say again once the next is entered (src/main.ts)', () => {
    // main.ts's frame ends with the overlay's tick; slide 3's plot throws in every frame
    const overlay = new Overlay(new FakeElement() as unknown as HTMLElement)
    let asked: ((now: number) => void) | null = null
    let clock = 1000
    const reported: unknown[] = []
    const loop = new FrameLoop({
      frame: (now) => overlay.tick(now / 1000),
      more: () => true,
      requestFrame: (callback) => {
        asked = callback
      },
      now: () => clock,
      report: (error) => reported.push(error),
    })
    const frames = (n: number) => {
      for (let k = 0; k < n; k++) {
        const callback = asked!
        asked = null
        clock += 16
        callback(clock)
      }
    }
    const throws = () => ({
      onFrame: () => {
        throw new TypeError(TOFIXED)
      },
    })
    overlay.show(slide('3'), 1, builds(throws))
    loop.start()
    frames(5)
    expect(reported).toHaveLength(1)
    // slide 4 is entered (main.ts's enterSlide forgets what was said), then shown;
    // its text fades in some ten frames later, while the loop goes on
    loop.forgetReported()
    overlay.show(slide('4'), 1, builds(() => ({ onFrame: () => undefined })))
    frames(10)
    fadeOver()
    frames(5)
    expect(reported).toHaveLength(1) // slide 3's error isn't said again, under slide 4's number
  })

  it("shows a slide whose widget fails, without it, and the others ticked and put away, naming the widget and its slide (a course's own)", () => {
    const said: unknown[] = []
    vi.stubGlobal('reportError', (error: unknown) => void said.push(error))
    const ticked: string[] = []
    const disposed: string[] = []
    const types = ['gauge', 'bare', 'none', 'meter', 'plot', 'ring', 'dial']
    const three = { ...slide('a'), widgets: types.map((type) => ({ type }) as unknown as WidgetSpec) }
    const host = new FakeElement()
    const overlay = new Overlay(host as unknown as HTMLElement)
    const throwing = (message: string) => () => {
      throw new RangeError(message)
    }
    overlay.show(three, 1, {
      createWidget: (spec) => {
        const el = new FakeElement() as unknown as HTMLElement
        // a course's types, which the engine's WidgetSpec doesn't list
        const type: string = spec.type
        if (type === 'gauge') throw new TypeError(TOFIXED)
        // a builder no type check looked at: its element itself, or nothing
        if (type === 'bare') return el as unknown as WidgetHandle
        if (type === 'none') return undefined as unknown as WidgetHandle
        if (type === 'meter') return { el, onFrame: throwing('meter: no such channel'), dispose: throwing('meter: gone already') }
        if (type === 'ring') return { el, onFrame: throwing('ring: no such channel') }
        return { el, onFrame: () => void ticked.push(spec.type), dispose: () => void disposed.push(spec.type) }
      },
    })
    // the slide is shown, with every widget but those whose builder threw or gave no widget
    const box = host.children[0].children.at(-1)!
    expect(box.className).toBe('slide-widgets')
    expect(box.children).toHaveLength(4)
    expect(said.map((error) => (error as Error).message)).toEqual([
      `the widget 'gauge' failed as it was built: TypeError: ${TOFIXED}`,
      "the widget 'bare' failed as it was built: TypeError: its builder gave no element: a builder gives { el }, or null",
      "the widget 'none' failed as it was built: TypeError: its builder gave nothing: a builder gives { el }, or null",
    ])
    expect((said[0] as Error).cause).toBeInstanceOf(TypeError)
    // each error says the slide its widget is on, for the editor panel's banner
    expect(said.every((error) => error instanceof WidgetError && error.slide === three)).toBe(true)

    // a frame ticks every widget, and the frame loop says each one's error once on the slide
    const reported: unknown[] = []
    let asked: ((now: number) => void) | null = null
    let clock = 1000
    const loop = new FrameLoop({
      frame: (now) => overlay.tick(now / 1000),
      more: () => true,
      requestFrame: (callback) => {
        asked = callback
      },
      now: () => clock,
      report: (error) => reported.push(error),
    })
    loop.start()
    for (let k = 0; k < 5; k++) {
      clock += 16
      asked!(clock)
    }
    expect(reported.map((error) => (error as Error).message)).toEqual([
      "the widget 'meter' failed in a frame: RangeError: meter: no such channel",
      "the widget 'ring' failed in a frame: RangeError: ring: no such channel",
    ])
    expect(reported.every((error) => error instanceof WidgetError && error.slide === three)).toBe(true)
    expect(ticked).toEqual(Array.from({ length: 5 }, () => ['plot', 'dial']).flat())

    // the next slide: each is put away, and the next is shown; the error is the slide left's
    const next = slide('b')
    overlay.show(next, 1, builds(() => ({})))
    fadeOver()
    expect(disposed).toEqual(['plot', 'dial'])
    const putAway = said.at(-1) as WidgetError
    expect(putAway.message).toBe("the widget 'meter' failed as it was put away: RangeError: meter: gone already")
    expect(putAway.slide).toBe(three)
    expect(host.children.at(-1)!.children[0].innerHTML).toBe('<h1>b</h1>')
  })

  it("keeps the deck's first widget error, each way one fails, for the PDF export (scripts/export-pdf.mjs)", () => {
    vi.stubGlobal('reportError', () => undefined)
    const failing = (way: 'built' | 'frame' | 'away') => ({
      createWidget: () => {
        if (way === 'built') throw new Error('built')
        return {
          el: new FakeElement() as unknown as HTMLElement,
          onFrame: () => {
            if (way === 'frame') throw new Error('frame')
          },
          dispose: () => {
            if (way === 'away') throw new Error('away')
          },
        }
      },
    })
    const kept = (overlay: Overlay) => overlay.failure && { message: overlay.failure.message, slide: overlay.failure.slide.id }
    const tick = (overlay: Overlay) => {
      try {
        overlay.tick(0)
      } catch {
        // the frame loop's to say (above)
      }
    }

    // in a frame; then a later one, as it is built, isn't kept
    const one = new Overlay(new FakeElement() as unknown as HTMLElement)
    overlay(one, slide('a'), failing('frame'))
    expect(one.failure).toBeNull()
    tick(one)
    tick(one)
    expect(kept(one)).toEqual({ message: "the widget 'plot' failed in a frame: Error: frame", slide: 'a' })
    overlay(one, slide('b'), failing('built'))
    expect(kept(one)).toEqual({ message: "the widget 'plot' failed in a frame: Error: frame", slide: 'a' })

    // as it is built
    const two = new Overlay(new FakeElement() as unknown as HTMLElement)
    overlay(two, slide('a'), failing('built'))
    expect(kept(two)).toEqual({ message: "the widget 'plot' failed as it was built: Error: built", slide: 'a' })

    // as it is put away: the slide left's, as the next is shown
    const three = new Overlay(new FakeElement() as unknown as HTMLElement)
    overlay(three, slide('a'), failing('away'))
    tick(three)
    expect(three.failure).toBeNull()
    overlay(three, slide('b'), builds(() => ({})))
    expect(kept(three)).toEqual({ message: "the widget 'plot' failed as it was put away: Error: away", slide: 'a' })
  })
})

/** shows `slide` on the overlay, its fade over */
function overlay(on: Overlay, shown: CompiledSlide, ctx: Parameters<Overlay['show']>[2]): void {
  on.show(shown, 1, ctx)
  fadeOver()
}
