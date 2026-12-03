import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SceneLayer } from '../scene/scene-layer'
import { PidChannel, type MotionSystem } from './motion-system'
import { PID } from './pid'
import type { ModelLoader, SceneObject } from './object-types'
import { BUILD_TIMEOUT_MS, SceneManager } from './scene-manager'
import { watchShadowDepths } from '../scene/shadow-depths'
import { watchTransmissionTargets } from '../scene/transmission-targets'
import type { SceneInstance, SceneModule } from './scene-types'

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

/** a scene with one channel, its parts on the GPU once drawn, and its own serialize */
function scene(id: string, serialize: () => unknown = () => null): { module: SceneModule; built: () => number } {
  let builds = 0
  const module: SceneModule = {
    id,
    build: () => {
      builds++
      return {
        root: new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())),
        anchors: {},
        channels: { a: new PidChannel({ x0: 0, pid: new PID({ kp: 1, ki: 0, kd: 0 }) }) },
        defaults: { camera: { lookAt: [0, 0, 0], offset: [1, 1, 1] } },
        defaultGains: {},
        serialize,
        restore: () => undefined,
        dispose: () => undefined,
      }
    },
  }
  return { module, built: () => builds }
}

/**
 * a page as much as a change of scene uses one: the picture of the old scene
 * goes into the container, and the canvas's style is the scene layer's
 */
function page() {
  const container = { children: [] as { className: string; remove(): void; style: Record<string, string> }[] }
  ;(container as unknown as HTMLElement).appendChild = ((img: (typeof container.children)[number]) => {
    container.children.push(img)
    img.remove = () => container.children.splice(container.children.indexOf(img), 1)
    return img
  }) as never
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('document', { createElement: () => ({ className: '', style: {}, offsetWidth: 0 }) })
  const layer = fakeLayer()
  const channels = new Set<string>()
  const motion = { add: (name: string) => channels.add(name), remove: (name: string) => channels.delete(name) } as unknown as MotionSystem
  return { container, layer, channels, motion, canvas: layer.renderer.domElement as unknown as { style: Record<string, string> } }
}

describe("SceneManager: a scene that can't be put in place", () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("takes the old scene's picture and the canvas away, sweeps the old scene, names the scene, and crosses a boundary next", async () => {
    const { container, layer, channels, motion, canvas } = page()
    const arm = scene('arm')
    const cause = new TypeError('rope is undefined')
    let builds = 0
    const crane: SceneModule = {
      id: 'crane',
      build: async () => {
        builds++
        throw cause
      },
    }
    const manager = new SceneManager(layer, motion, { arm: arm.module, crane }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('arm')
    expect(channels).toEqual(new Set(['arm.a']))
    const failed = await manager.transitionTo('crane').catch((error: Error) => error)
    expect(failed).toBeInstanceOf(Error)
    expect((failed as Error).message).toBe("scene 'crane' couldn't be built: TypeError: rope is undefined")
    expect((failed as Error).cause).toBe(cause)
    // nothing of the arm left: not in the view, not on the motion, and no picture of it
    expect(layer.scene.children).not.toContain(binding!.root)
    expect(channels).toEqual(new Set())
    expect(container.children).toEqual([])
    expect(canvas.style.opacity).toBe('0')
    expect(canvas.style.visibility).toBe('hidden')
    expect(manager.active).toBeNull()
    expect(manager.busy).toBe(false)
    // a slide without a scene next crosses a boundary, though no scene is shown
    expect(await manager.transitionTo(undefined)).toEqual({ binding: null, boundary: true })
    // and the scene that failed fails at once from then on, not built again
    const again = await manager.transitionTo('crane').catch((error: Error) => error)
    expect((again as Error).message).toBe("scene 'crane' couldn't be built: TypeError: rope is undefined")
    expect(builds).toBe(1)
    expect(canvas.style.visibility).toBe('hidden')
    // another scene still comes in, over no picture
    const back = await manager.transitionTo('arm')
    expect(back.boundary).toBe(true)
    expect(manager.active).toBe(binding)
    expect(canvas.style.visibility).toBe('visible')
    expect(container.children).toEqual([])
  })

  it('goes on without a scene whose build waits longer than BUILD_TIMEOUT_MS, and puts it away when it comes', async () => {
    const { layer, channels, motion, canvas, container } = page()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    // its serialize() stops what its build started (a loop, say), as when the deck leaves a scene
    const putAway = vi.fn(() => null)
    const late = scene('late', putAway)
    let finish!: () => void
    const slow: SceneModule = { id: 'slow', build: () => new Promise((resolve) => (finish = () => resolve(late.module.build() as never))) }
    const manager = new SceneManager(layer, motion, { slow }, container as unknown as HTMLElement)
    const failed = manager.transitionTo('slow').catch((error: Error) => error)
    await vi.advanceTimersByTimeAsync(BUILD_TIMEOUT_MS - 1)
    expect(manager.busy).toBe(true)
    await vi.advanceTimersByTimeAsync(1)
    expect(((await failed) as Error).message).toBe(`scene 'slow' couldn't be built: it didn't finish within ${BUILD_TIMEOUT_MS / 1000} s`)
    expect(manager.busy).toBe(false)
    expect(canvas.style.visibility).toBe('hidden')
    // the build that comes after all is never shown, but put away
    expect(putAway).not.toHaveBeenCalled()
    finish()
    await vi.advanceTimersByTimeAsync(1000)
    expect(layer.scene.children).toEqual([])
    expect(channels).toEqual(new Set())
    expect(manager.active).toBeNull()
    expect(putAway).toHaveBeenCalledOnce()
  })

  it('keeps a scene whose build waits but comes in time, and never puts it away', async () => {
    const { layer, channels, motion, container } = page()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const putAway = vi.fn(() => null)
    const fan = scene('fan', putAway)
    let finish!: () => void
    const waits: SceneModule = { id: 'waits', build: () => new Promise((resolve) => (finish = () => resolve(fan.module.build() as never))) }
    const manager = new SceneManager(layer, motion, { waits }, container as unknown as HTMLElement)
    const shown = manager.transitionTo('waits')
    await vi.advanceTimersByTimeAsync(BUILD_TIMEOUT_MS - 1)
    finish()
    const { binding } = await shown
    expect(binding).not.toBeNull()
    expect(channels).toEqual(new Set(['waits.a']))
    await vi.advanceTimersByTimeAsync(BUILD_TIMEOUT_MS * 2)
    expect(putAway).not.toHaveBeenCalled()
  })

  it("puts away a scene whose defaults can't be filled in, a frozen one", async () => {
    const { layer, motion, container } = page()
    const putAway = vi.fn(() => null)
    const frozen = scene('frozen', putAway)
    const built = frozen.module.build
    frozen.module.build = () => Object.freeze(built() as SceneInstance)
    const manager = new SceneManager(layer, motion, { frozen: frozen.module }, container as unknown as HTMLElement)
    const failed = await manager.transitionTo('frozen').catch((error: Error) => error)
    expect((failed as Error).message).toMatch(/^scene 'frozen' couldn't be built: /)
    expect(putAway).toHaveBeenCalledOnce()
  })

  it('puts away a scene whose restore() throws, so what it started before it threw stops', async () => {
    const { layer, motion, container } = page()
    // a fan whose restore() starts its loop and then reads state it never kept
    let running = 0
    const fan = scene('fan', () => {
      running--
      return undefined
    })
    const built = fan.module.build
    fan.module.build = () => {
      const instance = built() as SceneInstance
      running++
      instance.restore = (state) => {
        running++
        void (state as { angle: number }).angle
      }
      return instance
    }
    const manager = new SceneManager(layer, motion, { fan: fan.module }, container as unknown as HTMLElement)
    await manager.transitionTo('fan')
    await manager.transitionTo(undefined)
    expect(running).toBe(0)
    const failed = await manager.transitionTo('fan').catch((error: Error) => error)
    expect((failed as Error).message).toMatch(/^scene 'fan' couldn't be shown again: TypeError/)
    expect(running).toBe(0)
    // and not again: the scene fails at once from then on
    await manager.transitionTo(undefined)
    await manager.transitionTo('fan').catch(() => undefined)
    expect(running).toBe(0)
  })

  it("puts away a scene whose objects can't be added to it, and says so if that fails too", async () => {
    const { layer, motion, container } = page()
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const putAway = vi.fn(() => null)
    const crane = scene('crane', putAway)
    // a scene file's object on an anchor the scene hasn't
    const hook: SceneObject = { name: 'hook', shape: 'box', size: [1, 1, 1], at: [0, 0, 0], rotate: [0, 0, 0], parent: 'boom' }
    const manager = new SceneManager(layer, motion, { crane: crane.module }, container as unknown as HTMLElement, { crane: [hook] })
    const failed = await manager.transitionTo('crane').catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'crane' couldn't be built: object 'hook': its parent 'boom' isn't in the scene")
    expect(putAway).toHaveBeenCalledOnce()
    expect(error).not.toHaveBeenCalled()
    // a serialize() that throws as well is said, and the build's failure stands
    const winch = scene('winch', () => {
      throw new Error('no state')
    })
    const other = new SceneManager(layer, motion, { winch: winch.module }, container as unknown as HTMLElement, { winch: [hook] })
    const again = await other.transitionTo('winch').catch((error: Error) => error)
    expect((again as Error).message).toBe("scene 'winch' couldn't be built: object 'hook': its parent 'boom' isn't in the scene")
    expect(error).toHaveBeenCalledOnce()
    expect(String(error.mock.calls[0][0])).toBe("scene 'winch' couldn't be put away as it was dropped:")
  })

  it("never cuts short a build that doesn't wait, however long it takes", async () => {
    const { layer, motion, container } = page()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const arm = scene('arm')
    const heavy: SceneModule = {
      id: 'heavy',
      build: () => {
        // a build that parses for longer than the time a waiting one is given
        vi.advanceTimersByTime(BUILD_TIMEOUT_MS * 2)
        return arm.module.build()
      },
    }
    const manager = new SceneManager(layer, motion, { heavy }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('heavy')
    expect(binding).not.toBeNull()
  })

  it('sweeps a scene whose serialize throws all the same, names it, and builds the next scene on the next slide', async () => {
    const { layer, channels, motion, canvas, container } = page()
    const arm = scene('arm', () => {
      throw new Error('no state')
    })
    const crane = scene('crane')
    const manager = new SceneManager(layer, motion, { arm: arm.module, crane: crane.module }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('arm')
    const failed = await manager.transitionTo('crane').catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'arm' couldn't be put away: no state")
    expect(layer.scene.children).not.toContain(binding!.root)
    expect(channels).toEqual(new Set())
    expect(container.children).toEqual([])
    expect(canvas.style.visibility).toBe('hidden')
    // the crane wasn't the one that failed: it comes in on the next slide that has it
    const next = await manager.transitionTo('crane')
    expect(next.boundary).toBe(true)
    expect(channels).toEqual(new Set(['crane.a']))
    // and the arm comes back as it was left, though its state couldn't be kept: not built again
    const back = await manager.transitionTo('arm')
    expect(back.binding).toBe(binding)
    expect(manager.activeSceneId).toBe('arm')
    expect(channels).toEqual(new Set(['arm.a']))
    expect(arm.built()).toBe(1)
  })

  // each step of putting a scene away is taken though one before it throws: the sweep frees the scene
  it.each(['hide', 'shadow', 'transmission'] as const)('sweeps the scene though a step before the sweep throws (%s)', async (which) => {
    const { layer, channels, motion, container } = page()
    const drawn = (renderer: THREE.WebGLRenderer, material: THREE.Material, scene: THREE.Scene | null) =>
      renderer.renderBufferDirect(new THREE.PerspectiveCamera(), scene as THREE.Scene, new THREE.BufferGeometry(), material, new THREE.Mesh(), null as unknown as THREE.GeometryGroup)
    if (which === 'hide') {
      layer.hide = () => {
        throw new Error('lost context')
      }
    } else if (which === 'shadow') {
      // a material the shadow map drew a caster with, whose dispose() fails
      const gl = { renderBufferDirect: () => undefined } as unknown as THREE.WebGLRenderer
      watchShadowDepths(gl)
      const broken = new THREE.MeshDepthMaterial()
      broken.dispose = () => {
        throw new Error('lost context')
      }
      drawn(gl, broken, null)
    } else {
      // the picture a see-through material was drawn from, whose dispose() fails
      const target = new THREE.WebGLRenderTarget(4, 4)
      target.dispose = () => {
        throw new Error('lost context')
      }
      const uniforms = { transmissionSamplerMap: { value: target.texture } }
      const gl = { renderBufferDirect: () => undefined, properties: { get: () => ({ uniforms }) } } as unknown as THREE.WebGLRenderer
      watchTransmissionTargets(gl)
      drawn(gl, new THREE.MeshPhysicalMaterial({ transmission: 1 }), new THREE.Scene())
    }
    const arm = scene('arm')
    const manager = new SceneManager(layer, motion, { arm: arm.module }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('arm')
    const mesh = binding!.root.children[0] as THREE.Mesh
    const freed = vi.fn()
    mesh.geometry.addEventListener('dispose', freed)
    ;(mesh.material as THREE.Material).addEventListener('dispose', freed)
    const failed = await manager.transitionTo(undefined).catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'arm' couldn't be put away: lost context")
    expect(freed).toHaveBeenCalledTimes(2)
    expect(manager.active).toBeNull()
    expect(channels).toEqual(new Set())
  })

  it('puts away a scene whose sweep throws all the same, once, and goes on with the next', async () => {
    const { layer, channels, motion, container, canvas } = page()
    // a material of the scene's own, whose dispose() fails, beside one that doesn't
    class Glow extends THREE.MeshBasicMaterial {
      glow: THREE.Texture | null = null
      override dispose() {
        this.glow!.dispose()
        super.dispose()
      }
    }
    const plain = new THREE.MeshBasicMaterial()
    let plainFreed = 0
    plain.addEventListener('dispose', () => plainFreed++)
    const sticky = scene('sticky')
    const built = sticky.module.build
    sticky.module.build = () => {
      const instance = built() as SceneInstance
      instance.root.add(new THREE.Mesh(new THREE.BoxGeometry(), new Glow()), new THREE.Mesh(new THREE.BoxGeometry(), plain))
      return instance
    }
    const arm = scene('arm')
    const manager = new SceneManager(layer, motion, { sticky: sticky.module, arm: arm.module }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('sticky')

    // leaving it for a slide without a scene fails, naming it; it is put away all the same
    const failed = await manager.transitionTo(undefined).catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'sticky' couldn't be put away: TypeError: Cannot read properties of null (reading 'dispose')")
    expect(manager.active).toBeNull()
    expect(manager.activeSceneId).toBeUndefined()
    expect(layer.scene.children).not.toContain(binding!.root)
    expect(channels).toEqual(new Set())
    expect(canvas.style.visibility).toBe('hidden')
    expect(plainFreed).toBe(1)
    // the next scene comes in as usual, and leaving it leaves none active, so the loop can stop
    expect((await manager.transitionTo('arm')).binding).not.toBeNull()
    expect(manager.activeSceneId).toBe('arm')
    await manager.transitionTo(undefined)
    expect(manager.active).toBeNull()
  })

  it("names the scene before when its last frame, the picture over the change, fails", async () => {
    const { layer, motion, container } = page()
    const arm = scene('arm')
    const crane = scene('crane')
    const manager = new SceneManager(layer, motion, { arm: arm.module, crane: crane.module }, container as unknown as HTMLElement)
    await manager.transitionTo('arm')
    // the arm can't be drawn any more (a uniform of its own shader gone, say)
    layer.render = () => {
      if (manager.activeSceneId === 'arm') throw new Error('uniform value is undefined')
    }
    const failed = await manager.transitionTo('crane').catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'arm' couldn't be put away: uniform value is undefined")
    expect(manager.active).toBeNull()
    expect(container.children).toEqual([])
    // the crane wasn't the one that failed: it is built on the next slide that has it
    expect(crane.built()).toBe(0)
    expect((await manager.transitionTo('crane')).binding).not.toBeNull()
  })

  it("says a scene that can't be shown again, as it comes back, and leaves nothing of it", async () => {
    const { layer, channels, motion, container } = page()
    const arm = scene('arm')
    const crane = scene('crane')
    const manager = new SceneManager(layer, motion, { arm: arm.module, crane: crane.module }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('arm')
    binding!.restore = () => {
      throw new Error('state from another version')
    }
    await manager.transitionTo('crane')
    const failed = await manager.transitionTo('arm').catch((error: Error) => error)
    expect((failed as Error).message).toBe("scene 'arm' couldn't be shown again: state from another version")
    expect(layer.scene.children).not.toContain(binding!.root)
    expect(channels).toEqual(new Set())
    expect(arm.built()).toBe(1)
  })

  it('gives restore() what serialize() returned, undefined too, each time the deck comes back; not after a serialize() that threw', async () => {
    const { layer, motion, container } = page()
    // a scene that stops its own loop as the deck leaves it and starts it again on return, keeping no state
    let returns: () => unknown = () => undefined
    const fan = scene('fan', () => returns())
    const crane = scene('crane')
    const manager = new SceneManager(layer, motion, { fan: fan.module, crane: crane.module }, container as unknown as HTMLElement)
    const { binding } = await manager.transitionTo('fan')
    const restored: unknown[] = []
    binding!.restore = (state) => restored.push(state)
    await manager.transitionTo(undefined)
    await manager.transitionTo('fan')
    expect(restored).toEqual([undefined])
    returns = () => ({ turns: 3 })
    await manager.transitionTo('crane')
    await manager.transitionTo('fan')
    expect(restored).toEqual([undefined, { turns: 3 }])
    returns = () => {
      throw new Error('no state')
    }
    await manager.transitionTo(undefined).catch(() => undefined)
    await manager.transitionTo('fan')
    expect(restored).toEqual([undefined, { turns: 3 }])
    expect(fan.built()).toBe(1)
  })

  it('hides the canvas when the first scene of all fails, which it shows nothing of', async () => {
    const { layer, motion, canvas, container } = page()
    const crane: SceneModule = { id: 'crane', build: () => Promise.reject(new Error('no rope')) }
    const manager = new SceneManager(layer, motion, { crane }, container as unknown as HTMLElement)
    expect(((await manager.transitionTo('crane').catch((error: Error) => error)) as Error).message).toBe("scene 'crane' couldn't be built: no rope")
    expect(canvas.style).toMatchObject({ opacity: '0', visibility: 'hidden' })
    expect(await manager.transitionTo(undefined)).toEqual({ binding: null, boundary: true })
    // one that throws as it is called, not in a promise, is the same
    const winch: SceneModule = {
      id: 'winch',
      build: () => {
        throw new Error('no drum')
      },
    }
    const other = new SceneManager(layer, motion, { winch }, container as unknown as HTMLElement)
    expect(((await other.transitionTo('winch').catch((error: Error) => error)) as Error).message).toBe("scene 'winch' couldn't be built: no drum")
  })
})
