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

// The tests run without a DOM; the widgets need only these few parts of an element.
class FakeElement {
  className = ''
  textContent: string | null = ''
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
  vi.stubGlobal('document', {
    createElement: (tag: string) => new FakeElement(tag),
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
  return { feature, state, scene, solid, build }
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
