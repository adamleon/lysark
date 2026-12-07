import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Overlay } from '../overlay/overlay'
import { PidChannel } from './motion-system'
import { PID } from './pid'
import type { SceneLayer } from '../scene/scene-layer'
import type { MotionSystem } from './motion-system'
import { SceneManager } from './scene-manager'
import type { SceneInstance, SceneModule } from './scene-types'
import { SlideEngine, SlideSceneError } from './slide-engine'
import type { CompiledSlide, WidgetSpec } from './slide-types'

// colours come from CSS tokens, which a test has none of (a scene's background, as it comes in)
vi.mock('../theme', () => ({ themeColor: () => '#808080' }))

/** Node's process, which src/ has no types of: the tests here run in Node */
const node = (globalThis as unknown as { process: { on(event: string, listener: (reason: unknown) => void): void; off(event: string, listener: (reason: unknown) => void): void } }).process

const GAINS = { kp: 12, ki: 0, kd: 2.5 }

function channel(): PidChannel {
  return new PidChannel({ x0: 0, pid: new PID({ ...GAINS, outMin: -50, outMax: 50 }) })
}

/** an arm with two joints, joint1 set by the scene's defaults */
function arm(): SceneInstance {
  return {
    root: null as never,
    anchors: {},
    channels: { joint1: channel(), joint2: channel() },
    defaults: { joints: { joint1: 0.1 } },
    defaultGains: { joint1: { ...GAINS }, joint2: { ...GAINS } },
    serialize: () => null,
    restore: () => undefined,
    dispose: () => undefined,
  }
}

function slide(joints: Record<string, number>, widgets: WidgetSpec[] = []): CompiledSlide {
  return { id: 'probe', title: 'probe', scene: 'arm', layout: 'panel', effective: { joints }, widgets, anchored: [], fragments: ['x'] }
}

/** enter a deck of the one slide on `scene`; resolves once the slide's targets are applied and it shows */
async function enter(s: CompiledSlide, scene: SceneInstance): Promise<void> {
  vi.stubGlobal('window', { location: { hash: '' } })
  let shown!: () => void
  const done = new Promise<void>((resolve) => (shown = resolve))
  const engine = new SlideEngine({
    slides: [s],
    scenes: { transitionTo: async () => ({ binding: scene, boundary: true }) } as unknown as SceneManager,
    overlay: { show: () => shown(), setVisibleChunks: () => undefined } as unknown as Overlay,
    overlayCtx: { createWidget: () => null },
  })
  engine.start(0)
  await done
}

const NAMES = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  // what the bug wrote onto JavaScript's own objects, so one failing test doesn't spoil the next
  delete (Object as unknown as Record<string, unknown>).setpoint
  delete (Object.prototype as unknown as Record<string, unknown>).setpoint
})

describe('SlideEngine: a slide\'s joints and its sliders\' gains', () => {
  it('puts the scene defaults, then the slide\'s joints, on the channels', async () => {
    const scene = arm()
    await enter(slide({ joint2: -0.3 }), scene)
    expect(scene.channels.joint1.setpoint).toBe(0.1)
    expect(scene.channels.joint2.setpoint).toBe(-0.3)
  })

  it('warns about a joint name every JavaScript object has, and writes nothing onto Object', async () => {
    for (const name of NAMES) {
      const scene = arm()
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      // as the slide's YAML gives it: an own key, also for __proto__
      const joints = JSON.parse(`{ "${name}": 0.5, "joint2": -0.3 }`) as Record<string, number>
      await enter(slide(joints), scene)
      expect(warn).toHaveBeenCalledWith(`slide 'probe': unknown joint channel '${name}'`)
      expect((Object as unknown as Record<string, unknown>).setpoint).toBeUndefined()
      expect(({} as Record<string, unknown>).setpoint).toBeUndefined()
      expect(scene.channels.joint2.setpoint).toBe(-0.3)
      vi.restoreAllMocks()
    }
  })

  it("sets a slider's gains on its joint, and ignores a slider bound to a name every JavaScript object has", async () => {
    for (const name of NAMES) {
      const scene = arm()
      const widgets: WidgetSpec[] = [
        { type: 'slider', bind: name, pid: { kp: 3 } },
        { type: 'slider', bind: 'joint2', pid: { kd: 0.5 } },
      ]
      await enter(slide({}, widgets), scene)
      expect(scene.channels.joint1.pid.kp).toBe(GAINS.kp)
      expect(scene.channels.joint2.pid.kd).toBe(0.5)
    }
  })
})

describe('SlideEngine: entering a slide (the features, src/engine/features.ts)', () => {
  it('enters once the joints are set and before the slide is shown, with the boundary', async () => {
    vi.stubGlobal('window', { location: { hash: '' } })
    const scene = arm()
    const log: string[] = []
    let shown!: () => void
    const done = new Promise<void>((resolve) => (shown = resolve))
    const engine = new SlideEngine({
      slides: [slide({ joint2: -0.3 })],
      scenes: { transitionTo: async () => ({ binding: scene, boundary: true }) } as unknown as SceneManager,
      overlay: {
        show: () => {
          log.push('show')
          shown()
        },
        setVisibleChunks: () => undefined,
      } as unknown as Overlay,
      overlayCtx: { createWidget: () => null },
        enterSlide: (s, binding, boundary) => log.push(`enter ${s.id} ${binding === scene} ${boundary} ${scene.channels.joint2.setpoint}`),
    })
    engine.start(0)
    await done
    expect(log).toEqual(['enter probe true true -0.3', 'show'])
  })

  it('enters only the slide a faster navigation ends on, and not again on reshow or a reveal step', async () => {
    vi.stubGlobal('window', { location: { hash: '' } })
    const scene = arm()
    const pending: Array<() => void> = []
    const entered: string[] = []
    const shown: string[] = []
    const one = { ...slide({}), id: 'one', fragments: ['a', 'b'] }
    const two = { ...slide({}), id: 'two', fragments: ['a', 'b'] }
    const engine = new SlideEngine({
      slides: [one, two],
      scenes: {
        transitionTo: () => new Promise((resolve) => pending.push(() => resolve({ binding: scene, boundary: false }))),
      } as unknown as SceneManager,
      overlay: { show: (s: CompiledSlide) => shown.push(s.id), setVisibleChunks: () => undefined } as unknown as Overlay,
      overlayCtx: { createWidget: () => null },
        enterSlide: (s) => entered.push(s.id),
    })
    engine.goTo(0)
    engine.goTo(1) // before the first slide's scene is in place
    for (const resolve of pending) resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(entered).toEqual(['two'])
    engine.next() // a reveal step
    engine.reshow()
    expect(entered).toEqual(['two'])
    expect(shown).toEqual(['two', 'two'])
  })

  it('says it is entering from goTo until the slide asked for last is entered', async () => {
    vi.stubGlobal('window', { location: { hash: '' } })
    const scene = arm()
    const pending: Array<() => void> = []
    const entering: Array<[string, boolean]> = []
    const one = { ...slide({}), id: 'one' }
    const two = { ...slide({}), id: 'two' }
    const engine = new SlideEngine({
      slides: [one, two],
      scenes: {
        transitionTo: () => new Promise((resolve) => pending.push(() => resolve({ binding: scene, boundary: false }))),
      } as unknown as SceneManager,
      overlay: { show: () => undefined, setVisibleChunks: () => undefined } as unknown as Overlay,
      overlayCtx: { createWidget: () => null },
      enterSlide: (s) => entering.push([s.id, engine.entering]),
    })
    expect(engine.entering).toBe(false)
    engine.goTo(0)
    expect(engine.entering).toBe(true) // the index is the new slide's already
    engine.goTo(1)
    pending[0]() // the first navigation's scene, superseded: still entering
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(engine.entering).toBe(true)
    pending[1]()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // its features start while it is still entering (the camera's flight is set there)
    expect(entering).toEqual([['two', true]])
    expect(engine.entering).toBe(false)
  })
})

describe("SlideEngine: a slide whose scene can't be put in place", () => {
  // each such navigation ends in a rejection no one waits for, which the page's
  // console (and the editor panel's banner) hear of
  let rejected: unknown[] = []
  const heard = (reason: unknown) => rejected.push(reason)
  beforeEach(() => {
    rejected = []
    node.on('unhandledRejection', heard)
  })
  afterEach(() => {
    node.off('unhandledRejection', heard)
  })

  /** a deck of an arm slide, a crane slide whose build fails when the test says, and a slide without a scene */
  function deck() {
    vi.stubGlobal('window', { location: { hash: '' }, setTimeout: globalThis.setTimeout.bind(globalThis) })
    vi.stubGlobal('document', { createElement: () => ({ className: '', style: {}, remove: () => undefined }) })
    const scene = new THREE.Scene()
    scene.background = new THREE.Color()
    const layer = {
      scene,
      show: (root: THREE.Object3D) => scene.add(root),
      hide: (root: THREE.Object3D) => scene.remove(root),
      render: () => undefined,
      renderer: { domElement: { style: {}, toDataURL: () => 'data:,' } },
    } as unknown as SceneLayer
    const motion = { add: () => undefined, remove: () => undefined } as unknown as MotionSystem
    const armModule: SceneModule = { id: 'arm', build: () => ({ ...arm(), root: new THREE.Group(), defaults: { camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } } }) }
    let fail!: (error: Error) => void
    const crane: SceneModule = { id: 'crane', build: () => new Promise((_, reject) => (fail = reject)) }
    const manager = new SceneManager(layer, motion, { arm: armModule, crane }, { appendChild: () => undefined } as unknown as HTMLElement)
    const log: string[] = []
    const failures: SlideSceneError[] = []
    let shown: (id: string) => void = () => undefined
    const slides: CompiledSlide[] = [
      { ...slide({}), id: 's0' },
      { ...slide({}), id: 's1', scene: 'crane' },
      { ...slide({}), id: 's2', scene: undefined },
    ]
    const engine = new SlideEngine({
      slides,
      scenes: manager,
      overlay: { show: (s: CompiledSlide) => (log.push(`show ${s.id}`), shown(s.id)), setVisibleChunks: () => undefined } as unknown as Overlay,
      overlayCtx: { createWidget: () => null },
      onSceneChange: (binding) => log.push(`scene ${binding === null ? 'none' : 'one'}`),
      enterSlide: (s, binding, boundary) => log.push(`enter ${s.id} ${binding === null ? 'none' : 'one'} ${boundary}`),
      onSlideChange: (index) => log.push(`slide ${index}`),
      onSceneFailed: (s, error) => (log.push(`failed ${s.id}`), failures.push(error)),
    })
    /** resolves once slide `id` is shown */
    const showing = (id: string) => new Promise<void>((resolve) => (shown = (at) => at === id && resolve()))
    return { engine, manager, log, failures, fail: (error: Error) => fail(error), showing }
  }
  /** past the microtask checkpoint, when a rejection no one waited for is told */
  const told = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('enters the slide without its scene, at a boundary, says why, and the navigation rejects with the slide', async () => {
    const { engine, manager, log, failures, fail, showing } = deck()
    let at = showing('s0')
    engine.start(0)
    await at
    log.length = 0
    at = showing('s1')
    engine.goTo(1)
    await told()
    fail(new Error('no rope'))
    await at
    expect(log).toEqual(['scene none', 'enter s1 none true', 'show s1', 'slide 1', 'failed s1'])
    expect(failures).toHaveLength(1)
    expect(failures[0].slide).toBe(1)
    expect(failures[0].message).toBe("scene 'crane' couldn't be built: no rope")
    expect(engine.entering).toBe(false)
    expect(engine.failure).toBe(failures[0])
    expect(manager.active).toBeNull()
    await told()
    expect(rejected).toEqual([failures[0]])
    // the next slide has none of it
    at = showing('s2')
    engine.goTo(2)
    await at
    expect(engine.failure).toBeNull()
  })

  it('leaves a failure a faster key overtook to its own slide: the slide the deck went on to is entered, at a boundary', async () => {
    const { engine, log, failures, fail, showing } = deck()
    let at = showing('s0')
    engine.start(0)
    await at
    log.length = 0
    at = showing('s2')
    engine.goTo(1)
    await told()
    // a faster key, on to the slide without a scene, while the crane's build waits
    engine.goTo(2)
    fail(new Error('no rope'))
    await at
    // slide 2 is entered as the deck's: across the boundary the crane's failure left
    expect(log).toEqual(['scene none', 'enter s2 none true', 'show s2', 'slide 2'])
    expect(failures).toEqual([])
    expect(engine.failure).toBeNull()
    expect(engine.currentIndex).toBe(2)
    await told()
    // the failure is still told, as slide 1's
    expect(rejected).toHaveLength(1)
    expect(rejected[0]).toBeInstanceOf(SlideSceneError)
    expect((rejected[0] as SlideSceneError).slide).toBe(1)
    expect((rejected[0] as SlideSceneError).message).toBe("scene 'crane' couldn't be built: no rope")
  })
})

describe("SlideEngine: the reveal step, for a course's script (src/features/scripts.ts)", () => {
  /** a deck of slides with these numbers of reveal steps, on one scene; what the overlay and onReveal heard, in order */
  function deck(...pieces: number[]) {
    vi.stubGlobal('window', { location: { hash: '' } })
    const scene = arm()
    const pending: Array<() => void> = []
    const heard: string[] = []
    const slides = pieces.map((n, i) => ({ ...slide({}), id: `s${i + 1}`, fragments: Array.from({ length: n }, () => 'x') }))
    const engine: SlideEngine = new SlideEngine({
      slides,
      scenes: {
        transitionTo: () => new Promise((resolve) => pending.push(() => resolve({ binding: scene, boundary: false }))),
      } as unknown as SceneManager,
      overlay: { show: (s: CompiledSlide, n: number) => heard.push(`show ${s.id} ${n}`), setVisibleChunks: (n: number) => heard.push(`chunks ${n}`) } as unknown as Overlay,
      overlayCtx: { createWidget: () => null },
      enterSlide: (s) => heard.push(`enter ${s.id} at ${engine.step}`),
      onReveal: (step) => heard.push(`reveal ${step}`),
    })
    const settle = async () => {
      while (pending.length > 0) pending.shift()!()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { engine, heard, settle }
  }

  it('says each new step after its text is shown, from 0, and the step a slide is entered at as engine.step', async () => {
    const { engine, heard, settle } = deck(3, 2)
    engine.start(0)
    await settle()
    engine.next()
    engine.next()
    engine.prev()
    expect(engine.step).toBe(1)
    engine.next()
    engine.next() // to the next slide, entered forward at 0
    await settle()
    engine.prev() // back to the first, entered at its last step
    await settle()
    expect(heard).toEqual([
      'enter s1 at 0',
      'show s1 1',
      'chunks 2',
      'reveal 1',
      'chunks 3',
      'reveal 2',
      'chunks 2',
      'reveal 1',
      'chunks 3',
      'reveal 2',
      'enter s2 at 0',
      'show s2 1',
      'enter s1 at 2',
      'show s1 3',
    ])
  })

  it('says nothing while a slide is entered: its entry carries the step, also one showAllFragments set meanwhile', async () => {
    const { engine, heard, settle } = deck(1, 3)
    engine.start(0)
    await settle()
    heard.length = 0
    engine.goTo(1)
    engine.next() // before it is shown: counted, not said
    expect(heard).toEqual([])
    await settle()
    expect(heard).toEqual(['enter s2 at 1', 'show s2 2'])
    heard.length = 0
    engine.goTo(0, 'forward')
    await settle()
    heard.length = 0
    // as the PDF export does: goTo, then showAllFragments, before the slide is entered
    engine.goTo(1)
    engine.showAllFragments()
    await settle()
    expect(heard).toEqual(['enter s2 at 2', 'show s2 3'])
  })

  it('showAllFragments says the last step only when it is a new one: none at the last step, nor on a slide without a pause', async () => {
    const { engine, heard, settle } = deck(3, 1)
    engine.start(0)
    await settle()
    heard.length = 0
    engine.showAllFragments()
    expect(heard).toEqual(['chunks 3', 'reveal 2'])
    heard.length = 0
    engine.showAllFragments() // the export asks every slide so; slide 1 isn't entered again (export-pdf.mjs)
    expect(heard).toEqual(['chunks 3'])
    engine.next() // to the slide without a pause
    await settle()
    heard.length = 0
    engine.showAllFragments()
    engine.next() // the last slide's last step: nowhere to go
    engine.prev() // back to the slide before, entered at its last step: not a reveal
    expect(heard).toEqual(['chunks 1'])
  })
})
