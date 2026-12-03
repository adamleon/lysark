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

  it('stops when the slide is left, and the next slide in the scene finds the setpoints the sweep started from', () => {
    const idle = createIdle()
    const channels = { a: channel(0.4), b: channel(-1) }
    const robot = scene(channels)
    idle.start!({ slide: slide({ a: { amp: 1, freq: 0.25, phase: 0 }, b: { amp: 1, freq: 0.5, phase: Math.PI / 2, center: 2 } }), scene: robot, boundary: false, now: 0 })
    idle.frame!(1000, 0)
    expect(channels.a.setpoint).toBeCloseTo(1.4)
    idle.stop!()
    expect(idle.moving!()).toBe(false)
    idle.start!({ slide: slide(), scene: robot, boundary: false, now: 1000 })
    // b's back where the slide put it, not at its center
    expect(channels.a.setpoint).toBe(0.4)
    expect(channels.b.setpoint).toBe(-1)
    idle.frame!(1500, 0)
    expect(channels.a.setpoint).toBe(0.4)
  })

  it("leaves a joint the next slide sets at that slide's target: the engine has set it before the features stop", () => {
    const idle = createIdle()
    // the scene's defaults set b, the idle slide sets b over them, the next slide sets a
    const channels = { a: channel(0.4), b: channel(0.5), c: channel(0) }
    const robot = scene(channels, { b: -1 })
    const sweep = { amp: 0.3, freq: 0.25, phase: 0 }
    idle.start!({ slide: slide({ a: sweep, b: sweep, c: sweep }, { b: 0.5 }), scene: robot, boundary: false, now: 0 })
    idle.frame!(1000, 0)
    // the slide engine enters the next slide: its joints first (the scene's b, its own a), then the features
    channels.a.setpoint = 1.5
    channels.b.setpoint = -1
    idle.stop!()
    idle.start!({ slide: slide(undefined, { a: 1.5 }), scene: robot, boundary: false, now: 1000 })
    expect(channels.a.setpoint).toBe(1.5)
    expect(channels.b.setpoint).toBe(-1)
    expect(channels.c.setpoint).toBe(0) // which nothing sets: where the sweep found it
  })

  it('puts back the setpoints of a scene put away when the scene comes back, and not on a slide of another scene or of none', () => {
    const idle = createIdle()
    const channels = { a: channel(0.4), b: channel(-1) }
    const robot = scene(channels)
    const other = { a: channel(2) }
    idle.start!({ slide: slide({ a: { amp: 1, freq: 0.25, phase: 0 }, b: { amp: 1, freq: 0.25, phase: 0 } }), scene: robot, boundary: false, now: 0 })
    idle.frame!(1000, 0)
    // the scene manager puts the scene away, saving its state, before the features stop;
    // a frame can come between (the next scene's models are read), and the sweep goes on
    const saved = { a: channels.a.setpoint, b: channels.b.setpoint }
    idle.frame!(1200, 0)
    idle.stop!()
    idle.start!({ slide: slide(), scene: scene(other), boundary: true, now: 1200 })
    expect(other.a.setpoint).toBe(2)
    idle.stop!()
    idle.start!({ slide: slide(), scene: null, boundary: true, now: 1300 })
    idle.stop!()
    // the scene comes back with its state saved, then the slide's joints: b
    channels.a.setpoint = saved.a
    channels.b.setpoint = 0.7
    idle.start!({ slide: slide(undefined, { b: 0.7 }), scene: robot, boundary: true, now: 1400 })
    expect(channels.a.setpoint).toBe(0.4)
    expect(channels.b.setpoint).toBe(0.7)
    // owed once: a slide after it that the sweep's slide didn't lead to leaves a alone
    channels.a.setpoint = 0.9
    idle.stop!()
    idle.start!({ slide: slide(), scene: robot, boundary: false, now: 1500 })
    expect(channels.a.setpoint).toBe(0.9)
  })

  it('shown again after its scene was put away, sweeps around its own pose, not where the last sweep ended', () => {
    const idle = createIdle()
    const channels = { a: channel(0.4) }
    const robot = scene(channels)
    const intro = slide({ a: { amp: 1, freq: 0.25, phase: 0 } })
    idle.start!({ slide: intro, scene: robot, boundary: false, now: 0 })
    idle.frame!(1000, 0)
    const saved = channels.a.setpoint
    idle.stop!()
    idle.start!({ slide: slide(), scene: null, boundary: true, now: 1000 })
    idle.stop!()
    channels.a.setpoint = saved // the scene's saved state, restored
    idle.start!({ slide: intro, scene: robot, boundary: true, now: 2000 })
    idle.frame!(2000, 0) // t = 0
    expect(channels.a.setpoint).toBe(0.4)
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
  // the demo's agilus-intro and agilus-joint: idle sweeps j1, which nothing sets, and j2, which the scene's defaults and the next slide set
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
