import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Overlay } from '../overlay/overlay'
import type { SceneLayer } from '../scene/scene-layer'
import { Features } from '../engine/features'
import { PidChannel, type MotionSystem } from '../engine/motion-system'
import { PID } from '../engine/pid'
import { SceneManager } from '../engine/scene-manager'
import type { SceneInstance, SceneModule } from '../engine/scene-types'
import { SlideEngine } from '../engine/slide-engine'
import type { CompiledSlide } from '../engine/slide-types'
import { createIdle } from './idle'

// colours come from CSS tokens, which a test has none of (the scene manager sets the background)
vi.mock('../theme', () => ({ themeColor: () => '#808080' }))

const channel = (setpoint: number) => {
  const ch = new PidChannel({ x0: 0, pid: new PID({ kp: 12, ki: 0, kd: 2.5, outMin: -50, outMax: 50 }) })
  ch.setpoint = setpoint
  return ch
}
/** a scene of these channels, its defaults setting `defaults` */
const scene = (channels: Record<string, PidChannel>, defaults: Record<string, number> = {}) =>
  ({ channels, defaults: { joints: defaults } }) as unknown as SceneInstance
/** a slide of idle, whose cumulative joints are `joints` */
const slide = (idle?: CompiledSlide['idle'], joints: Record<string, number> = {}) =>
  ({ id: 's', effective: { joints }, idle }) as unknown as CompiledSlide

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('idle', () => {
  it("sweeps each channel around the setpoint the slide's joints gave it, or its center", () => {
    const idle = createIdle()
    const channels = { a: channel(0.4), b: channel(-1) }
    idle.start!({ slide: slide({ a: { amp: 0.5, freq: 0.25, phase: 0 }, b: { amp: 1, freq: 0.5, phase: Math.PI / 2, center: 2 } }), scene: scene(channels), boundary: false, now: 1000 })
    expect(idle.moving!()).toBe(true)
    idle.frame!(1000, 0) // t = 0
    expect(channels.a.setpoint).toBeCloseTo(0.4)
    expect(channels.b.setpoint).toBeCloseTo(3) // center 2 + 1·sin(π/2)
    idle.frame!(2000, 0) // t = 1 s: a at a quarter turn, b at half a turn past its phase
    expect(channels.a.setpoint).toBeCloseTo(0.9)
    expect(channels.b.setpoint).toBeCloseTo(1)
  })

  it('stops when the slide is left, and leaves the setpoints to the next slide: its joints set every one', () => {
    const idle = createIdle()
    const channels = { a: channel(0.4), b: channel(-1) }
    const robot = scene(channels)
    idle.start!({ slide: slide({ a: { amp: 1, freq: 0.25, phase: 0 }, b: { amp: 1, freq: 0.5, phase: Math.PI / 2, center: 2 } }), scene: robot, boundary: false, now: 0 })
    idle.frame!(1000, 0)
    expect(channels.a.setpoint).toBeCloseTo(1.4)
    // the slide engine enters the next slide: its joints first, then the features
    channels.a.setpoint = 0.4
    channels.b.setpoint = -1
    idle.stop!()
    expect(idle.moving!()).toBe(false)
    idle.start!({ slide: slide(), scene: robot, boundary: false, now: 1000 })
    idle.frame!(1500, 0)
    expect(channels.a.setpoint).toBe(0.4)
    expect(channels.b.setpoint).toBe(-1)
  })

  it("in the PDF, holds each channel where its sweep is centred, at its center or the slide's pose, and isn't moving", () => {
    const idle = createIdle({ printing: true })
    const channels = { a: channel(0.4), b: channel(-1), c: channel(0.2) }
    const sweep = { a: { amp: 0.5, freq: 0.25, phase: 1 }, b: { amp: 1, freq: 0.5, phase: Math.PI / 2, center: 2 } }
    idle.start!({ slide: slide(sweep), scene: scene(channels), boundary: false, now: 1000 })
    expect(idle.moving!()).toBe(false)
    for (const now of [1000, 1700, 4000, 9000]) {
      idle.frame!(now, 0)
      expect(channels.a.setpoint).toBe(0.4)
      expect(channels.b.setpoint).toBe(2)
      expect(channels.c.setpoint).toBe(0.2) // which the slide doesn't sweep
    }
    idle.stop!()
    expect(idle.moving!()).toBe(false)
  })

  it('does nothing on a slide without idle or without a scene, and warns about a channel the scene hasn\'t', () => {
    const idle = createIdle()
    idle.start!({ slide: slide(), scene: scene({ a: channel(0) }), boundary: false, now: 0 })
    expect(idle.moving!()).toBe(false)
    idle.start!({ slide: slide({ a: { amp: 1, freq: 1, phase: 0 } }), scene: null, boundary: false, now: 0 })
    expect(idle.moving!()).toBe(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    idle.start!({ slide: slide({ nope: { amp: 1, freq: 1, phase: 0 } }), scene: scene({ a: channel(0) }), boundary: false, now: 0 })
    expect(warn).toHaveBeenCalledWith("idle: unknown channel 'nope'")
    idle.frame!(500, 0) // and leaves it out
  })
})

/** a scene layer without a renderer: the scene manager only styles its canvas and asks for frames */
function fakeLayer(): SceneLayer {
  const world = new THREE.Scene()
  world.background = new THREE.Color()
  const domElement = { style: {}, toDataURL: () => 'data:,' }
  return {
    scene: world,
    show: (root: THREE.Object3D) => world.add(root),
    hide: (root: THREE.Object3D) => world.remove(root),
    render: () => undefined,
    renderer: { domElement },
  } as unknown as SceneLayer
}

/**
 * A robot of three joints, each set to `at` when built, like the robot scenes
 * (src/robotics/scenes/agilus.ts): its defaults set j2 alone, and putting it
 * away saves its channels, which coming back restores.
 */
function robot(id: string, at = 0): SceneModule {
  return {
    id,
    build: () => {
      const channels: Record<string, PidChannel> = { j1: channel(at), j2: channel(at), j3: channel(at) }
      return {
        root: new THREE.Group(),
        anchors: {},
        channels,
        defaults: { joints: { j2: -1 }, camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } },
        defaultGains: {},
        serialize: () => Object.fromEntries(Object.entries(channels).map(([name, ch]) => [name, { x: ch.x, v: ch.v, setpoint: ch.setpoint }])),
        restore: (state) => {
          for (const [name, s] of Object.entries(state as Record<string, { x: number; v: number; setpoint: number }>)) {
            channels[name].x = s.x
            channels[name].v = s.v
            channels[name].setpoint = s.setpoint
          }
        },
        dispose: () => undefined,
      }
    },
  }
}

const deckSlide = (id: string, sceneId?: string, joints: Record<string, number> = {}, idle?: CompiledSlide['idle']): CompiledSlide =>
  ({ id, title: id, scene: sceneId, layout: 'panel', effective: sceneId ? { joints } : {}, widgets: [], anchored: [], fragments: ['x'], idle }) as CompiledSlide

/** a lecture of these slides, run by the slide engine, the scene manager and the features as the page runs them (src/main.ts) */
function lecture(slides: CompiledSlide[]) {
  // the scene manager's fades and snapshot wait on window.setTimeout: here, for no time
  vi.stubGlobal('window', { location: { hash: '' }, setTimeout: (fn: () => void) => setTimeout(fn, 0) })
  vi.stubGlobal('document', { createElement: () => ({ style: {}, remove: () => undefined }) })
  let clock = 0
  let shown = () => {}
  const features = new Features({ wake: () => undefined, now: () => clock })
  features.add(createIdle())
  const motion = { add: () => undefined, remove: () => undefined } as unknown as MotionSystem
  const scenes = new SceneManager(fakeLayer(), motion, { robot: robot('robot'), other: robot('other', 0.25) }, { appendChild: () => undefined } as unknown as HTMLElement)
  const engine = new SlideEngine({
    slides,
    scenes,
    overlay: { show: () => shown(), setVisibleChunks: () => undefined } as unknown as Overlay,
    overlayCtx: { createWidget: () => null },
    enterSlide: (s, binding, boundary) => features.enter(s, binding, boundary),
  })
  return {
    /** goes to the slide with this id, and waits until it is entered and shown */
    go: async (id: string) => {
      const entered = new Promise<void>((resolve) => (shown = resolve))
      engine.goTo(slides.findIndex((s) => s.id === id))
      await entered
    },
    /** the frame `ms` after the last */
    frame: (ms: number) => {
      clock += ms
      features.frame(clock, ms / 1000)
    },
    /** the setpoints of the scene shown */
    setpoints: () => Object.fromEntries(Object.entries(scenes.active!.channels).map(([name, ch]) => [name, ch.setpoint])),
  }
}

describe('idle in a lecture: the slide engine, the scene manager and the features', () => {
  // the demo's agilus-intro and agilus-joint: idle sweeps j1, which no slide sets (it goes where the scene
  // is built with it), and j2, which the scene's defaults and the next slide set
  const sweep = { j1: { amp: 0.5, freq: 0.07, phase: 0 }, j2: { amp: 0.22, freq: 0.06, phase: 1.6 } }
  const slides = [
    deckSlide('title'),
    deckSlide('intro', 'robot', {}, sweep),
    deckSlide('joint', 'robot', { j2: -0.6 }),
    deckSlide('cut', 'other'),
    deckSlide('outro'),
  ]
  /** j2 on the idle slide at t = 0: the scene's default, -1, plus the sweep at its phase */
  const j2AtStart = -1 + 0.22 * Math.sin(1.6)

  it("the next slide's pose doesn't depend on how long the idle slide showed, within the scene and across a boundary", async () => {
    const deck = lecture(slides)
    await deck.go('title')
    await deck.go('intro')
    deck.frame(4000)
    expect(deck.setpoints().j1).not.toBeCloseTo(0)
    await deck.go('joint')
    expect(deck.setpoints()).toEqual({ j1: 0, j2: -0.6, j3: 0 })
    deck.frame(1000)
    expect(deck.setpoints()).toEqual({ j1: 0, j2: -0.6, j3: 0 })

    // left for a slide without a scene: the robot is put away with the sweep's setpoints, and comes back without them
    await deck.go('intro')
    deck.frame(3000)
    await deck.go('outro')
    await deck.go('joint')
    expect(deck.setpoints()).toEqual({ j1: 0, j2: -0.6, j3: 0 })

    // left for another scene, and that scene's channels, of the same names, aren't touched
    await deck.go('intro')
    deck.frame(2500)
    await deck.go('cut')
    expect(deck.setpoints()).toEqual({ j1: 0.25, j2: -1, j3: 0.25 })
    await deck.go('joint')
    expect(deck.setpoints()).toEqual({ j1: 0, j2: -0.6, j3: 0 })
  })

  it('back on the idle slide, it sweeps around its own pose: from the next slide, from no scene, from another scene', async () => {
    const deck = lecture(slides)
    await deck.go('intro')
    for (const via of ['joint', 'outro', 'cut']) {
      deck.frame(3000)
      await deck.go(via)
      await deck.go('intro')
      deck.frame(0) // t = 0
      expect(deck.setpoints().j1).toBe(0)
      expect(deck.setpoints().j2).toBeCloseTo(j2AtStart, 12)
    }
  })
})
