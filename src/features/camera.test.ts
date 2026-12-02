import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MotionSystem } from '../engine/motion-system'
import type { SlideEntry } from '../engine/features'
import type { SceneLayer } from '../scene/scene-layer'
import { createCamera } from './camera'

/** an element as much as the orbit controls use one */
function element() {
  const listens = { addEventListener: () => undefined, removeEventListener: () => undefined }
  return { ...listens, style: {}, getRootNode: () => listens, ownerDocument: listens }
}

/** the camera feature over a scene whose anchors the test changes */
function camera() {
  const sceneLayer = { camera: new THREE.PerspectiveCamera(), renderer: { domElement: element() } } as unknown as SceneLayer
  const tool = new THREE.Object3D()
  tool.position.set(0.5, 0.6, 0)
  let anchors: Record<string, THREE.Object3D> | undefined = { tool0: tool }
  const { feature, cameraCtl } = createCamera({ sceneLayer, motion: new MotionSystem(), anchors: () => anchors })
  /** enters a slide of the scene that looks at this anchor */
  const enter = (lookAt: string) =>
    feature.start!({
      slide: { scene: 'agilus', effective: { camera: { lookAt, offset: [1.5, 0.7, 1.5] } } },
      scene: { defaults: {} },
      boundary: false,
      now: 0,
    } as unknown as SlideEntry)
  return { feature, cameraCtl, enter, tool, setAnchors: (next: typeof anchors) => (anchors = next) }
}

afterEach(() => vi.restoreAllMocks())

describe('the camera feature (src/features/camera.ts)', () => {
  it('says once when a slide looks at an anchor its scene has not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    camera().enter('tool9')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith("camera lookAt: unknown anchor 'tool9'")
  })

  it('follows the anchor while it flies, and keeps its target, saying nothing, while the scene changes under it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { feature, cameraCtl, enter, setAnchors, tool } = camera()
    const moveTo = vi.spyOn(cameraCtl, 'moveTo')
    enter('tool0')
    expect(cameraCtl.active).toBe(true)
    // the robot moves the tool while the camera is on its way: each frame aims at where it is
    tool.position.set(0.2, 0.9, 0.1)
    moveTo.mockClear()
    feature.afterMotion!(0, 1 / 60)
    expect(moveTo).toHaveBeenCalledTimes(1)
    const [position, look] = moveTo.mock.calls[0]
    expect(look.toArray()).toEqual([0.2, 0.9, 0.1])
    expect(position.toArray().map((x) => +x.toFixed(9))).toEqual([1.7, 1.6, 1.6])
    // the next slide is another scene's: the old one is put away while the new one is built,
    // with the flight still on its way, and frames go on
    moveTo.mockClear()
    setAnchors(undefined)
    for (let i = 0; i < 5; i++) feature.afterMotion!(0, 1 / 60)
    setAnchors({})
    feature.afterMotion!(0, 1 / 60)
    expect(moveTo).not.toHaveBeenCalled()
    expect(cameraCtl.active).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })
})
