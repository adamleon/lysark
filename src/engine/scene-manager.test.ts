import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SceneLayer } from '../scene/scene-layer'
import { PidChannel, type MotionSystem } from './motion-system'
import { PID } from './pid'
import type { ModelLoader, SceneObject } from './object-types'
import { SceneManager } from './scene-manager'
import type { SceneModule } from './scene-types'

// colours come from CSS tokens, which a test has none of
vi.mock('../theme', () => ({ themeColor: () => '#808080' }))

/** a scene layer without a renderer: the scene manager only styles its canvas and asks for frames */
function fakeLayer(): SceneLayer {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color()
  const domElement = { style: {}, toDataURL: () => 'data:,' }
  const show = (root: THREE.Object3D) => scene.add(root)
  const hide = (root: THREE.Object3D) => scene.remove(root)
  return { scene, show, hide, render: () => undefined, renderer: { domElement } } as unknown as SceneLayer
}

const motion = { add: () => undefined, remove: () => undefined } as unknown as MotionSystem
const arm: SceneModule = {
  id: 'arm',
  build: () => ({
    root: new THREE.Group(),
    anchors: {},
    channels: {},
    defaults: { camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } },
    defaultGains: {},
    serialize: () => null,
    restore: () => undefined,
    dispose: () => undefined,
  }),
}
const bracket: SceneObject = {
  name: 'bracket',
  shape: 'model',
  size: [],
  at: [0, 0, 0],
  rotate: [0, 0, 0],
  model: { src: 'models/bracket.stl', unit: 'm', up: 'y' },
}
const manager = (models?: ModelLoader) => new SceneManager(fakeLayer(), motion, { arm }, {} as HTMLElement, { arm: [bracket] }, models)

describe('SceneManager', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it("builds a scene's models before its objects, and puts each on its object", async () => {
    vi.stubGlobal('window', globalThis)
    const part = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1)))
    const load = vi.fn(async () => new Map([['bracket', part]]))
    const { binding } = await manager({ load }).transitionTo('arm')
    expect(load).toHaveBeenCalledWith([bracket])
    expect(part.parent?.parent).toBe(binding!.anchors.bracket)
    expect(binding!.anchors.bracket.userData.middle).toBeCloseTo(1)
  })

  it("gives every channel a default once it is built: its built setpoint and gains, under the scene's own", async () => {
    vi.stubGlobal('window', globalThis)
    const pid = (kp: number) => new PID({ kp, ki: 0.5, kd: 2 })
    const channels = { a: new PidChannel({ x0: 0.3, pid: pid(10) }), b: new PidChannel({ x0: -1, pid: pid(20) }) }
    channels.b.setpoint = 0.7 // a scene may build a channel aiming elsewhere than it stands
    const robot: SceneModule = {
      id: 'robot',
      build: () => ({
        root: new THREE.Group(),
        anchors: {},
        channels,
        defaults: { joints: { a: 1.5 }, camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } },
        defaultGains: { a: { kp: 4, ki: 0, kd: 1 } },
        serialize: () => null,
        restore: () => undefined,
        dispose: () => undefined,
      }),
    }
    const { binding } = await new SceneManager(fakeLayer(), motion, { robot }, {} as HTMLElement).transitionTo('robot')
    expect(binding!.defaults.joints).toEqual({ a: 1.5, b: 0.7 })
    expect(binding!.defaults.camera).toEqual({ lookAt: [0, 0, 0], offset: [1, 1, 1] })
    expect(binding!.defaultGains).toEqual({ a: { kp: 4, ki: 0, kd: 1 }, b: { kp: 20, ki: 0.5, kd: 2 } })
  })

  it('still shows the scene when the models loader rejects, its objects without their models', async () => {
    vi.stubGlobal('window', globalThis)
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { binding } = await manager({ load: () => Promise.reject(new Error('out of memory')) }).transitionTo('arm')
    expect(binding!.anchors.bracket.children).toHaveLength(0)
    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0][0])).toMatch(/^scene 'arm': its models couldn't be built/)
  })
})
