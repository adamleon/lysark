import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PidChannel } from '../../engine/motion-system'
import { PID } from '../../engine/pid'
import type { SceneInstance } from '../../engine/scene-types'
import type { CompiledSlide, WidgetSpec } from '../../engine/slide-types'
import { WidgetBuilders } from '../../overlay/widgets'
import type { TrajectorySpec } from '../types'
import { createTrajectory } from './feature'
import { addTrajectoryWidgets } from './widgets'

vi.mock('../../theme', () => ({ themeColor: () => '#808080', themeFont: () => '11px sans-serif' }))
// a stand-in for uPlot with what the plots' markers use: x from 0 to 1 is 0 to 100 px
vi.mock('uplot', () => ({
  default: class {
    readonly over = document.createElement('div')
    valToPos(value: number): number {
      return 100 * value
    }
    destroy(): void {}
  },
}))

// The tests run without a DOM; the widgets need only these few parts of an element.
class FakeElement {
  className = ''
  textContent: string | null = ''
  // laid out: a plot is made on its first frame
  readonly clientWidth = 200
  readonly clientHeight = 0
  readonly style: Record<string, string> = {}
  readonly dataset: Record<string, string> = {}
  readonly children: FakeElement[] = []
  private readonly listeners: (() => void)[] = []
  private readonly classes = new Set<string>()
  readonly classList = {
    toggle: (name: string, on: boolean) => void (on ? this.classes.add(name) : this.classes.delete(name)),
    contains: (name: string) => this.classes.has(name),
  }

  constructor(readonly tagName: string) {}

  appendChild(child: FakeElement): FakeElement {
    this.children.push(child)
    return child
  }

  append(...children: FakeElement[]): void {
    this.children.push(...children)
  }

  addEventListener(_type: 'click' | 'input', listener: () => void): void {
    this.listeners.push(listener)
  }

  click(): void {
    for (const listener of this.listeners) listener()
  }

  /** the elements below this one with this tag, or this class, in order */
  find(what: string): FakeElement[] {
    return this.children.flatMap((child) => [
      ...(child.tagName === what || child.className.split(' ').includes(what) ? [child] : []),
      ...child.find(what),
    ])
  }

  querySelectorAll(tag: string): FakeElement[] {
    return this.find(tag)
  }
}

afterEach(() => vi.unstubAllGlobals())

const spec = (): TrajectorySpec => ({
  from: { joint_1: -1 },
  to: { joint_1: 1 },
  control: 'time',
  space: 'joint',
  trace: [],
  profile: 'cubic',
  compare: 'quintic',
  duration: 1,
  dwell: 0.5,
})
const slide = (trajectory?: TrajectorySpec) => ({ id: 's', scene: 'agilus-duo', trajectory }) as unknown as CompiledSlide

/** the robotics widgets over a two-robot scene, which notes the robot it is asked to show solid */
function setup() {
  const made: FakeElement[] = []
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      const el = new FakeElement(tag)
      made.push(el)
      return el
    },
    createTextNode: (text: string) => Object.assign(new FakeElement('#text'), { textContent: text }),
  })
  const channel = () => new PidChannel({ x0: -1, pid: new PID({ kp: 12, ki: 0, kd: 7, outMin: -60, outMax: 60 }) })
  const solid: number[] = []
  const scene = {
    channels: { joint_1: channel(), ghost_joint_1: channel() },
    setSolid: (index: number) => solid.push(index),
  } as unknown as SceneInstance
  const { feature, state } = createTrajectory(new THREE.Group())
  const widgets = new WidgetBuilders({ scene: () => scene, wake: () => undefined })
  addTrajectoryWidgets(widgets, state)
  const build = (widget: WidgetSpec) => widgets.build(widget)!.el as unknown as FakeElement
  /** builds these plots and runs a frame of each: where its marker is, in px, by plot */
  const markers = (...plots: WidgetSpec[]) => {
    const first = made.length
    const handles = plots.map((plot) => widgets.build(plot)!)
    for (const handle of handles) handle.onFrame!(0)
    return made
      .slice(first)
      .filter((el) => el.className === 'curve-marker')
      .map((el) => parseFloat(el.style.left))
  }
  return { feature, state, scene, solid, build, markers }
}

describe("the trajectory's widgets", () => {
  it("start the comparison toggle at the first robot on every slide, a slide without a trajectory too", () => {
    const { feature, scene, solid, build } = setup()
    const toggle = { type: 'toggle', labels: ['cubic', 'quintic'] } as WidgetSpec
    feature.start!({ slide: slide(spec()), scene, boundary: false, now: 0 })
    expect(solid).toEqual([0]) // the slide is entered
    build(toggle).find('button')[0].click() // made, then the quintic solid
    expect(solid).toEqual([0, 0, 1])
    feature.stop!()
    feature.start!({ slide: slide(), scene, boundary: false, now: 0 })
    expect(solid).toEqual([0, 0, 1, 0]) // the scene shows the first robot solid again, toggle or not
    const button = build(toggle).find('button')[0]
    expect(button.textContent).toBe('Highlighted: cubic')
    expect(solid).toEqual([0, 0, 1, 0, 0])
    feature.start!({ slide: slide(), scene: null, boundary: false, now: 0 }) // and nothing to show it in
  })

  it("put the curve's and the comparison's markers at the time, and the joints graph's at s", () => {
    const curve = (profile: string) => ({ type: 'curve', profile, show: ['s', 'a'] }) as WidgetSpec
    const compare = { type: 'compare', profiles: ['cubic', 'quintic'], labels: ['cubic', 'quintic'], quantities: ['a'] } as WidgetSpec
    const joints = { type: 'jointgraph' } as WidgetSpec

    // `time`, on a comparison: the transport scrubbed to a quarter of the leg
    const timed = setup()
    timed.feature.start!({ slide: slide(spec()), scene: timed.scene, boundary: false, now: 0 })
    timed.feature.frame!(0, 0) // armed at once: the robots are at q₀
    timed.state.running = false
    timed.state.time = 0.25
    timed.feature.frame!(100, 0)
    // the cubic's curve, the quintic's (the ghost's profile) and the comparison: all at the time;
    // the joints graph, over s: at the cubic's s of it, 0.156
    expect(timed.markers(curve('cubic'), curve('quintic'), compare, joints)).toEqual([25, 25, 25, 15.625])

    // `auto`: 1.25 s in, after the 0.5 s dwell at q₀, three quarters of the way out;
    // the joints graph at the cubic's s of that, 0.844
    const auto = setup()
    auto.feature.start!({ slide: slide({ ...spec(), control: 'auto' }), scene: auto.scene, boundary: false, now: 0 })
    auto.feature.frame!(0, 0)
    auto.feature.frame!(1250, 0)
    expect(auto.markers(curve('cubic'), compare, joints)).toEqual([75, 75, 84.375])
  })

  it("title the comparison with the slide's label, or with the quantity shown", () => {
    const { build } = setup()
    const compare = { type: 'compare', profiles: ['cubic', 'quintic'], labels: ['cubic', 'quintic'], quantities: ['s', 'v'] } as WidgetSpec
    const plain = build(compare)
    plain.find('button')[1].click() // the velocity's tab
    expect(plain.find('compare-title')[0].textContent).toBe('velocity vs. time')
    const titled = build({ ...compare, label: 'Two profiles' } as WidgetSpec)
    expect(titled.find('compare-title')[0].textContent).toBe('Two profiles')
    titled.find('button')[1].click()
    expect(titled.find('compare-title')[0].textContent).toBe('Two profiles')
    expect(titled.find('button')[1].classList.contains('active')).toBe(true) // the tab says which
  })
})
