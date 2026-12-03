import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Overlay } from '../../overlay/overlay'
import type { SceneLayer } from '../../scene/scene-layer'
import { Features } from '../../engine/features'
import { PidChannel, type MotionSystem } from '../../engine/motion-system'
import { PID } from '../../engine/pid'
import { SceneManager } from '../../engine/scene-manager'
import type { SceneModule } from '../../engine/scene-types'
import { SlideEngine } from '../../engine/slide-engine'
import type { CompiledSlide } from '../../engine/slide-types'
import { createIdle } from '../../features/idle'
import { createTrajectory } from './feature'

/**
 * §4.3, navigation is reversible: a slide looks the same however it was
 * reached. Every slide of a small lecture, entered after walking to it from
 * every other slide (directly, through a slide without a scene, through a
 * trajectory), with and without a joint and its gains moved by hand on each
 * slide on the way (a slider, the debug panel, the editor's jog), sets the same
 * setpoints and gains as when the lecture opens on it. The lecture runs the
 * slide engine, the scene manager and the features as the page does
 * (src/main.ts), with idle and the trajectory: the movers that leave joints
 * elsewhere than a slide put them.
 */

// colours come from CSS tokens, which a test has none of (the scene manager sets the background)
vi.mock('../../theme', () => ({ themeColor: () => '#808080' }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const channel = (x0: number) => new PidChannel({ x0, pid: new PID({ kp: 12, ki: 0, kd: 7, outMin: -60, outMax: 60 }) })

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
 * A robot built with its joints at `built`, whose defaults set `defaults`
 * alone and no gains, like agilus-duo (src/robotics/scenes/agilus-duo.ts);
 * putting it away saves its channels, which coming back restores.
 */
function robot(id: string, built: Record<string, number>, defaults: Record<string, number>): SceneModule {
  return {
    id,
    build: () => {
      const channels = Object.fromEntries(Object.entries(built).map(([name, x0]) => [name, channel(x0)]))
      return {
        root: new THREE.Group(),
        anchors: {},
        channels,
        defaults: { joints: { ...defaults }, camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } },
        defaultGains: {},
        serialize: () => Object.fromEntries(Object.entries(channels).map(([name, ch]) => [name, { x: ch.x, v: ch.v, setpoint: ch.setpoint }])),
        restore: (state) => {
          for (const [name, s] of Object.entries(state as Record<string, { x: number; v: number; setpoint: number }>)) {
            Object.assign(channels[name], s)
          }
          for (const ch of Object.values(channels)) ch.pid.reset()
        },
        dispose: () => undefined,
      }
    },
  }
}

const trajectory = (over: Record<string, unknown> = {}) => ({
  from: { j1: -1.5, j3: 0.4 },
  to: { j1: 1.5, j3: 0.9 },
  control: 'auto',
  space: 'joint',
  trace: [],
  profile: 'cubic',
  duration: 1.4,
  dwell: 0.7,
  ...over,
})
const deckSlide = (id: string, sceneId?: string, over: Record<string, unknown> = {}, joints: Record<string, number> = {}): CompiledSlide =>
  ({ id, title: id, scene: sceneId, layout: 'panel', effective: sceneId ? { joints } : {}, widgets: [], anchored: [], fragments: ['x'], ...over }) as unknown as CompiledSlide

const pose = { j1: 0.3, j2: -0.6, j3: 0.9, j4: 0 }
const slides = [
  deckSlide('title'),
  deckSlide('intro', 'robot', { idle: { j1: { amp: 0.5, freq: 0.07, phase: 0 }, j4: { amp: 0.7, freq: 0.09, phase: 3 } } }),
  deckSlide('pose', 'robot', {}, pose),
  deckSlide('tune', 'robot', { widgets: [{ type: 'slider', bind: 'j2', min: -2, max: 2, pid: { kp: 3 } }] }, pose),
  deckSlide('move', 'robot', { trajectory: trajectory() }, pose),
  deckSlide('wrist', 'robot', { trajectory: trajectory({ from: { j4: -1 }, to: { j4: 1 } }) }, pose),
  deckSlide('idle', 'robot', { idle: { j1: { amp: 0.2, freq: 0.1, phase: 1 } } }, pose),
  deckSlide('gap'),
  deckSlide('again', 'robot'),
  deckSlide('scrub', 'robot', { trajectory: trajectory({ control: 'slider' }) }),
  deckSlide('compare', 'duo', { trajectory: trajectory({ compare: 'quintic', control: 'time' }) }),
  deckSlide('alone', 'duo'),
  deckSlide('first', 'duo', { trajectory: trajectory() }),
  deckSlide('end'),
]

/** a lecture of the slides above, run by the slide engine, the scene manager and the features as the page runs them */
function lecture() {
  // the scene manager's fades and snapshot wait on window.setTimeout: here, for no time
  vi.stubGlobal('window', { location: { hash: '' }, setTimeout: (fn: () => void) => setTimeout(fn, 0) })
  vi.stubGlobal('document', { createElement: () => ({ style: {}, remove: () => undefined }) })
  let clock = 0
  let shown = () => {}
  const features = new Features({ wake: () => undefined, now: () => clock })
  features.add(createIdle())
  features.add(createTrajectory(new THREE.Group()).feature)
  const motion = { add: () => undefined, remove: () => undefined } as unknown as MotionSystem
  const modules = {
    // j1 and j4 no slide's defaults set; j2 and j3 the scene's defaults do
    robot: robot('robot', { j1: 0, j2: -1.25, j3: 0.9, j4: 0 }, { j2: -1.25, j3: 0.9 }),
    // a second robot's joints (ghost_), which the scene's defaults leave out, as agilus-duo's do
    duo: robot('duo', { j1: 0, j3: 0.9, ghost_j1: 0, ghost_j3: 0.9 }, {}),
  }
  const scenes = new SceneManager(fakeLayer(), motion, modules, { appendChild: () => undefined } as unknown as HTMLElement)
  const engine = new SlideEngine({
    slides,
    scenes,
    overlay: { show: () => shown(), setVisibleChunks: () => undefined } as unknown as Overlay,
    overlayCtx: { createWidget: () => null },
    enterSlide: (s, binding, boundary) => features.enter(s, binding, boundary),
  })
  const channels = () => Object.entries((scenes.active?.channels ?? {}) as Record<string, PidChannel>)
  return {
    /** goes to the slide with this id, and waits until it is entered and shown */
    go: async (id: string) => {
      const i = slides.findIndex((s) => s.id === id)
      if (i === engine.currentIndex) return
      const entered = new Promise<void>((resolve) => (shown = resolve))
      engine.goTo(i, i < engine.currentIndex ? 'backward' : 'forward')
      await entered
    },
    /** the frame `ms` after the last: the features, then the joints */
    frame: (ms: number) => {
      clock += ms
      features.frame(clock, ms / 1000)
      for (const [, ch] of channels()) ch.step(ms / 1000)
    },
    /** every joint and its gains moved by hand: a slider, the debug panel, the editor's jog */
    poke: () => {
      for (const [, ch] of channels()) {
        ch.setpoint += 0.123
        ch.pid.kp += 1
      }
    },
    /** the scene shown's setpoints and gains */
    state: () =>
      Object.fromEntries(channels().map(([name, ch]) => [name, [ch.setpoint, ch.pid.kp, ch.pid.ki, ch.pid.kd].map((v) => +v.toFixed(9))])),
  }
}

/** the setpoints and gains of slide `to` as it is entered, after walking `path` (each slide shown 2 s, poked or not) */
async function arrive(path: string[], to: string, poke: boolean) {
  const deck = lecture()
  for (const id of path) {
    await deck.go(id)
    deck.frame(16)
    if (poke) deck.poke()
    for (let k = 0; k < 20; k++) deck.frame(100)
  }
  await deck.go(to)
  deck.frame(0)
  return deck.state()
}

describe('every slide looks the same however it was reached (§4.3)', () => {
  it("sets the setpoints and gains its deep link does, from every other slide, poked or not, past idle and trajectories, across scenes", async () => {
    const ids = slides.map((s) => s.id)
    const differ: string[] = []
    for (const to of ids) {
      const direct = await arrive([], to, false)
      for (const from of ids.filter((id) => id !== to)) {
        const paths = [[from], [from, 'gap'], ['pose', 'move', from]].map((path) => path.filter((id, i, all) => id !== to && all.indexOf(id) === i))
        for (const path of paths) {
          for (const poke of [false, true]) {
            const got = await arrive(path, to, poke)
            if (JSON.stringify(got) !== JSON.stringify(direct)) {
              differ.push(`${path.join(' > ')}${poke ? ' (poked)' : ''} > ${to}: ${JSON.stringify(got)}, its deep link ${JSON.stringify(direct)}`)
            }
          }
        }
      }
    }
    expect(differ).toEqual([])
  }, 60_000)
})
